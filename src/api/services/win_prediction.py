from ..model_loader import ModelLoader, ScoreModelLoader, PlayerModelLoader
from ..schemas import (
    WinProbRequest, WinProbResponse
)
from src.features.build_matchup_features import build_features
from src.core.artifact_paths import production_release
from src.core.data_paths import PLAYER_METADATA_CSV
from src.inference.win_blend import blend_win_probability
from src.inference.win_predictor import confidence_bucket
from typing import Any, Dict, Optional
import logging
import pandas as pd
from pathlib import Path

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parents[3]

loader = ModelLoader()
score_loader = ScoreModelLoader()
player_loader = PlayerModelLoader()

CANONICAL_POSITIONS = {}

def init_model():
    loader.load()
    score_loader.load()
    try:
        player_loader.load()
    except Exception as e:
        logger.warning("Player models could not be loaded: %s", e)
        
    try:
        canonical_path = PLAYER_METADATA_CSV
        if canonical_path.exists():
            df_can = pd.read_csv(canonical_path)
            for _, r in df_can.iterrows():
                CANONICAL_POSITIONS[int(r["PLAYER_ID"])] = str(r["POSITION_GROUP"]).upper()
            logger.info("Loaded %d canonical player positions.", len(CANONICAL_POSITIONS))
    except Exception as e:
        logger.warning("Canonical positions could not be loaded: %s", e)


def predict(request: WinProbRequest, features: Optional[Dict[str, Any]] = None) -> WinProbResponse:
    if loader.model is None or loader.feature_cols is None:
        init_model()
    # Normalize and validate prediction_date (pydantic date ensures valid YYYY-MM-DD)
    pred_date_str = request.prediction_date.isoformat() if hasattr(request.prediction_date, 'isoformat') else str(request.prediction_date)

    # Build features using shared pipeline
    if features is None:
        try:
            feats = build_features(
                request.home_team.upper(),
                request.away_team.upper(),
                pred_date_str,
                season=getattr(request, "season", None),
                player_status_overrides=getattr(request, "player_status_overrides", None),
            )
        except Exception as e:
            if "No historical games" in str(e) or "Leakage" in str(e) or "No team-level games" in str(e):
                raise ValueError(str(e))
            raise e
    else:
        feats = features

    # Order features accordingly
    feature_cols = loader.feature_cols
    row = [feats.get(c, float("nan")) for c in feature_cols]
    X = pd.DataFrame([row], columns=feature_cols)

    probs = loader.predict_proba(X)[0]
    p_home = float(probs[1])
    p_away = float(probs[0])

    p_home = blend_win_probability(p_home, feats)
    p_away = 1.0 - p_home

    # The prediction (and its paper-ledger row) carries the release, not the WIN file's own version:
    # a release that only retrains SCORE (v18) would otherwise keep logging under the old WIN tag.
    model_version = production_release() or loader.get_version()

    return WinProbResponse(
        home_team=request.home_team.upper(),
        away_team=request.away_team.upper(),
        predicted_winner=request.home_team.upper() if p_home >= 0.5 else request.away_team.upper(),
        home_win_probability=round(p_home, 4),
        away_win_probability=round(p_away, 4),
        confidence_bucket=confidence_bucket(max(p_home, p_away)),
        model_version=model_version,
        prediction_date=pred_date_str
    )

