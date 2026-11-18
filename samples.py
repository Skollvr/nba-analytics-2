"""Load the same frozen pregame provider inputs for both implementations."""
import json
from pathlib import Path

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def read(name):
    return json.loads((FIXTURES / name).read_text())


def cases():
    games = read("games.json")
    for name, spec in read("cases.json").items():
        rows = []
        for game in games:
            if game["date"] in spec["dates"] and game["date"] < spec["cutoff"]:
                missing = spec.get("missing", {}).get(game["date"], [])
                rows.append(dict(game, **dict.fromkeys(missing)))
        yield name, spec, rows, read("defense.json")
