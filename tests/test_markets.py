import unittest
from types import SimpleNamespace as Obj
from datetime import datetime, timezone
from markets import matches, extract


class Markets(unittest.TestCase):
    def test_event_requires_both_sides_and_tip(self):
        game = Obj(starts_at=datetime(2026,11,19,tzinfo=timezone.utc),
                   home=Obj(short="Magic",name="Orlando Magic",abbreviation="ORL"),
                   away=Obj(short="76ers",name="Philadelphia 76ers",abbreviation="PHI"))
        event = dict(status=dict(startsAt=game.starts_at.isoformat()),
                     teams={side:dict(names=dict(long=getattr(game,side).name)) for side in ("home","away")})
        self.assertTrue(matches(event,game))
        event["status"]["started"] = True
        self.assertFalse(matches(event,game))
        event["status"] = dict(startsAt="2026-11-20T00:00Z")
        self.assertFalse(matches(event,game))

    def test_sides_and_books_do_not_cross_lines(self):
        def offer(side, line, book):
            return dict(periodID="game",betTypeID="ou",statID="points",sideID=side,playerID="abc",
                        byBookmaker={book:dict(available=True,overUnder=line,odds="-110")})
        event = dict(players={"abc":{"firstName":"Tyrese","lastName":"Maxey"}},odds={
            "a":offer("over",20,"betmgm"),"b":offer("under",21,"betmgm"),"c":offer("under",20,"fanduel")})
        roster = [dict(id="1",name="Tyrese Maxey")]
        quotes = extract(event,roster)
        self.assertEqual([(q["book"],q["line"],q["over"],q["under"]) for q in quotes],
                         [("BetMGM",20,1.909,None),("BetMGM",21,None,1.909),("FanDuel",20,None,1.909)])
        self.assertFalse(extract(event,roster+roster))
