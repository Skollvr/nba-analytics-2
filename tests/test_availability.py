from datetime import datetime, timedelta
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from availability import ET, apply_availability, espn_injuries, parse_text
from hot_players import matchup_rankings


SAMPLE = """
11/18/2026  07:00 (ET)  PHI@ORL  Philadelphia 76ers  Brown, Jaylen  Out  Injury/Illness - Left Hamstring Strain
                    Other, Player  Out  League Suspension
                    Orlando Magic  Brown, Jaylen  Questionable
11/19/2026  07:00 (ET)  ORL@PHI  Orlando Magic  Brown, Jaylen  Available
"""


class PlayerAvailability(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.tip = datetime(2026, 11, 18, 19, tzinfo=ET)
        self.game = SimpleNamespace(id="123", starts_at=self.tip,
                                    away=SimpleNamespace(name="Philadelphia 76ers", abbreviation="PHI"),
                                    home=SimpleNamespace(name="Orlando Magic", abbreviation="ORL"))
        self.groups = [
            {"players": [{"name": "Jaylen Brown", "id": "1"}, {"name": "Player Other", "id": "2"}]},
            {"players": [{"name": "Jaylen Brown", "id": "3"}, {"name": "No Report", "id": "4"}]},
        ]

    async def test_cutoff_team_name_and_rankings_preserve_roster(self):
        before = self.tip - timedelta(hours=2)
        refs = [(before, "before"), (self.tip + timedelta(minutes=1), "late")]
        with patch("availability.report_index", AsyncMock(return_value=refs)), \
             patch("availability.bulletin", AsyncMock(return_value=parse_text(SAMPLE))) as fetch:
            await apply_availability(self.game, self.groups, ["7", "19"], {}, 2027, self.tip + timedelta(days=2))
            fetch.assert_awaited_once_with("before")
        away, home = self.groups
        self.assertEqual([(p["status"], p["status_at"]) for p in away["players"]],
                         [("Fora", before), ("Suspenso", before)])
        self.assertEqual([p["status"] for p in home["players"]], ["Questionável", "Desconhecido"])
        self.assertIsNone(home["players"][1]["status_url"])
        rows = [dict(PRA=10, PTS=6, AST=2, REB=2)] * 5
        with patch("hot_players.season_history", AsyncMock(return_value=rows)) as history:
            result = await matchup_rankings(dict(game=self.game, away=away, home=home, season=2027))
        self.assertEqual({args.args[1] for args in history.await_args_list}, {"3", "4"})
        for leaders in result["rankings"].values():
            self.assertEqual({p["id"] for p in leaders}, {"3", "4"})
        self.assertEqual([p["id"] for p in away["players"]], ["1", "2"])

    async def test_prefer_official_over_espn_and_mark_unconfirmed_unknown(self):
        now = self.tip - timedelta(hours=2)
        rows = [
            {"athlete": {"id": "1"}, "date": now.isoformat(), "status": "Available"},
            {"athlete": {"id": "2"}, "date": now.isoformat(), "status": "Doubtful"},
            {"athlete": {"id": "4"}, "date": (now - timedelta(days=4)).isoformat(), "status": "Out"},
        ]
        summary = {"injuries": [{"team": {"id": "7"}, "injuries": rows}]}
        refs = [(now, "official"), (now + timedelta(minutes=1), "future")]
        with patch("availability.report_index", AsyncMock(return_value=refs)), \
             patch("availability.bulletin", AsyncMock(return_value=parse_text(SAMPLE))) as fetch:
            await apply_availability(self.game, self.groups, ["7", "19"], summary, 2027, now)
            fetch.assert_awaited_once_with("official")
        self.assertEqual(self.groups[0]["players"][0]["status_source"], "NBA")
        self.assertEqual(self.groups[0]["players"][0]["status"], "Fora")
        with patch("availability.report_index", AsyncMock(side_effect=TimeoutError)), self.assertLogs("availability"):
            await apply_availability(self.game, self.groups, ["7", "19"], summary, 2027, now)
        self.assertEqual(self.groups[0]["players"][1]["status_source"], "ESPN")
        self.assertEqual(self.groups[1]["players"][0]["status"], "Desconhecido")
        self.assertNotIn(("7", "4"), espn_injuries(summary, self.tip, now))
        self.assertEqual(espn_injuries(summary, self.tip, self.tip), {})
