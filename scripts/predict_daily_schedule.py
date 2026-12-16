#!/usr/bin/env python3
import sys
import argparse
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.api.schemas import ScorePredictionRequest, WinProbRequest  # noqa: E402
from src.api.services import score_prediction, win_prediction  # noqa: E402
from src.core.artifact_paths import production_release  # noqa: E402
from src.core.data_paths import get_data_paths  # noqa: E402
from src.core.season_utils import normalize_season, get_default_season  # noqa: E402
from src.features.build_matchup_features import build_features  # noqa: E402


def predict_single_game(home, away, date):
    """One game through the API's services: WIN probability from the WIN model (with its Elo
    blend), scores from the SCORE pipeline, both on the same pre-game feature row."""
    features = build_features(home, away, date)
    win = win_prediction.predict(WinProbRequest(home_team=home, away_team=away, prediction_date=date), features=features)
    score = score_prediction.predict_score(
        ScorePredictionRequest(home_team=home, away_team=away, prediction_date=date), features=features, win_response=win,
    )
    return {
        "home": home,
        "away": away,
        "win_prob": win.home_win_probability,
        "pred_home": score.predicted_home_score,
        "pred_away": score.predicted_away_score,
    }


def main():
    parser = argparse.ArgumentParser(description="NBA Daily Schedule Predictor CLI")
    parser.add_argument("--date", help="Target date to predict games (YYYY-MM-DD). If omitted, latest date in schedule is used.")
    parser.add_argument("--season", help="Target season (e.g. 2025-26)")
    args = parser.parse_args()
    release = production_release() or "unknown"

    season = normalize_season(args.season) if args.season else get_default_season()
    dp = get_data_paths(season)
    
    # Load schedule
    schedule_path = Path(dp.schedule_combined)
    if not schedule_path.exists():
        print(f"Error: Schedule file does not exist at {schedule_path}. Build it first.")
        sys.exit(1)
        
    df_sched = pd.read_csv(schedule_path)
    df_sched["GAME_DATE"] = pd.to_datetime(df_sched["GAME_DATE"])
    
    target_date = args.date
    if not target_date:
        # Defaults to latest date
        latest_timestamp = df_sched["GAME_DATE"].max()
        target_date = latest_timestamp.strftime("%Y-%m-%d")
        
    # Filter games on target date
    target_dt = pd.to_datetime(target_date)
    df_games = df_sched[df_sched["GAME_DATE"] == target_dt].copy()
    
    if df_games.empty:
        print(f"No games scheduled on {target_date} for season {season}.")
        sys.exit(0)
        
    print(f"Predicting {len(df_games)} games on {target_date} using models {release}...")
    
    predictions = []
    for _, game in df_games.iterrows():
        home = game["HOME_TEAM_ABBREVIATION"]
        away = game["AWAY_TEAM_ABBREVIATION"]
        
        try:
            res = predict_single_game(home, away, target_date)
            predictions.append(res)
        except Exception as e:
            print(f"Error predicting game {away} @ {home}: {e}")
            
    if not predictions:
        print("Failed to run predictions for any game.")
        sys.exit(1)
        
    # Build clean output report
    report = [
        f"# NBA Schedule Predictions - {target_date}",
        f"Generated using models `{release}` on Season `{season}`",
        "",
        "| Away | Home | Winner Prob (Home) | Winner Prob (Away) | Projected Score | Predicted Winner |",
        "| --- | --- | --- | --- | --- | --- |"
    ]
    
    print("\n" + "="*80)
    print(f"NBA PREDICTIONS FOR {target_date} ({release})")
    print("="*80)
    print(f"{'AWAY':<6} | {'HOME':<6} | {'HOME WIN%':<10} | {'AWAY WIN%':<10} | {'PROJECTED SCORE':<18} | {'PRED WINNER':<12}")
    print("-"*80)
    
    for p in predictions:
        prob_home = p["win_prob"]
        prob_away = 1 - prob_home
        
        pred_winner = p["home"] if prob_home >= 0.5 else p["away"]
        score_str = f"{p['away']} {p['pred_away']:.1f} - {p['pred_home']:.1f} {p['home']}"
        
        print(f"{p['away']:<6} | {p['home']:<6} | {prob_home*100:>8.1f}% | {prob_away*100:>8.1f}% | {score_str:<18} | {pred_winner:<12}")
        
        report.append(
            f"| {p['away']} | {p['home']} | {prob_home*100:.1f}% | {prob_away*100:.1f}% | {score_str} | **{pred_winner}** |"
        )
        
    print("="*80 + "\n")
    
    # Save md report
    out_dir = ROOT / "reports" / "predictions"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"schedule_{target_date}_model_{release}.md"
    out_path.write_text("\n".join(report), encoding="utf-8")
    print(f"Predictions report written to: {out_path}")

if __name__ == "__main__":
    main()
