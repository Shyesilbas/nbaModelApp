"""Locked-season paper ledger graded against leak-free baselines.

Every frozen pre-tip prediction is compared with baselines computed from games strictly before
each game date: pure Elo (season opening Elo chained through the season's results, with home
court) for the win probability, and each side's last-10 points scored and allowed for the total
and margin. Results are split by model version and origin (live vs backfill), because a summary
over mixed releases does not describe any one model. Used by scripts/paper_ledger_report.py and
the paper-trading API.
"""
from __future__ import annotations

import math
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score

from src.api.services.paper_trading import COUNTED_SEASON_TYPES, CONFIDENCE_BANDS, grade, load_results, read_ledger
from src.core.artifact_paths import production_release, win_model_releases
from src.core.data_paths import get_data_paths
from src.core.season_utils import normalize_season
from src.evaluation.bootstrap import paired_block_bootstrap, paired_block_bootstrap_auc
from src.evaluation.ledger_detail import player_summary, shadow_summary
from src.features.continuous_elo import ContinuousEloEngine
from src.features.win_strength_features import season_opening_ratings
from src.processing.season_type_normalizer import drop_preseason

MIN_PRIOR_GAMES = 3  # last-10 baseline needs at least this many earlier games for both teams
LAST_N = 10
# Bands of the predicted score margin (absolute, points) for the margin tracking table.
MARGIN_BANDS = [(0.0, 3.0), (3.0, 6.0), (6.0, 10.0), (10.0, math.inf)]
NEAR_POINTS = (3, 6)
WALK_FORWARD_JSON = Path(__file__).resolve().parents[2] / "reports" / "evaluation" / "multi_season_walk_forward_backtest.json"


def margin_sigma() -> float | None:
    """Spread of the margin error expected from history: walk-forward margin MAE x sqrt(pi / 2) (normal errors)."""
    try:
        import json
        mae = json.loads(WALK_FORWARD_JSON.read_text(encoding="utf-8"))["aggregate_score"]["model_margin_mae"]
    except (OSError, KeyError, ValueError):
        return None
    return float(mae) * math.sqrt(math.pi / 2.0)


def _phi(x: np.ndarray) -> np.ndarray:
    return 0.5 * (1.0 + np.vectorize(math.erf)(x / math.sqrt(2.0)))


def _team_games(season: str) -> pd.DataFrame:
    path = Path(get_data_paths(season).team_games_raw)
    if not path.exists():
        return pd.DataFrame()
    df = pd.read_csv(path, dtype={"GAME_ID": str})
    df["GAME_ID"] = df["GAME_ID"].str.zfill(10)
    return drop_preseason(df[df["SEASON_TYPE"].isin(COUNTED_SEASON_TYPES)].dropna(subset=["PTS"]))


def elo_baseline(season: str, games: pd.DataFrame) -> dict[str, float]:
    """Pregame home-win probability from pure Elo for every finished game of the season."""
    if games.empty:
        return {}
    engine = ContinuousEloEngine(initial_ratings=season_opening_ratings(season) or None)
    out = engine.transform_games(games)
    home = out[out["IS_HOME"].astype(bool)]
    return dict(zip(home["GAME_ID"].astype(str).str.zfill(10), home["ELO_EXPECTED_WIN_PROB"].astype(float)))


def _previous_season(season: str) -> str:
    start = int(season[:4]) - 1
    return f"{start}-{str(start + 1)[-2:]}"


def home_edge(season: str) -> float:
    """Mean home margin of the previous season's games: the constant of the last-10 margin baseline."""
    prev = _team_games(_previous_season(season))
    home = prev[prev["MATCHUP"].str.contains("vs.", regex=False)]
    return float(home["PLUS_MINUS"].mean()) if not home.empty else 0.0


