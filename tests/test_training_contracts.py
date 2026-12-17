"""The WIN feature contract, the shipped feature file and the trainer's data scope agree."""
import json
from pathlib import Path
from types import SimpleNamespace

from src.training import win_trainer
from src.training.feature_contract import load_feature_contract

ROOT = Path(__file__).resolve().parents[1]


def test_contract_lists_the_production_features_in_order():
    contract = load_feature_contract(ROOT / "config/features/win.yaml")
    shipped = json.loads((ROOT / "models/production/win_features.json").read_text())
    assert contract.list_value("features") == shipped


def test_default_training_files_come_from_the_manifest(tmp_path, monkeypatch):
    """Without explicit files the trainer reads the manifest seasons, never a glob that would
    also pick up the locked season's file."""
    data = tmp_path / "data" / "training"
    data.mkdir(parents=True)
    for token in ("2024_25", "2025_26", "2026_27"):
        (data / f"team_model_ready_{token}.csv").write_text("GAME_DATE,WIN\n2025-01-01,1\n")
    manifest = SimpleNamespace(team_dataset_files=[data / "team_model_ready_2024_25.csv"], validation_season="2025-26")
    monkeypatch.setattr(win_trainer, "load_training_manifest", lambda **_: manifest)
    trainer = win_trainer.WinModelTrainer(output_dir=tmp_path / "out")
    trainer.root = tmp_path
    names = [p.name for p in trainer.resolve_dataset_files()]
    assert names == ["team_model_ready_2024_25.csv", "team_model_ready_2025_26.csv"]


def test_player_trainer_defaults_to_manifest_seasons():
    from src.training.player_trainer import PlayerModelTrainer
    from src.training.training_manifest import load_training_manifest

    manifest = load_training_manifest(validate_player_coverage=False)
    ids = PlayerModelTrainer().training_season_ids
    assert ids, "default player training must be limited to manifest seasons"
    assert all(str(i)[1:] != "2026" for i in ids), "locked season 2026-27 must never be a training season"
    assert int("2" + manifest.validation_season[:4]) in ids


def test_player_trainer_rotation_availability_contract():
    import pytest
    from src.training.player_trainer import PlayerModelTrainer

    trainer = PlayerModelTrainer(rotation_availability="carry_forward")
    assert trainer.rotation_availability == "carry_forward"

    with pytest.raises(ValueError, match="rotation_availability"):
        PlayerModelTrainer(rotation_availability="invalid_mode")


def test_score_trainer_defaults_to_manifest_seasons(tmp_path, monkeypatch):
    from src.training import score_trainer

    data = tmp_path / "data" / "training"
    data.mkdir(parents=True)
    for token in ("2024_25", "2025_26", "2026_27"):
        (data / f"team_model_ready_{token}.csv").write_text("GAME_DATE,PACE\n2025-01-01,100\n")
    manifest = SimpleNamespace(team_dataset_files=[data / "team_model_ready_2024_25.csv"], validation_season="2025-26")
    monkeypatch.setattr(score_trainer, "load_training_manifest", lambda **_: manifest)
    trainer = score_trainer.ScoreModelTrainer(output_dir=tmp_path / "out")
    trainer.root = tmp_path
    names = [p.name for p in trainer.resolve_dataset_files()]
    assert names == ["team_model_ready_2024_25.csv", "team_model_ready_2025_26.csv"]


def test_score_trainer_rotation_availability_contract():
    import pytest
    from src.training.score_trainer import ScoreModelTrainer

    default_trainer = ScoreModelTrainer()
    assert default_trainer.rotation_availability == "carry_forward"

    override_trainer = ScoreModelTrainer(rotation_availability="actual")
    assert override_trainer.rotation_availability == "actual"

    with pytest.raises(ValueError, match="rotation_availability"):
        ScoreModelTrainer(rotation_availability="invalid_mode")


def test_win_ledger_releases_follow_same_model_since(monkeypatch):
    import src.core.artifact_paths as ap

    monkeypatch.setattr(ap, "load_production_manifest",
                        lambda: {"release": "v17", "win_model": {"same_model_since": "v15"}})
    assert ap.win_model_releases({"v14", "v15", "v16", "v17", "?"}) == {"v15", "v16", "v17"}
    monkeypatch.setattr(ap, "load_production_manifest", lambda: {"release": "v18", "win_model": {}})
    assert ap.win_model_releases({"v17", "v18"}) == {"v18"}


def test_same_win_model_compares_fitted_parameters(tmp_path):
    import joblib
    import numpy as np
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import StandardScaler
    from scripts.retrain_pipeline import _same_win_model

    X, y = np.random.RandomState(0).normal(size=(50, 3)), np.arange(50) % 2
    fit = lambda X_: Pipeline([("s", StandardScaler()), ("c", LogisticRegression())]).fit(X_, y)
    joblib.dump(fit(X), tmp_path / "a.pkl"); joblib.dump(fit(X), tmp_path / "b.pkl"); joblib.dump(fit(X * 2), tmp_path / "c.pkl")
    assert _same_win_model(tmp_path / "a.pkl", tmp_path / "b.pkl")
    assert not _same_win_model(tmp_path / "a.pkl", tmp_path / "c.pkl")
