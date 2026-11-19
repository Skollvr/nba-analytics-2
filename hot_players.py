"""Leaders across both rosters using each athlete's last five pregame appearances."""
import asyncio
from datetime import datetime, timezone

import httpx
from fastapi import HTTPException

from availability import UNAVAILABLE
from player_analysis import TLS, season_history

METRICS = ("PRA", "PTS", "AST", "REB")
ESPN_SLOTS = asyncio.Semaphore(8)


def rank_players(samples):
    rankings = {}
    eligible = {}
    for metric in METRICS:
        pool = []
        for player, games in samples:
            last_five = games[:5]
            if len(last_five) < 5 or any(g[metric] is None for g in last_five):
                continue
            total = sum(g[metric] for g in last_five)
            pool.append(dict(**player, average=total / 5))
        # Alphabetical tie break; never let network completion order decide.
        pool.sort(key=lambda p: (-p["average"], p["name"].casefold(), p["id"]))
        rankings[metric] = pool[:3]
        eligible[metric] = len(pool)
    return rankings, eligible


async def matchup_rankings(match):
    game = match["game"]
    now = datetime.now(timezone.utc)
    cutoff = min(now, game.starts_at)
    players = {}
    partial = False
    for side in ("away", "home"):
        squad = match[side]["players"]
        partial |= not squad
        for athlete in squad:
            if athlete["status"] in UNAVAILABLE:
                continue
            players[athlete["id"]] = dict(id=athlete["id"], name=athlete["name"],
                                          team=getattr(game, side).abbreviation, status=athlete["status"],
                                          status_note=athlete.get("status_note"))
    async with httpx.AsyncClient(timeout=10, verify=TLS) as client:
        async def sample(player):
            try:
                async with ESPN_SLOTS:
                    logs = await season_history(client, player["id"], match["season"], cutoff)
            except (HTTPException, KeyError, TypeError, AttributeError, ValueError):
                return None
            return player, logs

        responses = await asyncio.gather(*(sample(p) for p in players.values()))
    successful = [r for r in responses if r is not None]
    if not successful and (players or partial):
        raise HTTPException(503, "Dados dos elencos indisponíveis para o ranking.")
    rankings, eligible = rank_players(successful)
    return dict(rankings=rankings, eligible=eligible, partial=partial or len(successful) < len(players),
                updated_at=now)
