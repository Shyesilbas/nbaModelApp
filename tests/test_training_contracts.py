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
