"""Paper trading ledger: what the model predicted before tip-off versus what happened.

One frozen record per game (first write wins, never rewritten), stored per season as
JSONL under data/predictions/. Grading joins the ledger with finished games from
the season's raw team_games.csv at read time, so the ledger holds predictions only.
"""
from __future__ import annotations

import json
import logging
import math
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

import pandas as pd

from src.core.data_paths import ROOT, get_data_paths
from src.core.season_utils import normalize_season, season_to_file_token

logger = logging.getLogger(__name__)

LEDGER_DIR = ROOT / "data" / "predictions"
COUNTED_SEASON_TYPES = ("Regular Season", "Playoffs", "PlayIn", "Play-In")
CONFIDENCE_BANDS = ((0.5, 0.6), (0.6, 0.7), (0.7, 0.8), (0.8, 1.01))


def ledger_path(season: str, ledger_dir: Path = LEDGER_DIR) -> Path:
    token = season_to_file_token(normalize_season(season))
    return ledger_dir / f"paper_ledger_{token}.jsonl"


def read_ledger(season: str, ledger_dir: Path = LEDGER_DIR) -> List[Dict[str, Any]]:
    path = ledger_path(season, ledger_dir)
    if not path.exists():
        return []
    rows = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def append_records(season: str, records: Iterable[Dict[str, Any]], ledger_dir: Path = LEDGER_DIR) -> int:
    """Append records for games not yet in the ledger. Returns how many were written."""
    existing = {r["game_id"] for r in read_ledger(season, ledger_dir)}
    fresh = []
    for rec in records:
        if rec["game_id"] in existing:
            continue
        existing.add(rec["game_id"])
        fresh.append(rec)
    if not fresh:
        return 0
    path = ledger_path(season, ledger_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a", encoding="utf-8") as f:
        for rec in fresh:
            f.write(json.dumps(rec) + "\n")
    return len(fresh)


def build_record(
    game_id: str,
    game_date: str,
    start_utc: str,
    home_team: str,
    away_team: str,
    model_version: str,
    home_win_probability: float,
    predicted_home_score: float,
    predicted_away_score: float,
    now: Optional[datetime] = None,
    origin: str = "live",
    injury_report: Optional[Dict[str, Any]] = None,
    features: Optional[Dict[str, float]] = None,
    players: Optional[List[Dict[str, Any]]] = None,
    shadow: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    p = float(home_win_probability)
    record = {
        "game_id": str(game_id).zfill(10),
        "game_date": str(game_date),
        "start_utc": str(start_utc),
        "created_utc": (now or datetime.now(timezone.utc)).isoformat(),
        "home_team": home_team,
        "away_team": away_team,
        "model_version": model_version,
        "origin": origin,
        "home_win_probability": round(p, 4),
        "predicted_winner": home_team if p >= 0.5 else away_team,
        "predicted_home_score": round(float(predicted_home_score), 1),
        "predicted_away_score": round(float(predicted_away_score), 1),
    }
    if injury_report is not None:
        # Official injury report the prediction was made with (published time, who filed, players listed).
        record["injury_report"] = injury_report
    if features:
        # Model inputs as served, so a later gap to the baselines can be traced to a feature.
        record["features"] = features
    if players:
        # Frozen PLAYER projections (see player_rows): graded against the box score at read time.
        record["players"] = players
    if shadow:
        # Home-win probability of shadow candidates (name -> probability); never shown as the call.
        record["shadow"] = shadow
    return record


# Per-game detail kept in the ledger for evaluation; the page payload leaves it out.
DETAIL_FIELDS = ("features", "players", "shadow")


def player_rows(players: Iterable[Any], team: str) -> List[Dict[str, Any]]:
    """Compact ledger rows from GameFullPlayer projections: reconciled pts/reb/ast, raw model points, minutes."""
    rows = []
    for p in players:
        if p.player_id is None:
            continue
        rows.append({"id": int(p.player_id), "team": team, "status": p.status, "min": p.proj_min,
                     "pts": p.proj_pts, "reb": p.proj_reb, "ast": p.proj_ast, "raw_pts": p.raw_pts})
    return rows


def load_results(season: str) -> Dict[str, Dict[str, Any]]:
    """Finished games keyed by zero-padded GAME_ID with home/away teams and points."""
    path = Path(get_data_paths(season).team_games_raw)
    if not path.exists():
        return {}
    return results_from_frame(pd.read_csv(path, dtype={"GAME_ID": str}))


def results_from_frame(df: pd.DataFrame) -> Dict[str, Dict[str, Any]]:
    """load_results on an already loaded raw team game log (for example an older git revision of it)."""
    df = df[df["SEASON_TYPE"].isin(COUNTED_SEASON_TYPES)].dropna(subset=["PTS"])
    results: Dict[str, Dict[str, Any]] = {}
    for gid, grp in df.groupby("GAME_ID"):
        home = grp[grp["MATCHUP"].str.contains("vs.", regex=False)]
        away = grp[grp["MATCHUP"].str.contains("@", regex=False)]
        if len(home) != 1 or len(away) != 1:
            continue
        results[str(gid).zfill(10)] = {
            "home_team": home.iloc[0]["TEAM_ABBREVIATION"],
            "away_team": away.iloc[0]["TEAM_ABBREVIATION"],
            "home_score": int(home.iloc[0]["PTS"]),
            "away_score": int(away.iloc[0]["PTS"]),
        }
    return results


def grade(
    records: List[Dict[str, Any]],
    results: Dict[str, Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Attach the outcome to each record. A record made after tip-off is flagged and never counted."""
    graded = []
    for rec in records:
        row = dict(rec)
        row["origin"] = rec.get("origin", "live")
        # Backfill records are as-of re-predictions (features use only earlier games), not frozen calls.
        row["valid"] = row["origin"] == "backfill" or rec["created_utc"] < rec["start_utc"].replace("Z", "+00:00")
        res = results.get(rec["game_id"])
        row["status"] = "final" if res else "pending"
        if res:
            hs, as_ = res["home_score"], res["away_score"]
            winner = res["home_team"] if hs > as_ else res["away_team"]
            row.update(
                actual_home_score=hs,
                actual_away_score=as_,
                actual_winner=winner,
                correct=winner == rec["predicted_winner"],
                predicted_margin=round(rec["predicted_home_score"] - rec["predicted_away_score"], 1),
                actual_margin=hs - as_,
                predicted_total=round(rec["predicted_home_score"] + rec["predicted_away_score"], 1),
                actual_total=hs + as_,
            )
        graded.append(row)
    return graded


def _elo_accuracy(done: List[Dict[str, Any]]) -> Optional[float]:
    """Share of finished games the higher-Elo side won (games with no Elo call are left out)."""
    rows = [g for g in done if g.get("elo_winner")]
    return round(sum(g["elo_winner"] == g["actual_winner"] for g in rows) / len(rows), 4) if rows else None


def summarize(graded: List[Dict[str, Any]]) -> Dict[str, Any]:
    done = [g for g in graded if g["status"] == "final" and g["valid"]]
    summary: Dict[str, Any] = {
        "games_logged": len(graded),
        "games_pending": sum(1 for g in graded if g["status"] == "pending"),
        "games_graded": len(done),
        "backfilled_graded": sum(1 for g in done if g["origin"] == "backfill"),
        "invalid_late": sum(1 for g in graded if not g["valid"]),
    }
    if not done:
        return {**summary, "accuracy": None, "brier": None, "log_loss": None, "home_baseline_accuracy": None,
                "elo_accuracy": None, "mae_margin": None, "mae_total": None, "bands": []}

    n = len(done)
    brier = log_loss = 0.0
    home_wins = 0
    for g in done:
        p = g["home_win_probability"]
        y = 1.0 if g["actual_winner"] == g["home_team"] else 0.0
        home_wins += int(y)
        brier += (p - y) ** 2
        pc = min(max(p, 1e-6), 1 - 1e-6)
        log_loss -= y * math.log(pc) + (1 - y) * math.log(1 - pc)

    bands = []
    for lo, hi in CONFIDENCE_BANDS:
        sub = [g for g in done if lo <= max(g["home_win_probability"], 1 - g["home_win_probability"]) < hi]
        if sub:
            bands.append({
                "label": f"{round(lo * 100)}-{min(round(hi * 100), 100)}%",
                "games": len(sub),
                "accuracy": round(sum(g["correct"] for g in sub) / len(sub), 4),
                "mean_confidence": round(sum(max(g["home_win_probability"], 1 - g["home_win_probability"]) for g in sub) / len(sub), 4),
            })

    return {
        **summary,
        "accuracy": round(sum(g["correct"] for g in done) / n, 4),
        "brier": round(brier / n, 4),
        "log_loss": round(log_loss / n, 4),
        "home_baseline_accuracy": round(home_wins / n, 4),
        "elo_accuracy": _elo_accuracy(done),
        "mae_margin": round(sum(abs(g["predicted_margin"] - g["actual_margin"]) for g in done) / n, 2),
        "mae_total": round(sum(abs(g["predicted_total"] - g["actual_total"]) for g in done) / n, 2),
        "bands": bands,
    }


def _evaluation_view(rep: Dict[str, Any]) -> Dict[str, Any]:
    """Model-vs-baseline comparison for the page: the current release's live calls, then each release."""
    by_version = []
    for key, summary in rep["by_version"].items():
        version, origin = key.split("/", 1)
        by_version.append({"version": version, "origin": origin,
                           **{k: v for k, v in summary.items() if k not in ("bands", "margin_tracking")}})
    current = {k: v for k, v in rep["current_live"].items() if k != "bands"}
    win = {k: v for k, v in (rep.get("win_current_live") or {}).items() if k not in ("bands", "margin_tracking")}
    return {"production_release": rep["production_release"], "current_live": current,
            "win_current_live": win, "win_releases": rep.get("win_releases", []), "by_version": by_version}


_REPORT_LOCK = threading.Lock()
_REPORT_CACHE: Dict[str, Any] = {}


def _mtime(path: Path) -> int:
    return path.stat().st_mtime_ns if path.exists() else 0


def paper_trading_report(season: str) -> Dict[str, Any]:
    """Cached by the mtimes of everything the report reads, so a new snapshot or result invalidates it."""
    season = normalize_season(season)
    key = (season, _mtime(ledger_path(season)), _mtime(Path(get_data_paths(season).team_games_raw)),
           _mtime(ROOT / "config" / "production_artifacts.yaml"))
    hit = _REPORT_CACHE.get(season)
    if hit and hit[0] == key:
        return hit[1]
    # One build at a time: a request arriving while the startup warmup builds the same report
    # waits for it instead of repeating the work.
    with _REPORT_LOCK:
        hit = _REPORT_CACHE.get(season)
        if hit and hit[0] == key:
            return hit[1]
        report = _build_paper_trading_report(season)
        _REPORT_CACHE[season] = (key, report)
        return report


def _build_paper_trading_report(season: str) -> Dict[str, Any]:
    # Imported here because src.evaluation.paper_ledger imports this module.
    from src.evaluation.paper_ledger import _team_games, build_report, elo_baseline

    season = normalize_season(season)
    graded = grade(read_ledger(season), load_results(season))
    # The plain "higher Elo wins" call for every finished game, beside the model's own (pregame ratings only).
    elo = elo_baseline(season, _team_games(season))
    for g in graded:
        p = elo.get(g["game_id"]) if g["status"] == "final" else None
        g["elo_winner"] = None if p is None else (g["home_team"] if p >= 0.5 else g["away_team"])
    graded.sort(key=lambda g: (g["game_date"], g["start_utc"], g["game_id"]), reverse=True)
    evaluation = _evaluation_view(build_report(season, graded))
    # Keep evaluation["current_live"] strictly scoped to the active release's live calls,
    # while returning all graded ledger games (with version/backfill labels) for the UI.
    shown = [{k: v for k, v in g.items() if k not in DETAIL_FIELDS} for g in graded]
    return {"season": season, "summary": summarize(shown), "evaluation": evaluation, "games": shown}


WALK_FORWARD_JSON = ROOT / "reports" / "evaluation" / "multi_season_walk_forward_backtest.json"


def backtest_calibration() -> Dict[str, Any]:
    """Leakage-free walk-forward calibration of the win probability, per backtest season, in the live band format."""
    if not WALK_FORWARD_JSON.exists():
        return {"seasons": [], "pooled": None}
    data = json.loads(WALK_FORWARD_JSON.read_text(encoding="utf-8")).get("win_confidence_calibration")
    if not data:
        return {"seasons": [], "pooled": None}
    seasons = [{"season": season, **table} for season, table in data["by_season"].items()]
    return {"seasons": seasons, "pooled": data["pooled"]}
