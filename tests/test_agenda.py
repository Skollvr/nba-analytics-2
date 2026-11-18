import unittest

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
from agenda import app

DAY = "2026-11-18"


def event(gid="1", tip="2026-11-19T02:59Z", state="pre", name="STATUS_SCHEDULED"):
    sides = [
        {"homeAway": side, "score": score, "team": {"displayName": team, "abbreviation": team}}
        for side, team, score in [("home", "BOS", "99"), ("away", "CLE", "94")]
    ]
    return {"id": gid, "date": tip, "competitions": [{"competitors": sides}],
            "status": {"type": {"name": name, "state": state}, "period": 4, "displayClock": "0:33"}}


class Agenda(unittest.TestCase):
    def request(self, pages, day=DAY):
        with patch("agenda.fetch_day", new=AsyncMock(side_effect=pages)):
            with TestClient(app) as client:
                return client.get("/api/agenda", params={"data": day})

    def test_midnight_and_overlap(self):
        # 02:59 UTC is 23:59 BRT; 03:00 UTC is already the next local date.
        actual = self.request([[event()], [event("2", "2026-11-19T03:00Z")], [event()]]).json()
        self.assertEqual(1, len(actual["games"]))
        game = actual["games"][0]
        self.assertEqual(game["starts_at"], "2026-11-18T23:59:00-03:00")
        self.assertEqual((game["away"]["name"], game["home"]["name"]), ("CLE", "BOS"))
        self.assertFalse(actual["partial"])

    def test_empty(self):
        response = self.request([[], [], []])
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["games"], [])

    def test_failure_and_malformed(self):
        for pages in ([TimeoutError(), [], []], [[], [{}], []], [TimeoutError()] * 3):
            with self.subTest(pages=pages):
                self.assertEqual(self.request(pages).status_code, 503)

    def test_partial(self):
        answer = self.request([TimeoutError(), [], [event()]])
        self.assertEqual(answer.status_code, 200)
        self.assertTrue(answer.json()["partial"])

    def test_game_state(self):
        for name, state, expected in [
            ("STATUS_IN_PROGRESS", "in", "live"), ("STATUS_FINAL", "post", "final"),
            ("STATUS_POSTPONED", "pre", "postponed"), ("STATUS_SCHEDULED", "pre", "scheduled"),
        ]:
            with self.subTest(status=name):
                game = self.request([[], [], [event(name=name, state=state)]]).json()["games"][0]
                self.assertEqual(game["status"], expected)
                self.assertEqual(game["home"]["score"], 99)

    def test_invalid_date(self):
        self.assertEqual(self.request([], day="data-invalida").status_code, 422)
