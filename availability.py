"""Pregame availability from NBA bulletins and dated ESPN matchup reports."""
import asyncio
from datetime import datetime, timedelta
from io import BytesIO
import logging
import re
import unicodedata
from zoneinfo import ZoneInfo

from async_lru import alru_cache
import httpx
import pdfplumber

from player_analysis import TLS

ET = ZoneInfo("America/New_York")
PDF = re.compile(
    r"https://ak-static\.cms\.nba\.com/referee/injury/Injury-Report_"
    r"(\d{4}-\d{2}-\d{2}_\d{2}_\d{2}[AP]M)\.pdf"
)
STATES = {
    "Out": "Fora", "Suspended": "Suspenso", "Doubtful": "Improvável",
    "Questionable": "Questionável", "Probable": "Provável", "Available": "Disponível",
    "Day-To-Day": "Em avaliação",
}
ALIASES = {"GS": "GSW", "NO": "NOP", "NY": "NYK", "SA": "SAS", "UTAH": "UTA", "WSH": "WAS"}
UNAVAILABLE = {"Fora", "Suspenso"}


def key(text):
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", text).lower())


def parse_text(text):
    # The report prints the game date, matchup and team only when they change.
    day = matchup = team = None
    reports = {}
    for line in text.splitlines():
        fields = re.split(r"\s{2,}", line.strip())
        if re.fullmatch(r"\d{2}/\d{2}/\d{4}", fields[0]):
            day = datetime.strptime(fields[0], "%m/%d/%Y").date()
            matchup = team = None
        for index, field in enumerate(fields):
            if re.fullmatch(r"[A-Z]{2,3}@[A-Z]{2,3}", field):
                matchup, team = field, None
            if field not in STATES or not index or "," not in fields[index - 1]:
                continue
            if index >= 2:
                team = key(fields[index - 2])
            if day and matchup and team:
                last, first = fields[index - 1].split(",", 1)
                reason = " ".join(fields[index + 1:]).lower()
                status = "Suspenso" if field == "Out" and "suspension" in reason else STATES[field]
                reports[(day, matchup, team, key(first + last))] = status
    return reports


@alru_cache(maxsize=4, ttl=180)
async def report_index(season):
    url = f"https://official.nba.com/nba-injury-report-{season-1}-{str(season)[-2:]}-season/"
    async with httpx.AsyncClient(timeout=5, verify=TLS, follow_redirects=True) as client:
        response = await client.get(url)
        response.raise_for_status()
    return [(datetime.strptime(m[1], "%Y-%m-%d_%I_%M%p").replace(tzinfo=ET), m[0])
            for m in PDF.finditer(response.text)]


def read_pdf(content):
    with pdfplumber.open(BytesIO(content)) as doc:
        return parse_text("\n".join(page.extract_text(layout=True) or "" for page in doc.pages))


@alru_cache(maxsize=16, ttl=3600)
async def bulletin(url):
    async with httpx.AsyncClient(timeout=6, verify=TLS) as client:
        response = await client.get(url)
        response.raise_for_status()
    return await asyncio.to_thread(read_pdf, response.content)


def espn_injuries(summary, tip, now):
    reports = {}
    if now >= tip or now.astimezone(ET).date() < tip.date() - timedelta(days=1):
        return reports
    for team in summary.get("injuries") or []:
        for row in team.get("injuries") or []:
            try:
                stamp = datetime.fromisoformat(row["date"].replace("Z", "+00:00"))
                if now - timedelta(days=2) <= stamp <= now:
                    reports[(team["team"]["id"], row["athlete"]["id"])] = STATES[row["status"]], stamp
            except (KeyError, TypeError, ValueError, AttributeError):
                continue
    return reports


async def apply_availability(game, groups, team_ids, summary, season, now):
    tip = game.starts_at.astimezone(ET)
    cutoff = min(now, tip)
    official, url, published = {}, None, None
    if tip - timedelta(days=2) <= now:
        try:
            refs = await report_index(season)
            candidates = (ref for ref in refs if ref[0].date() >= tip.date() - timedelta(days=1)
                          and ref[0] <= cutoff)
            published, url = max(candidates, default=(None, None))
            if url:
                official = await bulletin(url)
        except Exception as exc:
            # An unavailable or unreadable bulletin must not take down the matchup.
            logging.getLogger(__name__).warning("NBA injury bulletin unavailable (%s)", type(exc).__name__)

    injuries = espn_injuries(summary, tip, now)
    teams = game.away, game.home
    match = "@".join(ALIASES.get(t.abbreviation, t.abbreviation) for t in teams)
    for group, team_id, team in zip(groups, team_ids, teams):
        for player in group["players"]:
            status = official.get((tip.date(), match, key(team.name), key(player["name"])))
            source, link, stamp = None, None, None
            if status:
                source, link, stamp = "NBA", url, published
            elif (team_id, player["id"]) in injuries:
                status, stamp = injuries[(team_id, player["id"])]
                source, link = "ESPN", f"https://www.espn.com/nba/game/_/gameId/{game.id}"
            player.update(status=status or "Desconhecido", status_source=source, status_url=link, status_at=stamp)
