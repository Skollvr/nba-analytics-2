"""Pregame bookmaker lines, shared across players and matchups on the same day."""
from collections import Counter
from datetime import datetime, time, timedelta, timezone
from math import isfinite
import os
from zoneinfo import ZoneInfo

from async_lru import alru_cache
import httpx
from availability import key
from player_analysis import TLS

BOOKS = {"betmgm": "BetMGM", "fanduel": "FanDuel"}
METRICS = dict(points="PTS", rebounds="REB", assists="AST", threePointersMade="3PM",
               twoPointersMade="2FGM", twoPointersAttempted="2FGA",
               fieldGoalsAttempted="FGA", threePointersAttempted="3PA")
METRICS["points+rebounds+assists"] = "PRA"
BRT = ZoneInfo("America/Sao_Paulo")


@alru_cache(maxsize=8, ttl=300)
async def events(day):
    start = datetime.combine(day, time.min, BRT)
    params = dict(leagueID="NBA", bookmakerID="betmgm,fanduel", oddsAvailable="true",
                  includeAltLines="false", limit=100, startsAfter=start.isoformat(),
                  startsBefore=(start + timedelta(days=1)).isoformat())
    found = {}
    async with httpx.AsyncClient(timeout=10, verify=TLS) as client:
        for _ in range(8):
            response = await client.get("https://api.sportsgameodds.com/v2/events/", params=params,
                                        headers={"x-api-key": os.environ["SPORTSGAMEODDS_API_KEY"]})
            response.raise_for_status()
            page = response.json()
            if page.get("success") is not True or not isinstance(page.get("data"), list):
                raise ValueError("Resposta inválida")
            found.update((event["eventID"], event) for event in page["data"])
            cursor = page.get("nextCursor")
            if not cursor:
                return list(found.values())
            params["cursor"] = cursor
    raise ValueError("Paginação incompleta")


def matches(event, game):
    status = event.get("status", {})
    try:
        start = datetime.fromisoformat(status["startsAt"].replace("Z", "+00:00"))
    except (ValueError, KeyError, AttributeError):
        return False
    if start.tzinfo is None or start != game.starts_at or status.get("started") or status.get("cancelled"):
        return False
    for side in ("away", "home"):
        team = getattr(game, side)
        names = event.get("teams", {}).get(side, {}).get("names", {})
        if not {key(team.name), key(team.abbreviation), key(team.short)}.intersection(
                key(v) for v in names.values() if isinstance(v, str) and v):
            return False
    return True


def extract(event, roster):
    names = {}
    for pid, player in (event.get("players") or {}).items():
        parts = player.get("names") or {}
        name = player.get("name") or parts.get("display") or parts.get("long") or parts.get("full")
        if not name:
            name = " ".join([player.get("firstName") or parts.get("first", ""),
                             player.get("lastName") or parts.get("last", "")])
        names[pid] = key(name)
    counts = Counter(names.values())
    roster_counts = Counter(key(p["name"]) for p in roster)
    ids = {key(p["name"]): p["id"] for p in roster if roster_counts[key(p["name"])] == 1}
    quotes = {}
    for item in (event.get("odds") or {}).values():
        if item.get("periodID") != "game" or item.get("betTypeID") != "ou":
            continue
        metric, side = METRICS.get(item.get("statID")), item.get("sideID")
        name = names.get(item.get("playerID") or item.get("statEntityID"))
        if not metric or side not in ("over","under") or name not in ids or counts[name] != 1:
            continue
        for book, info in (item.get("byBookmaker") or {}).items():
            if book not in BOOKS or info.get("available") is not True:
                continue
            try:
                line = float(info["overUnder"])
            except (TypeError, ValueError, KeyError):
                continue
            if not isfinite(line) or line <= 0:
                continue
            quote = quotes.setdefault((ids[name], book, metric, line), dict(player=ids[name], book=BOOKS[book],
                                      metric=metric, line=line, over=None, under=None, updated_at=None))
            try:
                american = int(info["odds"])
                if abs(american) >= 100:
                    quote[side] = round(1 + (american/100 if american > 0 else 100/abs(american)), 3)
            except (TypeError, ValueError, KeyError):
                pass
            if info.get("lastUpdatedAt"):
                quote["updated_at"] = max(quote["updated_at"] or "", info["lastUpdatedAt"])
    return list(quotes.values())


async def market_feed(match):
    game = match["game"]
    if game.starts_at <= datetime.now(timezone.utc) or game.status != "scheduled":
        return dict(message="Linhas pré-jogo indisponíveis para esta partida.", quotes=[])
    if not os.getenv("SPORTSGAMEODDS_API_KEY", "").strip():
        return dict(message="Fonte de odds sem credencial configurada.", quotes=[])
    try:
        found = [e for e in await events(game.starts_at.astimezone(BRT).date()) if matches(e,game)]
        quotes = extract(found[0], match["away"]["players"] + match["home"]["players"]) if len(found)==1 else []
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
        return dict(message="SportsGameOdds indisponível nesta consulta.", quotes=[])
    return dict(message=None if quotes else "Sem linhas confirmadas para a partida.", quotes=quotes)
