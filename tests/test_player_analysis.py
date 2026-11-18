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

    def test_two_point_breakdown(self):
        for fg, three, expected in [("7-12", "4-8", (3, 4)), ("3-5", "3-5", (0, 0)),
                                    ("4-4", "0-2", (None, None)), ("1-5", None, (None, None))]:
            values = player_stats({"FG": fg, "3PT": three})
            self.assertEqual((values["2FGM"], values["2FGA"]), expected)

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


    def test_season_includes_more_than_ten_appearances_and_excludes_nonparticipants(self):
        cutoff = datetime(2026, 11, 18, tzinfo=timezone.utc)
        events = {str(i): {"gameDate": f"2026-11-{i:02d}T12:00Z"} for i in range(1, 20)}
        rows = [dict(eventId=str(i), stats=["20", "0"]) for i in range(1, 13)]
        rows.extend([
            dict(eventId="13", stats=["DNP - Coach's Decision", "0"]),
            dict(eventId="14", stats=["0:00", "0"]),
            dict(eventId="15", stats=["--", "0"]),
            dict(eventId="16", stats=["12", "5"], didNotPlay=True),
            dict(eventId="17", stats=["--", "6"]),
            dict(eventId="18", stats=["32", "10"]),
        ])
        phase = dict(displayName="Regular Season", categories=[dict(events=rows)])
        result = recent_games(dict(labels=["MIN", "PTS"], events=events, seasonTypes=[phase]), cutoff)
        self.assertEqual([r["id"] for r in result], ["17"] + [str(i) for i in range(12, 0, -1)])
        self.assertIsNone(result[0]["MIN"])
        self.assertIsNone(result[0]["PRA"])
        self.assertIsNone(result[0]["home"])
        self.assertEqual(result[1]["PTS"], 0)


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
