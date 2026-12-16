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
