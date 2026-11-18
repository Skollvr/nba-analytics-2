"""Agenda da ESPN, selecionada pelo dia civil em Brasília."""
import asyncio
from datetime import date, datetime, timedelta
from functools import partial
import re
from pathlib import Path
import ssl
from typing import Annotated
from zoneinfo import ZoneInfo

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles
from fastapi.responses import Response
from pydantic import BaseModel

BRASILIA = ZoneInfo("America/Sao_Paulo")
SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard"
DIST = Path(__file__).resolve().parent / "frontend" / "dist"
app = FastAPI(title="NBA Analytics 2.0")


class Team(BaseModel):
    name: str
    short: str
    city: str
    abbreviation: str
    logo: str | None
    score: int | None


class Game(BaseModel):
    id: str
    starts_at: datetime
    away: Team
    home: Team
    status: str
    period: int | None
    clock: str
    arena: str
    city: str


class Schedule(BaseModel):
    date: date
    games: list[Game]
    source: str = "ESPN"
    updated_at: datetime
    partial: bool


def team(entry):
    data = entry["team"]
    logo = re.fullmatch(r"https://a\.espncdn\.com/i/teamlogos/nba/500/scoreboard/([a-z0-9]{1,8})\.png", data.get("logo") or "")
    score = str(entry.get("score"))
    return Team(name=data["displayName"], short=data.get("name") or data["displayName"],
                abbreviation=data["abbreviation"], city=data.get("location", ""),
                logo=f"/api/escudos/{logo[1]}.png" if logo else None,
                score=int(score) if score.isdecimal() else None)


def games_for_day(events, day):
    games = {}
    for event in events:
        start = datetime.fromisoformat(event["date"].replace("Z", "+00:00"))
        if start.tzinfo is None:
            raise ValueError("Horário sem fuso")
        local = start.astimezone(BRASILIA)
        if local.date() != day:
            continue
        match = event["competitions"][0]
        teams = {c["homeAway"]: c for c in match["competitors"]}
        status = event.get("status") or match["status"]
        kind = status["type"]
        special = {"STATUS_POSTPONED": "postponed", "STATUS_CANCELED": "canceled",
                   "STATUS_CANCELLED": "canceled", "STATUS_SUSPENDED": "suspended",
                   "STATUS_DELAYED": "delayed"}
        state = special.get(kind.get("name")) or {
            "pre": "scheduled", "in": "live", "post": "final"
        }.get(kind.get("state"), "unknown")
        venue = match.get("venue") or {}
        game = Game(id=str(event["id"]), starts_at=local, away=team(teams["away"]),
                    home=team(teams["home"]), status=state, period=status.get("period"),
                    clock=status.get("displayClock") or "", arena=venue.get("fullName") or "",
                    city=(venue.get("address") or {}).get("city") or "")
        games[game.id] = game
    return games


async def fetch_day(client, day):
    response = await client.get(SCOREBOARD, params={"dates": day.strftime("%Y%m%d")})
    response.raise_for_status()
    events = response.json()["events"]
    if not isinstance(events, list):
        raise ValueError("Agenda inválida")
    return events


async def schedule(day, fetch):
    # ESPN can place evening tipoffs on an adjacent scoreboard date.
    dates = [day + timedelta(days=offset) for offset in (-1, 1, 0)]
    pages = await asyncio.gather(*(fetch(d) for d in dates), return_exceptions=True)
    games = {}
    missing = 0
    for page in pages:
        if isinstance(page, Exception):
            missing += 1
            continue
        try:
            games.update(games_for_day(page, day))
        except (KeyError, ValueError, IndexError, AttributeError, TypeError):
            missing += 1
    if missing and not games:
        raise HTTPException(503, "Não foi possível confirmar a agenda na ESPN.")
    return Schedule(date=day, games=sorted(games.values(), key=lambda g: (g.starts_at, g.id)),
                    updated_at=datetime.now(BRASILIA), partial=bool(missing))


@app.get("/api/agenda", response_model=Schedule)
async def agenda(data: Annotated[date | None, Query()] = None):
    day = data or datetime.now(BRASILIA).date()
    if day in (date.min, date.max):
        raise HTTPException(422, "Data fora do intervalo consultável.")
    async with httpx.AsyncClient(timeout=12, verify=ssl.create_default_context()) as client:
        return await schedule(day, partial(fetch_day, client))


@app.get("/api/escudos/{code}.png", include_in_schema=False)
async def team_logo(code: str):
    if not re.fullmatch(r"[a-z0-9]{1,8}", code):
        raise HTTPException(404)
    url = f"https://a.espncdn.com/i/teamlogos/nba/500/scoreboard/{code}.png"
    try:
        async with httpx.AsyncClient(timeout=8, verify=ssl.create_default_context()) as client:
            response = await client.get(url)
        response.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(404, "Escudo indisponível.")
    if not response.content.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(404)
    return Response(response.content, media_type="image/png",
                    headers={"Cache-Control": "public, max-age=604800"})


@app.get("/api/health")
def health():
    return {"status": "ok"}


if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="frontend")
