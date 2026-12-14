#!/usr/bin/env python3
"""Freeze pre-game WIN, SCORE and PLAYER predictions into the paper trading ledger.

Run after `main.py --update-data` and before tip-off. Games already in the ledger
are never rewritten and games that have started are skipped, so each record is a
true pre-game call. Uses the production models; trains nothing.

Best timing: run `--pre-tip 30 --final-attempt 6` 25 to 30 and again 10 to 15 minutes before each tip-off (the
Cloudflare Worker dispatches snapshot.yml so), which freezes a game 25 to 30 minutes before tip-off. The injury report is republished at :00, :15, :30 and :45, so every run
sees a report at most 15 minutes old. Each game is frozen by the first run inside its window, with the newest official injury report. Failed downloads are retried inside the run; if the report is
still missing, the game waits for the next run only while more than --final-attempt minutes remain.
"""
import argparse
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.api.schemas import ScorePredictionRequest, WinProbRequest
from src.api.services import paper_trading as pt
from src.api.services import win_prediction
from src.api.services.score_prediction import predict_score
from src.core.data_paths import get_data_paths
from src.core.season_utils import get_default_season, normalize_season
from src.features.build_matchup_features import build_features
from src.api.services.auto_status import build_overrides
from src.ingestion import nba_injury_report as inj


FINAL_ATTEMPT_MINUTES = 6  # inside this many minutes to tip-off a game is frozen even without a report
FETCH_TRIES = 3
FETCH_PAUSE_SECONDS = 20


def fetch_injuries(season: str):
    """Latest official injury report published today (Eastern), or None when unavailable.

    A failed download is retried a few times within the run, since a sparse schedule leaves
    little room for retrying on the next one.
    """
    day = datetime.now(inj.ET).strftime("%Y-%m-%d")
    for attempt in range(1, FETCH_TRIES + 1):
        try:
            report = inj.fetch_report(season, day)
            if report is None:
                print("no injury report published yet today: statuses fall back to the carry-forward default")
            return report
        except Exception as exc:
            print(f"injury report unavailable (try {attempt} of {FETCH_TRIES}): {exc}")
            if attempt < FETCH_TRIES:
                time.sleep(FETCH_PAUSE_SECONDS)
    return None


def game_injuries(report, season: str, game_date: str, away: str, home: str):
    """Overrides for the model and the frozen summary for the ledger, for one game."""
    overrides, summary = build_overrides(report, season, game_date, away, home)
    if summary and summary["unmatched"]:
        print(f"  no player id for: {', '.join(summary['unmatched'])}")
    return overrides, summary


def served_features(feats_home: dict, feats_away: dict) -> dict | None:
    """The WIN and SCORE model inputs of this call (home row, plus the away scoring row)."""
    try:
        meta = win_prediction.score_loader.metadata or {}
        home_cols = list(dict.fromkeys([*(win_prediction.loader.feature_cols or []), *meta.get("pace_features", []),
                                        *meta.get("home_off_rtg_features", []), *meta.get("margin_features", []),
                                        "PRE_GAME_ELO", "OPP_PRE_GAME_ELO", "EARLY_SEASON_ELO_BLEND_WEIGHT"]))
        def pick(feats, cols):
            out = {}
            for c in cols:
                v = pd.to_numeric(feats.get(c), errors="coerce")
                if pd.notna(v):
                    out[c] = round(float(v), 4)
            return out
        return {"home": pick(feats_home, home_cols), "away": pick(feats_away, meta.get("away_off_rtg_features", []))}
    except Exception as exc:  # detail fields must never cost the game its frozen call
        print(f"  features not recorded: {exc}")
        return None


def player_projections(home: str, away: str, day: str, score, overrides) -> list | None:
    """Frozen PLAYER projections for both teams, as /predict/game_full would return them."""
    try:
        from src.api.services.game_full import _predict_game_full_players
        home_list, away_list, _, _ = _predict_game_full_players(
            home, away, day, score.predicted_home_score, score.predicted_away_score,
            player_status_overrides=overrides, is_preseason=False,
        )
        return pt.player_rows(home_list, home) + pt.player_rows(away_list, away)
    except Exception as exc:
        print(f"  player projections not recorded: {exc}")
        return None


