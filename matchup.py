"""Independent numerical replay of Matchup V4 on normalized pregame logs."""
from math import ceil, isfinite
from statistics import mean, median

SCALE = {"PTS": 1.0, "REB": 0.7, "AST": 0.5, "PRA": 1.5,
         "3PM": 0.25, "FGA": 0.8, "3PA": 0.5}
SHOOTING = ("3PM", "FGA", "3PA")


def stat(game, metric):
    if metric == "PRA":
        return sum(game[m] or 0 for m in ("PTS", "REB", "AST"))
    return game[metric]


def average(games, metric):
    values = [stat(g, metric) for g in games]
    if metric in SHOOTING:
        values = [v for v in values if v is not None]
    return mean(v or 0 for v in values) if values else 0.0


def weighted(pairs):
    pairs = list(pairs)
    total = sum(w for _, w in pairs)
    return sum(x * w for x, w in pairs) / total if total else 0.0


def unit(score):
    return min(1.0, max(-1.0, score))


def project(spec, games, defense):
    """Replay a pregame roster member. Logs are current-season, provider-normalized."""
    history = sorted((g for g in games if g["player"] == spec["player"]
                      and g["date"] < spec["cutoff"]), key=lambda g: g["date"], reverse=True)
    windows = (history, history[:10], history[:5])
    season_minutes = average(history, "MIN")
    minute_samples = [season_minutes] + [median(g["MIN"] for g in w) if w else 0
                                        for w in windows[1:]]
    minutes = weighted((v, w) for v, w in zip(minute_samples, (.4, .35, .25)) if v > 0)
    if (spec.get("external_minutes") or 0) > 0:
        minutes = spec["external_minutes"]
    if spec["unavailable"]:
        minutes = 0.0
    elif not history:
        minutes = None

    # The dashboard passes GP for the season only. A normalized caller may
    # explicitly supply L10/L5 game counts, enabling all three rate windows.
    weights = (.5, .3, .2) if spec.get("explicit_counts") else (.5,)
    h2h = [g for g in history if spec["opponent"] in (g["opponent"], g["team"])][:6]
    result = {}
    for metric, scale in SCALE.items():
        season = average(history, metric)
        rates = []
        for window, weight in zip(windows, weights):
            duration = average(window, "MIN")
            if duration > 0:
                rates.append((average(window, metric) / duration, weight))
        rate = weighted(rates)
        values = [stat(g, metric) for g in h2h if stat(g, metric) is not None]
        h2h_mean = weighted((v, .85 ** rank) for rank, v in enumerate(values))
        h2h_score = unit((h2h_mean - season) / max(season, .01) / .18) if h2h and season > 0 else 0
        pct, diff = defense[metric]
        team = unit(2 * ((pct or .5) - .5))
        position = unit(diff / scale / 1.5)
        score = .55 * team + .15 * position + .30 * min(1, len(h2h) / 4) * h2h_score
        prediction = minutes * rate * (1 + .06 * score) if history else None
        if metric in SHOOTING and sum(g[metric] is not None for g in history) < .8 * len(history):
            prediction = None
        result[metric] = dict(rate=rate, team=team, position=position, h2h=h2h_score,
                              score=score, projection=prediction)

    if history:
        result["PRA"]["projection"] = sum(result[m]["projection"] for m in ("PTS", "REB", "AST"))
    three_pa = result["3PA"]["projection"]
    fga = result["FGA"]
    invalid_attempts = any(average(w, "FGA") < average(w, "3PA") for w in windows)
    if fga["projection"] is None or three_pa is None or invalid_attempts:
        fga["projection"] = None
    else:
        two_rate = fga["rate"] - result["3PA"]["rate"]
        fga["projection"] = minutes * two_rate * (1 + .06 * fga["score"]) + three_pa
    if three_pa is not None and result["3PM"]["projection"] is not None:
        result["3PM"]["projection"] = min(three_pa, result["3PM"]["projection"])
    return dict(minutes=minutes, games=len(history), h2h_games=len(h2h), metrics=result)


def evaluate(projection, line, actual):
    """A missing observation leaves an open target. Edge uses the decimal forecast."""
    if projection is None or not isfinite(projection) or projection < 0:
        return dict(target=None, reached=None, deficit=None, edge=None)
    target = ceil(projection)
    observed = actual is not None and isfinite(actual)
    has_line = line is not None and isfinite(line) and line > 0
    return dict(target=target, reached=actual >= target if observed else None,
                deficit=max(target - actual, 0) if observed else None,
                edge=projection - line if has_line else None)
