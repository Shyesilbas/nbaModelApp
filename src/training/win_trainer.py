import os
import json
import joblib
import warnings
import pandas as pd
import numpy as np
from datetime import datetime
from pathlib import Path
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline
from sklearn.linear_model import LogisticRegression
from sklearn.calibration import CalibratedClassifierCV
from sklearn.metrics import (accuracy_score, precision_score, recall_score, f1_score,
                             roc_auc_score, brier_score_loss, log_loss)
from src.training.feature_contract import load_feature_contract
from src.core.data_paths import team_training_csv
from src.training.training_manifest import load_training_manifest, manifest_release
from src.training.validation_utils import chronological_train_test_split, season_holdout_train_test_split, expanding_window_date_splits
from src.training.provenance import build_training_provenance

from src.features.win_strength_features import add_win_strength_features
from src.training.feature_guards import check_feature_matrix, permutation_contribution

warnings.filterwarnings("ignore")

class WinModelTrainer:
    def __init__(
        self,
        data_path=None,
        output_dir=None,
        release=None,
        data_files=None,
        manifest_metadata=None,
        holdout_config=None,
        feature_contract_path=None,
    ):
        root = Path(__file__).resolve().parents[2]
        self.release = release or manifest_release(root=root)
        self.root = root
        self.data_pattern = data_path
        self.data_files = [Path(p) for p in data_files] if data_files else None
        self.output_dir = Path(output_dir or root / "models/experimental")
        self.manifest_metadata = manifest_metadata or {}
        self.holdout_config = holdout_config or {}
        self.feature_contract = load_feature_contract(feature_contract_path or root / "config/features/win.yaml", root=root)
        self.target_col = self.feature_contract.raw.get("target", "WIN")
        self.feature_list = self.feature_contract.list_value("features")
        if not self.feature_list:
            raise ValueError(f"{self.feature_contract.path} lists no `features`.")
        self.defaultable_required_features = self.feature_contract.dict_value("defaultable_features")

    def separate_metadata(self, df):
        meta_candidates = [
            "GAME_ID", "GAME_DATE", "MATCHUP", "TEAM_NAME", "TEAM_ABBREVIATION",
            "OPPONENT_ABBREVIATION", "TEAM_ID"
        ]
        meta = [c for c in df.columns if c in meta_candidates]
        object_cols = df.select_dtypes(include=[object]).columns.tolist()
        for c in object_cols:
            if c not in meta:
                meta.append(c)
        meta = list(dict.fromkeys(meta))
        features = [c for c in df.columns if c not in meta]
        return df[features].copy(), df[meta].copy()

    def leakage_check(self, df, thresh=0.95):
        suspects = []
        numeric = df.select_dtypes(include=[np.number]).copy()
        if self.target_col not in numeric.columns:
            raise ValueError(f"Target column {self.target_col} not found in numeric columns")
        corrs = numeric.corr()[self.target_col].abs().sort_values(ascending=False)
        for col, val in corrs.items():
            if col == self.target_col:
                continue
            if val >= thresh:
                suspects.append((col, float(val)))
        for col in numeric.columns:
            if col == self.target_col:
                continue
            if numeric[col].equals(numeric[self.target_col]):
                suspects.append((col, 1.0))
        return suspects

    def eval_metrics(self, y_true, y_proba, threshold=0.5):
        y_pred = (y_proba >= threshold).astype(int)
        acc = accuracy_score(y_true, y_pred)
        prec = precision_score(y_true, y_pred, zero_division=0)
        rec = recall_score(y_true, y_pred, zero_division=0)
        f1 = f1_score(y_true, y_pred, zero_division=0)
        roc = roc_auc_score(y_true, y_proba)
        brier = brier_score_loss(y_true, y_proba)
        return dict(accuracy=acc, precision=prec, recall=rec, f1=f1, roc_auc=roc, brier_score=brier)

    def resolve_dataset_files(self):
        import glob
        if self.data_files is not None:
            files = self.data_files
        elif self.data_pattern is None:
            # Default: the manifest seasons plus its validation season, as scripts/retrain_pipeline.py
            # trains the release model. A glob over data/training/ would also pick up the locked
            # season's file once it has rows.
            manifest = load_training_manifest(root=self.root, validate_player_coverage=False)
            files = list(manifest.team_dataset_files)
            validation_file = team_training_csv(manifest.validation_season, root=self.root)
            if validation_file.exists() and validation_file not in files:
                files.append(validation_file)
        elif isinstance(self.data_pattern, Path):
            files = [self.data_pattern]
        elif os.path.exists(self.data_pattern) and os.path.isfile(self.data_pattern):
            files = [Path(self.data_pattern)]
        else:
            files = [Path(p) for p in glob.glob(str(self.data_pattern))]
            
        if not files:
            raise FileNotFoundError(f"No WIN training datasets found for {self.data_pattern}")
        return files

    def load_training_dataset(self, files):
        df_list = []
        row_counts_by_file = {}
        for f in files:
            if os.path.exists(f):
                f_df = pd.read_csv(f)
                if f_df.empty or self.target_col not in f_df.columns:
                    continue
                row_counts_by_file[str(f)] = int(len(f_df))
                df_list.append(f_df)
        if not df_list:
            raise FileNotFoundError(f"No WIN training datasets could be read from {files}")
        return pd.concat(df_list, ignore_index=True), row_counts_by_file

    def validate_dataset_contract(self, df):
        required = [self.target_col, "GAME_ID", "GAME_DATE", "TEAM_ABBREVIATION", "OPPONENT_ABBREVIATION", "IS_HOME", "IS_PLAYOFF", "WINRATE_LAST_10", "OPP_WINRATE_LAST_10", "DAYS_REST", "OPP_DAYS_REST"]
        missing = [c for c in required if c not in df.columns]
        if missing:
            raise ValueError(f"Win dataset missing required contract columns: {missing}")
        if df.empty:
            raise ValueError("Win dataset is empty after load.")

    def apply_score_prediction_enrichment(self, df):
        """Drop SCORE_PRED_MARGIN: the WIN model does not read the SCORE model (rejected input,
        see config/features/win.yaml), so a precomputed column must never reach the matrix."""
        return df.drop(columns=["SCORE_PRED_MARGIN"], errors="ignore")

    def prepare_features(self, df):
        """Turn a team-game frame into the model matrix (the contract's `features`, in order).

        Shared by training and the backtest harness so both see identical features.
        """
        df["GAME_DATE"] = pd.to_datetime(df["GAME_DATE"], errors="coerce")
        df = df.dropna(subset=["GAME_DATE"]).sort_values(["GAME_DATE", "GAME_ID"], kind="stable").reset_index(drop=True)
        if self.target_col not in df.columns:
            raise ValueError(f"Target {self.target_col} not found in dataset columns")

        built = add_win_strength_features(df)
        _, df_meta = self.separate_metadata(built)
        missing = [c for c in self.feature_list if c not in built.columns]
        non_defaultable_missing = [c for c in missing if c not in self.defaultable_required_features]
        if non_defaultable_missing:
            raise ValueError(f"Missing required WIN feature columns: {non_defaultable_missing}")
        for col in missing:
            built[col] = self.defaultable_required_features[col]

        y = built[self.target_col].astype(int)
        X = built[self.feature_list].copy()
        suspects = self.leakage_check(X.assign(**{self.target_col: y}), thresh=0.95)
        if suspects:
            raise ValueError(f"WIN features track the target too closely (possible leakage): {suspects}")
        return X, y, df_meta, {"imputed_missing_required_features": missing}

    def train_and_export(self):
        files = self.resolve_dataset_files()
        df, row_counts_by_file = self.load_training_dataset(files)
        self.validate_dataset_contract(df)
        df["GAME_DATE"] = pd.to_datetime(df["GAME_DATE"], errors="coerce")
        df = df.dropna(subset=["GAME_DATE"]).sort_values(["GAME_DATE", "GAME_ID"], kind="stable").reset_index(drop=True)
        # Historical predictions from a player model trained on overlapping
        # outcomes are target leakage, so team-level player projections are not built
        # (excluded in config/features/win.yaml) until date-safe player OOF predictions exist.
        projection_enrichment = {
            "applied": False,
            "reason": "disabled_until_date_safe_player_oof_predictions_exist",
        }
        df = self.apply_score_prediction_enrichment(df)
        X, y, df_meta, feature_info = self.prepare_features(df)
        imputed_missing_required_features = feature_info["imputed_missing_required_features"]

        if self.holdout_config.get("strategy") in {"season_holdout", "external_season_holdout"}:
            X_train_full, X_test, y_train_full, y_test, split_meta = season_holdout_train_test_split(
                X,
                y,
                df_meta,
                calibration_season=self.holdout_config["calibration_season"],
                date_col=self.holdout_config.get("date_col", "GAME_DATE"),
            )
        else:
            X_train_full, X_test, y_train_full, y_test, split_meta = chronological_train_test_split(
                X,
                y,
                df_meta,
                date_col=self.holdout_config.get("date_col", "GAME_DATE"),
                test_size=float(self.holdout_config.get("test_size", 0.2)),
                stratify_random=True,
            )
        
        import lightgbm as lgb
        from sklearn.base import clone

        lr_pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="mean")),
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(max_iter=1000, random_state=42))
        ])

        # Sparse L1 logistic: in the audit two features carried almost all signal,
        # so a model that can zero out the rest is a natural candidate.
        l1_pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="mean")),
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(penalty="l1", C=0.05, solver="liblinear", max_iter=1000, random_state=42))
        ])

        lgb_pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="mean")),
            ("clf", lgb.LGBMClassifier(
                n_estimators=150,
                learning_rate=0.03,
                max_depth=4,
                num_leaves=15,
                subsample=0.8,
                colsample_bytree=0.8,
                random_state=42,
                verbose=-1
            ))
        ])

        # Select model family/calibration only on an inner, past-only block.
        train_meta = df_meta.loc[X_train_full.index]
        train_dates = pd.to_datetime(train_meta[self.holdout_config.get("date_col", "GAME_DATE")])
        unique_train_dates = pd.DatetimeIndex(train_dates.drop_duplicates().sort_values())
        if len(unique_train_dates) < 10:
            raise ValueError("WIN model selection needs at least ten distinct training dates.")
        inner_cutoff = unique_train_dates[int(len(unique_train_dates) * 0.8)]
        inner_train_mask = train_dates < inner_cutoff
        inner_val_mask = train_dates >= inner_cutoff
        X_inner_train, y_inner_train = X_train_full.loc[inner_train_mask], y_train_full.loc[inner_train_mask]
        X_inner_val, y_inner_val = X_train_full.loc[inner_val_mask], y_train_full.loc[inner_val_mask]
        inner_meta = train_meta.loc[inner_train_mask]
        calibration_splits = expanding_window_date_splits(
            inner_meta,
            date_col=self.holdout_config.get("date_col", "GAME_DATE"),
            n_splits=3,
        )

        candidates = []
        selection_metrics = {}
        for family_name, base_pipe in [("logistic_regression", lr_pipeline), ("logistic_l1", l1_pipeline), ("lightgbm", lgb_pipeline)]:
            uncalibrated = clone(base_pipe).fit(X_inner_train, y_inner_train)
            p_uncal = uncalibrated.predict_proba(X_inner_val)[:, 1]
            m_uncal = self.eval_metrics(y_inner_val, p_uncal)
            candidates.append((f"{family_name}_uncalibrated", family_name, "uncalibrated", base_pipe, m_uncal))
            selection_metrics[f"{family_name}_uncalibrated"] = m_uncal

            for method in ["sigmoid", "isotonic"]:
                try:
                    calibrated = CalibratedClassifierCV(
                        estimator=clone(base_pipe), method=method, cv=calibration_splits
                    ).fit(X_inner_train, y_inner_train)
                    probabilities = calibrated.predict_proba(X_inner_val)[:, 1]
                    metrics = self.eval_metrics(y_inner_val, probabilities)
                    key = f"{family_name}_{method}"
                    candidates.append((key, family_name, method, base_pipe, metrics))
                    selection_metrics[key] = metrics
                except Exception:
                    continue

        if not candidates:
            raise ValueError("No WIN candidate could be evaluated on the inner time holdout.")
        # One inner block is too small to separate the families: in the 2023-24
        # walk-forward fit LightGBM won it by 0.001 Brier and then lost 0.017 AUC on
        # the test season. The family is therefore chosen on the mean Brier of
        # expanding-window folds over the whole training span, and only the
        # calibration is chosen on the inner block.
        family_folds = expanding_window_date_splits(
            train_meta,
            date_col=self.holdout_config.get("date_col", "GAME_DATE"),
            n_splits=4,
        )
        family_brier = {}
        for family_name, base_pipe in [("logistic_regression", lr_pipeline), ("logistic_l1", l1_pipeline), ("lightgbm", lgb_pipeline)]:
            fold_scores = []
            for fold_train, fold_val in family_folds:
                fitted = clone(base_pipe).fit(X_train_full.iloc[fold_train], y_train_full.iloc[fold_train])
                fold_scores.append(brier_score_loss(y_train_full.iloc[fold_val], fitted.predict_proba(X_train_full.iloc[fold_val])[:, 1]))
            family_brier[family_name] = float(np.mean(fold_scores))
        chosen_family = min(family_brier, key=family_brier.get)
        best_cand_name, best_family, best_calib, best_base_pipe, best_metrics = min(
            (c for c in candidates if c[1] == chosen_family),
            key=lambda item: (item[4]["brier_score"], -item[4]["roc_auc"]),
        )

        os.makedirs(self.output_dir, exist_ok=True)
        refit_all = self.holdout_config.get("final_refit_scope") != "train_only"
        final_X = X if refit_all else X_train_full
        final_y = y if refit_all else y_train_full

        def fit_selected(X_fit, y_fit):
            base = clone(best_base_pipe)
            if best_calib == "uncalibrated":
                return base.fit(X_fit, y_fit)
            splits = expanding_window_date_splits(
                df_meta.loc[X_fit.index],
                date_col=self.holdout_config.get("date_col", "GAME_DATE"),
                n_splits=3,
            )
            return CalibratedClassifierCV(estimator=base, method=best_calib, cv=splits).fit(X_fit, y_fit)

        # Holdout metrics always come from a model that never saw the holdout rows;
        # the shipped model may then be refit on every eligible row.
        eval_model = fit_selected(X_train_full, y_train_full)
        holdout_probabilities = eval_model.predict_proba(X_test)[:, 1]
        holdout_metrics = self.eval_metrics(y_test, holdout_probabilities)
        final_model = fit_selected(final_X, final_y) if refit_all else eval_model

        feature_guard = check_feature_matrix(X_train_full, "WIN")
        feature_guard["holdout_permutation_log_loss"] = permutation_contribution(
            lambda frame: eval_model.predict_proba(frame)[:, 1],
            X_test,
            y_test,
            lambda yt, p: float(log_loss(yt, np.clip(p, 1e-6, 1 - 1e-6))),
        )

        model_path = self.output_dir / f"win_model.pkl"
        joblib.dump(final_model, model_path)
        
        feature_cols = X.columns.tolist()
        feat_path = self.output_dir / f"win_features.json"
        with open(feat_path, "w") as f:
            json.dump(feature_cols, f, indent=2)
            
        win_artifacts = [model_path, feat_path]
        metadata = {
            "model_name": best_family,
            "version": self.release,
            "training_date": datetime.utcnow().isoformat() + "Z",
            "number_of_rows": int(df.shape[0]),
            "number_of_features": int(X.shape[1]),
            "training_manifest": self.manifest_metadata,
            "feature_contract": self.feature_contract.snapshot,
            "provenance": build_training_provenance(
                root=Path(__file__).resolve().parents[2],
                input_files=files,
                feature_contract_path=self.feature_contract.path,
                manifest_path=self.manifest_metadata.get("path"),
                trainer_path=Path(__file__),
                artifact_paths=win_artifacts,
            ),
            "input_files": [str(p) for p in files],
            "row_counts_by_file": row_counts_by_file,
            "player_projection_enrichment": projection_enrichment,
            "imputed_missing_required_features": imputed_missing_required_features,
            "final_refit": {
                "enabled": True,
                "rows": int(len(final_X)),
                "scope": self.holdout_config.get("final_refit_scope", "all_eligible_rows"),
                "note": "Holdout metrics are computed before the final model is fit according to the configured refit scope."
            },
            "evaluation": "inner_temporal_model_selection_then_locked_season_holdout",
            "split": split_meta.__dict__,
            "model_selection_metrics_inner_holdout": selection_metrics,
            "model_family_selection_fold_brier": family_brier,
            "holdout_metrics": holdout_metrics,
            "selected_model": best_cand_name,
            "selected_family": best_family,
            "selected_calibration": best_calib,
            "selected_metrics": holdout_metrics,
            "feature_guard": feature_guard,
            "target_column": self.target_col
        }
        
        meta_path = self.output_dir / "win_metadata.json"
        with open(meta_path, "w") as f:
            json.dump(metadata, f, indent=2)
            
        return metadata