def last10_baseline(games: pd.DataFrame, edge: float) -> dict[str, dict[str, float]]:
    """Total and margin from both teams' last-10 points scored and allowed, earlier dates only."""
    if games.empty:
        return {}
    df = games[["GAME_ID", "GAME_DATE", "TEAM_ABBREVIATION", "MATCHUP", "PTS", "PLUS_MINUS"]].copy()
    df["GAME_DATE"] = pd.to_datetime(df["GAME_DATE"])
    df["OPP_PTS"] = df["PTS"] - df["PLUS_MINUS"]
    df = df.sort_values(["TEAM_ABBREVIATION", "GAME_DATE", "GAME_ID"])
    grp = df.groupby("TEAM_ABBREVIATION")
    df["PTS_L10"] = grp["PTS"].transform(lambda s: s.shift(1).rolling(LAST_N, min_periods=1).mean())
    df["ALLOWED_L10"] = grp["OPP_PTS"].transform(lambda s: s.shift(1).rolling(LAST_N, min_periods=1).mean())
    df["PRIOR"] = grp.cumcount()
    home = df[df["MATCHUP"].str.contains("vs.", regex=False)].set_index("GAME_ID")
    away = df[df["MATCHUP"].str.contains("@", regex=False)].set_index("GAME_ID")
    both = home.join(away, lsuffix="_H", rsuffix="_A", how="inner")
    both = both[(both["PRIOR_H"] >= MIN_PRIOR_GAMES) & (both["PRIOR_A"] >= MIN_PRIOR_GAMES)]
    total = (both["PTS_L10_H"] + both["ALLOWED_L10_H"] + both["PTS_L10_A"] + both["ALLOWED_L10_A"]) / 2.0
    margin = ((both["PTS_L10_H"] - both["ALLOWED_L10_H"]) - (both["PTS_L10_A"] - both["ALLOWED_L10_A"])) / 2.0 + edge
    return {gid: {"total": float(t), "margin": float(m)} for gid, t, m in zip(both.index, total, margin)}


def _brier(p: float, y: float) -> float:
    return (p - y) ** 2


def _log_loss(p: float, y: float) -> float:
    pc = min(max(p, 1e-6), 1 - 1e-6)
    return -(y * math.log(pc) + (1 - y) * math.log(1 - pc))


def _margin_cells(rows: list[dict], sigma: float | None = None) -> dict:
    """Margin tracking for one group of graded games.

    The favourite is the side the score model puts ahead. The handicap line is the predicted margin
    rounded down to a whole point plus 0.5, given to the underdog: model 113-111 gives the underdog +2.5.
    It holds when the favourite wins by less than the line or loses; "both" is the favourite winning
    while the line holds. The near rates count games whose margin landed within 3 / 6 points of the
    prediction, for the model and for the last-10 baseline on the games that have one. With ``sigma``
    (the historical margin error spread) the expected rates under normal errors are added, the way the
    win calibration table pairs mean confidence with realised accuracy."""
    pred = np.array([r["predicted_margin"] for r in rows], dtype=float)
    act = np.array([r["actual_margin"] for r in rows], dtype=float)
    side = np.where(pred >= 0, 1.0, -1.0)
    fav_pred, fav_act = np.abs(pred), act * side
    line = np.floor(fav_pred) + 0.5
    out = {
        "games": len(rows),
        "mean_predicted": round(float(fav_pred.mean()), 2),
        "mean_actual": round(float(fav_act.mean()), 2),
        "favorite_won": round(float((fav_act > 0).mean()), 4),
        "line_held": round(float((fav_act < line).mean()), 4),
        "both": round(float(((fav_act > 0) & (fav_act < line)).mean()), 4),
    }
    if sigma:
        p_line, p_lose = _phi((line - fav_pred) / sigma), _phi(-fav_pred / sigma)
        out["expected_favorite_won"] = round(float((1.0 - p_lose).mean()), 4)
        out["expected_line_held"] = round(float(p_line.mean()), 4)
        out["expected_both"] = round(float((p_line - p_lose).mean()), 4)
    for k in NEAR_POINTS:
        out[f"within_{k}"] = round(float((np.abs(pred - act) <= k).mean()), 4)
    base = [(r["base_margin"], r["actual_margin"]) for r in rows if r.get("base_margin") is not None]
    if base:
        b, a = np.array(base, dtype=float).T
        out["baseline_games"] = len(base)
        for k in NEAR_POINTS:
            out[f"base_within_{k}"] = round(float((np.abs(b - a) <= k).mean()), 4)
    return out


