"""Pregame availability from NBA bulletins and dated ESPN matchup reports."""
import asyncio
from dataclasses import dataclass, field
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


@dataclass
class Report:
    players: dict = field(default_factory=dict)
    teams: dict = field(default_factory=dict)


def parse_text(text):
    # The report prints the game date, matchup and team only when they change.
    day = matchup = team = None
    report = Report()
    for line in text.splitlines():
        fields = re.split(r"\s{2,}", line.strip())
        if re.fullmatch(r"\d{2}/\d{2}/\d{4}", fields[0]):
            day = datetime.strptime(fields[0], "%m/%d/%Y").date()
            matchup = team = None
        for index, field in enumerate(fields):
            if re.fullmatch(r"[A-Z]{2,3}@[A-Z]{2,3}", field):
                matchup, team = field, None
            marker = key(field)
            if day and matchup and index and marker in {"notyetsubmitted", "noinjuriestoreport"}:
                team = key(fields[index - 1])
                report.teams[(day, matchup, team)] = "pending" if marker == "notyetsubmitted" else "submitted"
            if field not in STATES or not index or "," not in fields[index - 1]:
                continue
            if index >= 2:
                team = key(fields[index - 2])
            if day and matchup and team:
                last, first = fields[index - 1].split(",", 1)
                reason = " ".join(fields[index + 1:]).lower()
                status = "Suspenso" if field == "Out" and "suspension" in reason else STATES[field]
                report.teams[(day, matchup, team)] = "submitted"
                report.players[(day, matchup, team, key(first + last))] = status
    return report


@alru_cache(maxsize=4, ttl=180)
async def report_index(season):
    url = f"https://official.nba.com/nba-injury-report-{season-1}-{str(season)[-2:]}-season/"
    async with httpx.AsyncClient(timeout=5, verify=TLS, follow_redirects=True) as client:
        response = await client.get(url)
        response.raise_for_status()
    return [(datetime.strptime(m[1], "%Y-%m-%d_%I_%M%p").replace(tzinfo=ET), m[0])
            for m in PDF.finditer(response.text)]


def read_pdf(content, expected):
    with pdfplumber.open(BytesIO(content)) as doc:
        text = "\n".join(page.extract_text(layout=True, x_density=4) or "" for page in doc.pages)
    header = re.search(r"Injury\s*Report:\s*(\d{2}/\d{2}/\d{2})\s+(\d{1,2}:\d{2})\s*([AP]M)", text)
    if not header or datetime.strptime(" ".join(header.groups()), "%m/%d/%y %I:%M %p") != expected.replace(tzinfo=None):
        raise ValueError("Unexpected NBA bulletin timestamp")
    report = parse_text(text)
    if not report.teams:
        raise ValueError("Unreadable NBA bulletin")
    return report


@alru_cache(maxsize=48, ttl=120)
async def bulletin(url):
    async with httpx.AsyncClient(timeout=6, verify=TLS) as client:
        response = await client.get(url)
        if response.status_code in (403, 404):
            return None
        response.raise_for_status()
    expected = datetime.strptime(PDF.fullmatch(url)[1], "%Y-%m-%d_%I_%M%p")
    return await asyncio.to_thread(read_pdf, response.content, expected)


async def latest_report(tip, cutoff, season):
    # NBA publishes quarter-hour PDFs on its CDN, sometimes before the index updates.
    slot = cutoff.astimezone(ET).replace(second=0, microsecond=0)
    slot -= timedelta(minutes=slot.minute % 15)
    direct = {}
    for offset in (0, 15, 30):
        stamp = slot - timedelta(minutes=offset)
        name = stamp.strftime("%Y-%m-%d_%I_%M%p")
        direct[stamp] = f"https://ak-static.cms.nba.com/referee/injury/Injury-Report_{name}.pdf"

    tried = set()
    async def lookup(refs):
        for stamp, url in sorted(refs, reverse=True):
            if url in tried or stamp > cutoff or stamp.date() < tip.date() - timedelta(days=1):
                continue
            tried.add(url)
            try:
                report = await bulletin(url)
                if report is not None:
                    return report, url, stamp
            except Exception as exc:
                logging.getLogger(__name__).warning("NBA PDF %s unavailable (%s)", stamp, type(exc).__name__)
        return None

    found = await lookup(direct.items())
    if found:
        return found
    try:
        refs = await report_index(season)
        valid = sorted((s, u) for s, u in refs if s <= cutoff and s.date() >= tip.date() - timedelta(days=1))
        found = await lookup(valid[-4:])
    except (httpx.HTTPError, ValueError) as exc:
        logging.getLogger(__name__).warning("NBA index unavailable (%s)", type(exc).__name__)
    return found or (Report(), None, None)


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
    official, url, published = Report(), None, None
    if tip - timedelta(days=2) <= now:
        official, url, published = await latest_report(tip, cutoff, season)

    injuries = espn_injuries(summary, tip, now)
    teams = game.away, game.home
    match = "@".join(ALIASES.get(t.abbreviation, t.abbreviation) for t in teams)
    for group, team_id, team in zip(groups, team_ids, teams):
        team_key = (tip.date(), match, key(team.name))
        coverage = official.teams.get(team_key)
        for player in group["players"]:
            status = official.players.get((*team_key, key(player["name"])))
            injury = injuries.get((team_id, player["id"]))
            source, link, stamp, note = None, None, None, None
            if status:
                source, link, stamp = "NBA", url, published
            elif injury and (coverage != "submitted" or injury[1] > published):
                status, stamp = injury
                source, link = "ESPN", f"https://www.espn.com/nba/game/_/gameId/{game.id}"
            elif coverage == "submitted":
                status = "Sem restrição reportada"
                note = "A participação do atleta ainda não está confirmada."
                source, link, stamp = "NBA", url, published
            elif coverage == "pending":
                note = "A equipe ainda não enviou a lista para este jogo."
                source, link, stamp = "NBA", url, published
            else:
                if url:
                    note = "O boletim da NBA não confirma o envio da lista desta equipe para o jogo."
                    source, link, stamp = "NBA", url, published
                else:
                    note = "Não foi possível consultar um boletim válido para esta equipe e partida."
            player.update(status=status or "Disponibilidade não confirmada", status_source=source, status_url=link,
                          status_at=stamp, status_note=note)
