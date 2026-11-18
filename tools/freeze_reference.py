"""Run with the reference environment. Import only from an isolated git archive."""
import argparse
from contextlib import ExitStack
import io
import json
import math
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
from unittest.mock import patch

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from samples import cases

REV = "cf1d8e6e7586c84c37bfc8d187f65049088cd034"
TEAM = {"BOS": 1610612738, "NYK": 1610612752, "LAL": 1610612747, "CHI": 1610612741}
METRICS = ("PTS", "REB", "AST", "PRA", "3PM", "FGA", "3PA")


def capture(engine, spec, games, defense):
    logs = pd.DataFrame([{
        **g, "PLAYER_ID": g["player"], "PLAYER_NAME": "Atleta A",
        "TEAM_ID": TEAM[g["team"]], "GAME_DATE": g["date"],
        "MATCHUP": f"{g['team']} vs. {g['opponent']}", "FG3M": g["3PM"],
        "FG3A": g["3PA"], "PRA": g["PTS"] + g["REB"] + g["AST"]
    } for g in games])
    team, opp = TEAM[spec["team"]], TEAM[spec["opponent"]]
    roster = pd.DataFrame([dict(PLAYER="Atleta A", PLAYER_ID=spec["player"], POSITION="G")])
    profiles = {"MATCHUP_DIFF": defense["PRA"][1]}
    percentiles = {"TEAM_ID": opp, "TEAM_DEF_TEAM_COUNT": 30}
    for m, (pct, diff) in defense.items():
        profiles.update({f"OPP_{m}_ALLOWED": 10 + diff, f"LEAGUE_{m}_BASELINE": 10,
                         f"MATCHUP_DIFF_{m}": diff})
        percentiles[f"TEAM_DEF_PCT_{m}"] = pct
        percentiles[f"TEAM_DEF_RANK_{m}"] = 15
        percentiles[f"TEAM_DEF_{m}"] = 10

    with ExitStack() as stack:
        for target, value in (("get_espn_team_roster", roster),
                              ("get_espn_roster_player_logs", logs),
                              ("get_espn_team_defense_percentiles", pd.DataFrame([percentiles]))):
            stack.enter_context(patch.object(engine, target, return_value=value))
        stack.enter_context(patch.object(engine, "get_position_opponent_profile_v2",
                            side_effect=lambda season, opponent, pos, **kw: dict(profiles, POSITION_GROUP=pos)))
        engine.build_team_table.clear()
        table = engine.build_team_table(team, "2026-27", as_of_date=spec["cutoff"])
        table["INJ_STATUS"] = "Out" if spec["unavailable"] else "Available"
        table["IS_UNAVAILABLE"] = spec["unavailable"]
        table["PROJECTED_MINUTES_EXTERNAL"] = spec["external_minutes"]
        if spec.get("explicit_counts"):
            for n in (5, 10):
                table[f"L{n}_GP"] = min(n, len(games))
        row = engine.enrich_team_with_context(table, team, opp, spec["opponent"],
                                              "2026-27", as_of_date=spec["cutoff"]).iloc[0]

    def number(key):
        v = float(row[key])
        return v if math.isfinite(v) else None
    fields = {"rate": "RATE_{}_V1", "team": "TEAM_DEF_SCORE_{}_V3",
              "position": "POSITION_SCORE_{}_V3", "h2h": "H2H_SCORE_{}_V3",
              "score": "MATCHUP_SCORE_{}_V1", "projection": "PROJ_{}_V1"}
    return {"minutes": number("PROJ_MIN_V1"), "games": int(row["SEASON_GP"]),
            "h2h_games": int(row["H2H_GP"]),
            "metrics": {m: {k: number(col.format(m)) for k, col in fields.items()} for m in METRICS}}


def compare_history(checkout, tracker):
    from matchup import evaluate

    def records(name):
        blob = subprocess.check_output(["git", "-C", checkout, "show",
                                        f"{REV}:data/model_{name}.jsonl"])
        return [json.loads(line) for line in blob.splitlines()]

    snapshots, results = records("snapshots"), records("results")
    legacy = tracker.tracking_frame(snapshots, results).set_index("key")
    actuals = {r["key"]: r["actual"] for r in results}
    for snap in snapshots:
        key = snap["key"]
        replay = evaluate(snap["projection"], snap.get("line"), actuals.get(key))
        original = legacy.loc[key]
        for field, column in (("target", "target_minimum"), ("reached", "target_reached"),
                              ("deficit", "shortfall")):
            value = original[column]
            if replay[field] != (None if pd.isna(value) else value):
                raise ValueError(f"{key} {field}: {replay[field]} vs {value}")
    print(f"Histórico conferido: {len(snapshots)} previsões, {len(results)} resultados.")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("checkout", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--verify-history", action="store_true")
    args = parser.parse_args()
    archive = subprocess.check_output(["git", "-C", args.checkout, "archive", REV, "--", "*.py"])
    with tempfile.TemporaryDirectory() as tmp:
        with tarfile.open(fileobj=io.BytesIO(archive)) as files:
            files.extractall(tmp, filter="data")
        sys.path.insert(0, tmp)
        import processamento
        import model_tracking
        if args.verify_history:
            compare_history(args.checkout, model_tracking)
        golden = {name: capture(processamento, spec, games, defense)
                  for name, spec, games, defense in cases()}
        evaluation = []
        for projection, line, actual in [(27.4, 27.5, 27), (22.0, 22, 22), (4.00001, None, 5)]:
            snap = dict(key="test", projection=projection)
            settled = model_tracking.tracking_frame([snap], [dict(key="test", actual=actual)]).iloc[0]
            ctx = processamento.get_line_context(pd.Series({"PROJ_PTS_V1":projection}), "PTS", line)
            edge = ctx["edge"]
            evaluation.append(dict(projection=projection, line=line, actual=actual,
                                   expected=dict(target=int(settled.target_minimum),
                                                 reached=bool(settled.target_reached),
                                                 deficit=float(settled.shortfall),
                                                 edge=float(edge) if ctx["has_active_line"] else None)))
    args.output.write_text(json.dumps(dict(commit=REV, cases=golden, evaluation=evaluation),
                                      indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