def margin_tracking(rows: list[dict]) -> dict | None:
    """Margin tracking by predicted-margin band plus the pooled row, with a paired bootstrap of the near rates."""
    if not rows:
        return None
    sigma = margin_sigma()
    bands = []
    for lo, hi in MARGIN_BANDS:
        sub = [r for r in rows if lo <= abs(r["predicted_margin"]) < hi]
        if sub:
            label = f"{lo:g}+" if math.isinf(hi) else f"{lo:g}-{hi:g}"
            bands.append({"label": label, **_margin_cells(sub, sigma)})
    out = {"bands": bands, "all": _margin_cells(rows, sigma), "sigma": round(sigma, 2) if sigma else None}
    paired = [r for r in rows if r.get("base_margin") is not None]
    if paired:
        dates = np.array([r["game_date"] for r in paired])
        for k in NEAR_POINTS:
            # Positive = the model lands near the result more often than the baseline.
            diff = np.array([float(abs(r["predicted_margin"] - r["actual_margin"]) <= k) - float(abs(r["base_margin"] - r["actual_margin"]) <= k)
                             for r in paired])
            out[f"within_{k}_vs_last10"] = paired_block_bootstrap(diff, dates)
    return out


def summarize_group(rows: list[dict]) -> dict:
    n = len(rows)
    if not n:
        return {"games": 0}
    y = np.array([r["y"] for r in rows], dtype=float)
    p = np.array([r["home_win_probability"] for r in rows], dtype=float)
    out = {
        "games": n,
        "accuracy": round(float(np.mean([r["correct"] for r in rows])), 4),
        "brier": round(float(np.mean((p - y) ** 2)), 4),
        "log_loss": round(float(np.mean([_log_loss(pi, yi) for pi, yi in zip(p, y)])), 4),
        "home_win_rate": round(float(y.mean()), 4),
        "mae_total": round(float(np.mean([abs(r["predicted_total"] - r["actual_total"]) for r in rows])), 2),
        "mae_margin": round(float(np.mean([abs(r["predicted_margin"] - r["actual_margin"]) for r in rows])), 2),
    }
    elo_rows = [r for r in rows if r.get("elo_prob") is not None]
    if elo_rows:
        pe = np.array([r["elo_prob"] for r in elo_rows])
        ye = np.array([r["y"] for r in elo_rows], dtype=float)
        out["elo_games"] = len(elo_rows)
        out["elo_brier"] = round(float(np.mean((pe - ye) ** 2)), 4)
        out["elo_accuracy"] = round(float(np.mean((pe >= 0.5) == (ye == 1.0))), 4)
        if 0 < ye.sum() < len(ye):
            pm = np.array([r["home_win_probability"] for r in elo_rows])
            out["roc_auc"] = round(float(roc_auc_score(ye, pm)), 4)
            out["elo_auc"] = round(float(roc_auc_score(ye, pe)), 4)
            out["auc_vs_elo"] = paired_block_bootstrap_auc(ye, pm, pe, np.array([r["game_date"] for r in elo_rows]))
        out["brier_vs_elo"] = paired_block_bootstrap(
            np.array([_brier(r["home_win_probability"], r["y"]) - _brier(r["elo_prob"], r["y"]) for r in elo_rows]),
            np.array([r["game_date"] for r in elo_rows]),
        )
    base_rows = [r for r in rows if r.get("base_total") is not None]
    if base_rows:
        out["baseline_games"] = len(base_rows)
        out["base_mae_total"] = round(float(np.mean([abs(r["base_total"] - r["actual_total"]) for r in base_rows])), 2)
        out["base_mae_margin"] = round(float(np.mean([abs(r["base_margin"] - r["actual_margin"]) for r in base_rows])), 2)
        dates = np.array([r["game_date"] for r in base_rows])
        out["total_vs_last10"] = paired_block_bootstrap(
            np.array([abs(r["predicted_total"] - r["actual_total"]) - abs(r["base_total"] - r["actual_total"]) for r in base_rows]), dates
        )
        out["margin_vs_last10"] = paired_block_bootstrap(
            np.array([abs(r["predicted_margin"] - r["actual_margin"]) - abs(r["base_margin"] - r["actual_margin"]) for r in base_rows]), dates
        )
    bands = []
    for lo, hi in CONFIDENCE_BANDS:
        sub = [r for r in rows if lo <= max(r["home_win_probability"], 1 - r["home_win_probability"]) < hi]
        if sub:
            bands.append({
                "label": f"{round(lo * 100)}-{min(round(hi * 100), 100)}%",
                "games": len(sub),
                "mean_confidence": round(float(np.mean([max(r["home_win_probability"], 1 - r["home_win_probability"]) for r in sub])), 4),
                "accuracy": round(float(np.mean([r["correct"] for r in sub])), 4),
            })
    out["bands"] = bands
    out["margin_tracking"] = margin_tracking(rows)
    return out


