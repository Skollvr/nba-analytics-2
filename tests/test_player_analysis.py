from datetime import datetime, timezone
import unittest
from unittest.mock import AsyncMock, patch

from player_analysis import player_stats, recent_games, roster


class PlayerHistory(unittest.TestCase):
    def test_shots_use_counts_and_preserve_observed_zero(self):
        stats = player_stats({"FG":"7-12", "FG%":"58.3", "3PT":"4-8", "3P%":"50.0",
                              "FT":"0-0", "PTS":"24", "REB":"1", "AST":"9", "BLK":"0"})
        self.assertEqual([stats[k] for k in ("FGM","FGA","3PM","3PA","FTM","FTA")], [7,12,4,8,0,0])
        self.assertEqual(stats["PRA"], 34)
        self.assertEqual(stats["BLK"], 0)
        self.assertIsNone(stats["STL"])

    def test_incomplete_or_invalid_shots_remain_missing(self):
        for raw in (None, "--", "38.5", "8-4"):
            with self.subTest(raw=raw):
                stats = player_stats({"FG":raw, "FG%":"50.0", "3PT":"0-4", "PTS":"10"})
                self.assertIsNone(stats["FGM"])
                self.assertIsNone(stats["FGA"])
                self.assertIsNone(stats["PRA"])
                self.assertEqual(stats["3PM"], 0)

    def test_transfer_missing_zero_and_pregame_cutoff(self):
        cutoff = datetime(2026, 11, 19, tzinfo=timezone.utc)
        rows, events = [], {}
        for i, (day, team, minutes) in enumerate([(11, "BOS", "30:30"), (13, "PHI", "32"),
                                                  (14, "PHI", "DNP"), (19, "PHI", "10")]):
            key = str(i)
            events[key] = dict(gameDate=f"2026-11-{day}T00:00Z", team={"abbreviation": team})
            stats = [minutes, "0", "--", "2"] if minutes != "DNP" else ["DNP"] * 4
            rows.append(dict(eventId=key, stats=stats))
        group = dict(displayName="2026-27 Regular Season", categories=[dict(events=rows + rows)])
        result = recent_games(dict(labels=["MIN", "PTS", "REB", "AST"], events=events,
                                   seasonTypes=[group]), cutoff)
        self.assertEqual([r["team"] for r in result], ["PHI", "BOS"])
        self.assertEqual(result[1]["MIN"], 30.5)
        self.assertEqual(result[0]["PTS"], 0)
        self.assertIsNone(result[0]["REB"])


class MatchRoster(unittest.IsolatedAsyncioTestCase):
    async def test_completed_match_uses_box_score(self):
        athletes = [{"athlete": {"id": "10", "displayName": "A"}}]
        summary = {"boxscore": {"players": [{"team": {"id": "20"}, "statistics": [{"athletes": athletes}]}]}}
        with patch("player_analysis.fetch", new_callable=AsyncMock) as fetch:
            found = await roster(None, summary, "20", "post", False)
            missing = await roster(None, summary, "19", "post", False)
            self.assertEqual(found["players"][0]["id"], "10")
            self.assertEqual(missing["players"], [])
            fetch.assert_not_awaited()
