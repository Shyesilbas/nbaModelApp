"""
Prediction pipeline for a single matchup.
Usage:
  python scripts/predict_matchup.py --home LAL --away BOS --prediction-date 2026-03-15

Outputs JSON with:
{
  "home_team": "LAL",
  "away_team": "BOS",
  "predicted_winner": "LAL",
  "home_win_probability": 0.63,
  "away_win_probability": 0.37,
  "confidence_bucket": "Moderate confidence"
}

It runs the API's WIN path (src/api/services/win_prediction.py), so the CLI and the site give the same number.
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from src.api.schemas import WinProbRequest  # noqa: E402
from src.api.services import win_prediction  # noqa: E402


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--home", required=True)
    parser.add_argument("--away", required=True)
    parser.add_argument("--prediction-date", required=True)
    args = parser.parse_args()

    # Same path as the API (/predict/win): shared feature builder, model loader and Elo blend.
    request = WinProbRequest(home_team=args.home, away_team=args.away, prediction_date=args.prediction_date)
    try:
        result = win_prediction.predict(request)
    except Exception as e:
        print(json.dumps({"error": str(e)}))
        sys.exit(2)
    out = result.model_dump(mode="json") if hasattr(result, "model_dump") else json.loads(result.json())
    print(json.dumps(out, indent=2))


if __name__ == '__main__':
    main()