def build_report(season: str, graded: list[dict] | None = None) -> dict:
    """Ledger metrics by release; ``graded`` (from ``paper_trading.grade``) skips re-reading the ledger."""
    season = normalize_season(season)
    if graded is None:
        graded = grade(read_ledger(season), load_results(season))
    games = _team_games(season)
    elo = elo_baseline(season, games)
    base = last10_baseline(games, home_edge(season))

    final = []
    for g in graded:
        if g["status"] != "final" or not g["valid"]:
            continue
        row = dict(g)
        row["y"] = 1.0 if g["actual_winner"] == g["home_team"] else 0.0
        row["elo_prob"] = elo.get(g["game_id"])
        b = base.get(g["game_id"])
        row["base_total"] = b["total"] if b else None
        row["base_margin"] = b["margin"] if b else None
        final.append(row)

    release = production_release()
    groups: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for r in final:
        groups[(r.get("model_version") or "?", r["origin"])].append(r)
    current_live = groups.get((release, "live"), [])
    # WIN is often re-promoted unchanged; its record spans every release with today's WIN model.
    win_releases = sorted(win_model_releases({v for v, _ in groups}), key=lambda v: (len(v), v))
    win_live = [r for v in win_releases for r in groups.get((v, "live"), [])]

    weekly = []
    if current_live:
        df = pd.DataFrame(current_live)
        df["week"] = pd.to_datetime(df["game_date"]).dt.to_period("W-SUN").dt.start_time.dt.date.astype(str)
        for week, sub in df.groupby("week"):
            rows = sub.to_dict("records")
            s = summarize_group(rows)
            weekly.append({"week": week, **{k: s.get(k) for k in ("games", "accuracy", "brier", "elo_brier", "mae_total", "mae_margin")}})

    return {
        "season": season,
        "generated_utc": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "production_release": release,
        "ledger_rows": len(graded),
        "graded": len(final),
        "pending": sum(1 for g in graded if g["status"] == "pending"),
        "invalid_late": sum(1 for g in graded if not g["valid"]),
        "last_game_date": max((r["game_date"] for r in final), default=None),
        "current_live": summarize_group(current_live),
        "win_releases": win_releases,
        "win_current_live": summarize_group(win_live),
        "all_valid": summarize_group(final),
        "by_version": {f"{v}/{o}": summarize_group(rows) for (v, o), rows in sorted(groups.items())},
        "weekly_current_live": weekly,
        "shadow_current_live": shadow_summary(win_live),
        "players_current_live": player_summary(current_live, season),
    }
