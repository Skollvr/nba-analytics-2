import unittest
from math import isclose

from matchup import evaluate, project
from samples import cases, read

TOLERANCE = 1e-6


class Parity(unittest.TestCase):
    def same(self, path, expected, observed):
        if isinstance(expected, dict):
            self.assertEqual(expected.keys(), observed.keys(), path)
            for key in expected:
                self.same(f"{path}.{key}", expected[key], observed[key])
        elif type(expected) is float:
            self.assertIsNotNone(observed, path)
            self.assertTrue(isclose(expected, observed, abs_tol=TOLERANCE, rel_tol=0),
                            f"{path}: {observed} vs {expected}")
        else:
            self.assertEqual(expected, observed, path)

    def test_frozen_projections(self):
        golden = read("reference.json")["cases"]
        self.assertEqual(set(golden), {name for name, *_ in cases()})
        for name, spec, games, defense in cases():
            with self.subTest(case=name):
                self.same(name, golden[name], project(spec, games, defense))

    def test_settlement(self):
        for case in read("reference.json")["evaluation"]:
            result = evaluate(case["projection"], case["line"], case["actual"])
            self.same(str(case["projection"]), case["expected"], result)

    def test_input_boundaries(self):
        _, spec, games, defense = next(cases())
        other = dict(games[0], player=999, PTS=100)
        future = dict(games[0], date=spec["cutoff"], PTS=100)
        self.assertEqual(project(spec, games, defense), project(spec, games + [other, future], defense))
        self.assertIsNone(evaluate(10, 9.5, None)["reached"])