def shadow_probabilities(feats_home: dict) -> dict | None:
    """Home-win probability of each shadow candidate on the same features and Elo blend as production."""
    try:
        from src.inference.win_shadow import shadow_home_win_probabilities
        return shadow_home_win_probabilities(feats_home) or None
    except Exception as exc:
        print(f"  shadow models not recorded: {exc}")
        return None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--season", default=None)
    parser.add_argument("--date", default=date.today().isoformat(), help="Game date to snapshot (YYYY-MM-DD)")
    parser.add_argument("--through", default=None, help="Last game date of a range starting at --date")
    parser.add_argument("--backfill", action="store_true",
                        help="Also predict games already played, as of their date (origin=backfill, labeled in the UI)")
    parser.add_argument("--pre-tip", type=int, default=None, metavar="MINUTES",
                        help="Only snapshot games that tip off within MINUTES from now (ignores --date). Run it every "
                             "5 minutes: each game is frozen on the first run in its window that has the newest injury "
                             "report")
    parser.add_argument("--final-attempt", type=int, default=FINAL_ATTEMPT_MINUTES, metavar="MINUTES",
                        help="With --pre-tip, a game with no injury report is left for the next run unless it tips off "
                             "within MINUTES; use a larger value when runs are far apart")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    if args.pre_tip is not None:
        # GAME_DATE is the US local date, so a game tipping off after 00:00 UTC still carries yesterday's date
        args.date = (now - timedelta(days=1)).date().isoformat()
        args.through = (now + timedelta(days=1)).date().isoformat()

    season = normalize_season(args.season or get_default_season())
    schedule = pd.read_csv(get_data_paths(season).raw_schedule, dtype={"GAME_ID": str})
    games = schedule[
        (schedule["GAME_DATE"] >= args.date)
        & (schedule["GAME_DATE"] <= (args.through or args.date))
        & schedule["SEASON_TYPE"].isin(pt.COUNTED_SEASON_TYPES)
    ]
    if not args.backfill:
        games = games[games["GAME_STATUS"] == "Scheduled"]
    if args.pre_tip is not None:
        start = pd.to_datetime(games["GAME_START_UTC"], utc=True)
        games = games[(start > now) & (start <= now + timedelta(minutes=args.pre_tip))]
    logged = {r["game_id"] for r in pt.read_ledger(season)}

    records = []
    pending = [g for g in games.itertuples() if str(g.GAME_ID).zfill(10) not in logged]
    if not pending:
        print(f"{season}: no unlogged games to snapshot")
        return 0
    report = None if args.backfill else fetch_injuries(season)
    for g in games.itertuples():
        gid = str(g.GAME_ID).zfill(10)
        if gid in logged:
            continue
        started = str(g.GAME_START_UTC).replace("Z", "+00:00") <= now.isoformat()
        if started and not args.backfill:
            print(f"skip {gid} {g.AWAY_TEAM_ABBREVIATION}@{g.HOME_TEAM_ABBREVIATION}: already started")
            continue
        home, away = g.HOME_TEAM_ABBREVIATION, g.AWAY_TEAM_ABBREVIATION
        day = g.GAME_DATE
        minutes_to_tip = (pd.Timestamp(g.GAME_START_UTC) - pd.Timestamp(now)).total_seconds() / 60
        if args.pre_tip is not None and report is None and minutes_to_tip > args.final_attempt:
            print(f"retry later {gid} {away}@{home}: no injury report, {minutes_to_tip:.0f} min to tip-off")
            continue
        overrides, injuries = (None, None) if started else game_injuries(report, season, day, away, home)
        feats_home = build_features(home, away, day, player_status_overrides=overrides)
        feats_away = build_features(away, home, day, team_is_home=False, player_status_overrides=overrides)
        win = win_prediction.predict(
            WinProbRequest(home_team=home, away_team=away, prediction_date=day), features=feats_home
        )
        score = predict_score(
            ScorePredictionRequest(home_team=home, away_team=away, prediction_date=day),
            features=feats_home,
            away_features=feats_away,
            win_response=win,
        )
        records.append(pt.build_record(
            gid, g.GAME_DATE, g.GAME_START_UTC, home, away, win.model_version,
            win.home_win_probability, score.predicted_home_score, score.predicted_away_score, now=now,
            origin="backfill" if started else "live",
            injury_report=injuries,
            features=served_features(feats_home, feats_away),
            players=player_projections(home, away, day, score, overrides),
            shadow=shadow_probabilities(feats_home),
        ))
        print(f"{gid} {away}@{home}: {win.predicted_winner} {max(win.home_win_probability, win.away_win_probability):.1%}")

    written = 0 if args.dry_run else pt.append_records(season, records)
    window = args.date if not args.through or args.through == args.date else f"{args.date}..{args.through}"
    print(f"{season} games {window}: {len(records)} new predictions, {written} written to {pt.ledger_path(season)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
