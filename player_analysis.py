"""Observed ESPN player history and roster provenance for a single NBA matchup."""
from datetime import datetime, timezone
import math
import ssl
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query
from fastapi.responses import Response
import httpx

router = APIRouter()
NBA = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
ATHLETES = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes"
EspnID = Annotated[str, Path(pattern=r"^[0-9]{1,12}$")]
TLS = ssl.create_default_context()


async def fetch(client, url, **params):
    try:
        response = await client.get(url, params=params)
        response.raise_for_status()
        result = response.json()
        if not isinstance(result, dict):
            raise ValueError()
        return result
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 404:
            raise HTTPException(404, "Registro não encontrado na ESPN.") from exc
        raise HTTPException(503, "A ESPN não respondeu à consulta.") from exc
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(503, "Dados indisponíveis na ESPN.") from exc


def player_list(athletes, leader_id):
    players = {}
    for a in athletes:
        pid = str(a.get("id", ""))
        if pid.isdecimal() and a.get("displayName"):
            players[pid] = dict(id=pid, name=a["displayName"], jersey=a.get("jersey"),
                                position=(a.get("position") or {}).get("abbreviation") or "")
    return sorted(players.values(), key=lambda p: (p["id"] != leader_id, p["name"]))


async def roster(client, summary, team_id, state, future):
    for box in summary.get("boxscore", {}).get("players", []):
        if str(box["team"]["id"]) == team_id:
            players = player_list((p.get("athlete", {}) for group in box.get("statistics", [])
                                   for p in group.get("athletes", [])), "")
            if players:
                return dict(players=players, origin="Súmula da partida")
    if state != "pre" or not future:
        return dict(players=[], origin="Súmula indisponível")
    leader_id = ""
    for group in summary.get("leaders", []):
        if group["team"]["id"] == team_id:
            for stat in group.get("leaders", []):
                if stat.get("name") == "pointsPerGame" and stat.get("leaders"):
                    leader_id = stat["leaders"][0]["athlete"]["id"]
    try:
        data = await fetch(client, f"{NBA}/teams/{team_id}/roster")
        if str(data.get("team", {}).get("id")) != team_id:
            raise ValueError()
        return dict(players=player_list(data["athletes"], leader_id), origin="Elenco atual da ESPN")
    except (HTTPException, KeyError, ValueError, TypeError):
        return dict(players=[], origin="Elenco indisponível")


def number(value, minutes=False):
    if value is None:
        return None
    try:
        if minutes and ":" in str(value):
            full, seconds = str(value).split(":")
            if not 0 <= int(seconds) < 60:
                return None
            return int(full) + int(seconds) / 60 if int(full) >= 0 else None
        n = float(value)
        return n if math.isfinite(n) and n >= 0 else None
    except (TypeError, ValueError):
        return None


def shot_pair(value):
    """ESPN reports made-attempted separately from its rounded percentage."""
    made, sep, attempts = str(value).partition("-")
    if not sep or not made.strip().isdecimal() or not attempts.strip().isdecimal():
        return None, None
    made, attempts = int(made), int(attempts)
    return (made, attempts) if made <= attempts else (None, None)


def player_stats(stats):
    values = {key: number(stats.get(key), key == "MIN")
              for key in ("PTS", "REB", "AST", "MIN", "STL", "BLK", "TO")}
    parts = [values[key] for key in ("PTS", "REB", "AST")]
    values["PRA"] = sum(parts) if None not in parts else None
    for label, made, attempts in (("FG", "FGM", "FGA"), ("3PT", "3PM", "3PA"), ("FT", "FTM", "FTA")):
        values[made], values[attempts] = shot_pair(stats.get(label))
    values["2FGM"] = values["2FGA"] = None
    if values["FGM"] is not None and values["3PM"] is not None:
        made = values["FGM"] - values["3PM"]
        attempts = values["FGA"] - values["3PA"]
        if 0 <= made <= attempts:
            values["2FGM"], values["2FGA"] = made, attempts
    return values


def recent_games(data, before):
    labels = data.get("labels", [])
    events = data.get("events") or {}
    rows = {}
    for phase in data.get("seasonTypes") or []:
        title = phase.get("displayName", "").lower()
        if not any(t in title for t in ("regular season", "postseason", "playoffs", "play-in")):
            continue
        for group in phase.get("categories") or []:
            for entry in group.get("events") or []:
                eid = str(entry.get("eventId", ""))
                meta = events.get(eid, {})
                try:
                    start = datetime.fromisoformat(meta["gameDate"].replace("Z", "+00:00"))
                except (AttributeError, KeyError, ValueError):
                    continue
                if not eid.isdecimal() or start.tzinfo is None or start >= before:
                    continue
                stats = dict(zip(labels, entry.get("stats") or []))
                values = player_stats(stats)
                minutes_label = str(stats.get("MIN") or "").strip().upper()
                if (entry.get("didNotPlay") or minutes_label.startswith(("DNP", "DND", "INACTIVE", "DID NOT"))
                        or not any(values.values())):
                    continue
                rows[eid] = dict(id=eid, start=start, team=(meta.get("team") or {}).get("abbreviation"),
                                 opponent=(meta.get("opponent") or {}).get("abbreviation"),
                                 home={"vs": True, "@": False}.get(meta.get("atVs")), **values)
    return sorted(rows.values(), key=lambda r: r["start"], reverse=True)


async def season_history(client, pid, season, before):
    data = await fetch(client, f"{ATHLETES}/{pid}/gamelog", season=season)
    if "seasonTypes" not in data:
        raise HTTPException(503, "Histórico indisponível na ESPN.")
    return recent_games(data, before)


@router.get("/api/jogadores/{pid}/historico")
async def history(pid: EspnID, temporada: Annotated[int, Query(ge=1947, le=2100)], antes: datetime):
    if antes.tzinfo is None:
        raise HTTPException(422, "Informe o fuso do início da partida.")
    async with httpx.AsyncClient(timeout=10, verify=TLS) as client:
        now = datetime.now(timezone.utc)
        games = await season_history(client, pid, temporada, min(now, antes))
    return dict(games=games, updated_at=now)


@router.get("/api/jogadores/{pid}/foto", include_in_schema=False)
async def portrait(pid: EspnID):
    url = f"https://a.espncdn.com/i/headshots/nba/players/full/{pid}.png"
    try:
        async with httpx.AsyncClient(timeout=8, verify=TLS) as client:
            response = await client.get(url)
        response.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(404)
    if not response.content.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(404)
    return Response(response.content, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})
