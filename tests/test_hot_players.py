import unittest

from hot_players import rank_players


def sample(name, team, games):
    player = dict(id=name, name=name, team=team)
    rows = [dict(PTS=p, REB=r, AST=a, PRA=p+r+a if None not in (p,r,a) else None)
            for p,r,a in games]
    return player, rows


class Leaders(unittest.TestCase):
    def test_one_pool_five_games_and_independent_categories(self):
        result, eligible = rank_players([
            sample("A", "PHI", [(14, 1, 2)] * 5),
            sample("B", "ORL", [(8, 9, 7)] * 5),
            sample("C", "ORL", [(10, None, 10)] * 5),
            sample("D", "PHI", [(10, 0, 0)] * 5 + [(99, 99, 99)]),
            sample("E", "PHI", [(50, 50, 50)] * 4),
        ])
        self.assertEqual([p["name"] for p in result["PTS"]], ["A", "C", "D"])
        self.assertEqual((result["PRA"][0]["name"], result["PRA"][0]["average"]), ("B", 24))
        self.assertEqual(result["AST"][0]["name"], "C")
        self.assertEqual(eligible, {"PRA":3,"PTS":4,"AST":4,"REB":3})
        self.assertEqual(result["REB"][-1]["average"], 0)
