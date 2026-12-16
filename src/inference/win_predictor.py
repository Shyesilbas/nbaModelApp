"""WIN probability from a prepared feature row, and the confidence bucket names.

The API serves through src/api/services/win_prediction.py; this class is the same model and
blend for scripts and tests. Both use ``confidence_bucket`` below.
"""

import json
from pathlib import Path
from typing import Dict, Any, Optional
import pandas as pd
import joblib

from src.core.artifact_paths import resolve_artifact_path
from src.inference.win_blend import blend_win_probability

CONFIDENCE_BUCKETS = [
    (0.5, 0.55, "Toss-up"),
    (0.55, 0.60, "Slight edge"),
    (0.60, 0.70, "Moderate confidence"),
    (0.70, 1.01, "Strong confidence"),
]


def confidence_bucket(prob: float) -> str:
    """Name of the bucket for the predicted winner's probability (>= 0.5)."""
    for lo, hi, name in CONFIDENCE_BUCKETS:
        if lo <= prob < hi:
            return name
    return "Unknown"


class WinPredictor:
    def __init__(
        self,
        model_path: Optional[Path] = None,
        features_path: Optional[Path] = None,
    ):
        self.model_path = model_path or resolve_artifact_path(
            "win_model", "model_path", "models/production/win_model.pkl"
        )
        self.features_path = features_path or resolve_artifact_path(
            "win_model", "feature_columns_path", "models/production/win_features.json"
        )
        self.model = None
        self.feature_cols = []
        self._load()

    def _load(self) -> None:
        if not Path(self.model_path).exists():
            raise FileNotFoundError(f"Win model not found at {self.model_path}")
        if not Path(self.features_path).exists():
            raise FileNotFoundError(f"Win feature columns file not found at {self.features_path}")

        self.model = joblib.load(self.model_path)
        with open(self.features_path, "r", encoding="utf-8") as f:
            self.feature_cols = json.load(f)

    get_confidence_bucket = staticmethod(confidence_bucket)

    def predict_from_dict(self, input_dict: Dict[str, Any]) -> Dict[str, Any]:
        # A missing feature is NaN so the pipeline's imputer fills it, as in the API.
        row = {c: input_dict.get(c, float("nan")) for c in self.feature_cols}
        X = pd.DataFrame([row], columns=self.feature_cols)

        probs = self.model.predict_proba(X)[0]
        p_win = blend_win_probability(float(probs[1]), input_dict)
        p_lose = 1.0 - p_win

        predicted_winner = "home" if p_win >= 0.5 else "away"
        confidence_bucket = self.get_confidence_bucket(max(p_win, p_lose))

        return {
            "predicted_winner": predicted_winner,
            "home_win_probability": p_win,
            "away_win_probability": p_lose,
            "confidence_bucket": confidence_bucket,
        }
