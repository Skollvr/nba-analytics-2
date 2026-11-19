from datetime import datetime, timedelta
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from availability import ET, Report, apply_availability, espn_injuries, latest_report, parse_text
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
        report = parse_text(SAMPLE), "before", before
        with patch("availability.latest_report", AsyncMock(return_value=report)) as fetch:
            await apply_availability(self.game, self.groups, ["7", "19"], {}, 2027, self.tip + timedelta(days=2))
            fetch.assert_awaited_once_with(self.tip, self.tip, 2027)
        away, home = self.groups
        self.assertEqual([(p["status"], p["status_at"]) for p in away["players"]],
                         [("Fora", before), ("Suspenso", before)])
        self.assertEqual([p["status"] for p in home["players"]], ["Questionável", "Sem restrição reportada"])
        self.assertEqual(home["players"][1]["status_url"], "before")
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
        with patch("availability.latest_report", AsyncMock(return_value=(parse_text(SAMPLE), "official", now))):
            await apply_availability(self.game, self.groups, ["7", "19"], summary, 2027, now)
        self.assertEqual(self.groups[0]["players"][0]["status_source"], "NBA")
        self.assertEqual(self.groups[0]["players"][0]["status"], "Fora")
        with patch("availability.latest_report", AsyncMock(return_value=(Report(), None, None))):
            await apply_availability(self.game, self.groups, ["7", "19"], summary, 2027, now)
        self.assertEqual(self.groups[0]["players"][1]["status_source"], "ESPN")
        self.assertEqual(self.groups[1]["players"][0]["status"], "Disponibilidade não confirmada")
        self.assertNotIn(("7", "4"), espn_injuries(summary, self.tip, now))
        self.assertEqual(espn_injuries(summary, self.tip, self.tip), {})

    async def test_direct_cdn_before_cutoff_even_if_index_unavailable(self):
        report = parse_text(SAMPLE)
        now = self.tip.replace(hour=15, minute=2)
        with patch("availability.bulletin", AsyncMock(side_effect=[None, report])) as load, \
             patch("availability.report_index", AsyncMock()) as index:
            result, url, stamp = await latest_report(self.tip, now, 2027)
        self.assertIs(result, report)
        self.assertTrue(url.endswith("_02_45PM.pdf"))
        self.assertEqual(stamp, now.replace(hour=14, minute=45))
        self.assertEqual(len(load.await_args_list), 2)
        index.assert_not_awaited()

    async def test_index_fallback_stays_before_tipoff(self):
        report = parse_text(SAMPLE)
        before = self.tip - timedelta(hours=2)
        refs = [(before, "before"), (self.tip + timedelta(minutes=1), "late")]
        with patch("availability.bulletin", AsyncMock(side_effect=[None, None, None, report])) as load, \
             patch("availability.report_index", AsyncMock(return_value=refs)):
            self.assertEqual(await latest_report(self.tip, self.tip, 2027), (report, "before", before))
            self.assertEqual(load.await_args_list[-1].args, ("before",))

    async def test_pending_empty_and_missing_team_are_distinct(self):
        text = "11/18/2026  07:00 (ET)  PHI@ORL  Philadelphia 76ers  NOTYETSUBMITTED\nOrlando Magic  No Injuries to Report"
        with patch("availability.latest_report", AsyncMock(return_value=(parse_text(text), "pdf", self.tip))):
            await apply_availability(self.game, self.groups, ["7", "19"], {}, 2027, self.tip)
        pending, unlisted = (g["players"][0] for g in self.groups)
        self.assertEqual(pending["status"], "Disponibilidade não confirmada")
        self.assertIn("ainda não enviou", pending["status_note"])
        self.assertEqual(unlisted["status"], "Sem restrição reportada")
        self.assertEqual(unlisted["status_at"], self.tip)
