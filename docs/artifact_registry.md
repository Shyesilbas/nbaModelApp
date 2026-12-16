# Artifact Registry — NBA Model App

> **Canonical Source of Truth** for all data, model, and report paths. Never overwrite production paths listed here without explicit user approval.

---

## 1. Production Model Artifacts

| Model Family | Artifact Path | Release / Ver | Features / Spec | Status | Rapor / Doküman |
|---|---|---|---|:---:|---|
| **WIN Probability** | `models/production/win_model.pkl` | **v16** | 11 özellik (Lojistik Regresyon) | **ACTIVE** | [`docs/reports/models/win_probability_model.md`](reports/models/win_probability_model.md) |
| **WIN Feature List** | `models/production/win_features.json` | **v16** | 11 özellik listesi | **ACTIVE** | [`config/features/win.yaml`](../config/features/win.yaml) |
| **WIN Metadata** | `models/production/win_metadata.json` | **v16** | Eğitim tarihi, manifest, CV ve holdout metrikleri | **ACTIVE** | [`models/production/win_metadata.json`](../models/production/win_metadata.json) |
| **SCORE Home Rtg** | `models/production/score_model_home_rtg.pkl` | **v16** | RidgeCV (4 özellik: `OFF_RTG_LAST_10`, `OPP_DEF_RTG_LAST_10`, `ABS_DELTA`, `OPP_ABS_DELTA`) | **ACTIVE** | [`docs/reports/models/score_model.md`](reports/models/score_model.md) |
| **SCORE Away Rtg** | `models/production/score_model_away_rtg.pkl` | **v16** | RidgeCV (aynı 4 özellik, deplasman tarafından) | **ACTIVE** | [`docs/reports/models/score_model.md`](reports/models/score_model.md) |
| **SCORE Pace** | `models/production/score_model_pace.pkl` | **v16** | RidgeCV (2 özellik: Pace, Opp Pace) | **ACTIVE** | [`docs/reports/models/score_model.md`](reports/models/score_model.md) |
| **SCORE Margin** | `models/production/score_model_margin.pkl` | **v16** | RidgeCV (11 özellik: Elo farkı, temiz net reyting, galibiyet oranı, iki tarafın dinlenmesi ve B2B'si, dört kadro özelliği) | **ACTIVE** | [`docs/reports/models/score_model.md`](reports/models/score_model.md) |
| **SCORE Residuals** | `models/production/score_model_ridge_total.pkl` / `score_model_ridge_margin.pkl` | **v16** | Temporal OOF artık düzeltmesi (playoff, B2B, dinlenme avantajı) | **ACTIVE** | [`docs/reports/models/score_model.md`](reports/models/score_model.md) |
| **SCORE Metadata** | `models/production/score_metadata.json` | **v16** | Metrikler ve conformal eşikleri | **ACTIVE** | [`models/production/score_metadata.json`](../models/production/score_metadata.json) |
| **PLAYER PTS** | `models/production/player_model_pts.pkl` | **v16** | LightGBM L1 (24 özellik: form + carry-forward rotasyon + leaves=20) | **ACTIVE** | [`docs/reports/models/player_props_model.md`](reports/models/player_props_model.md) |
| **PLAYER REB** | `models/production/player_model_reb.pkl` | **v16** | LightGBM L1 (24 özellik: form + carry-forward rotasyon + medyan L1) | **ACTIVE** | [`docs/reports/models/player_props_model.md`](reports/models/player_props_model.md) |
| **PLAYER AST** | `models/production/player_model_ast.pkl` | **v16** | LightGBM L1 (24 özellik: form + carry-forward rotasyon + medyan L1) | **ACTIVE** | [`docs/reports/models/player_props_model.md`](reports/models/player_props_model.md) |
| **PLAYER Features** | `models/production/player_features.pkl` | **v16** | 24 özellik listesi (`rotation_availability: carry_forward`) | **ACTIVE** | [`config/features/player.yaml`](../config/features/player.yaml) |
| **Holdout Metrikleri** | `models/production/clean_holdout_metrics.json` | **v16** | Aktif sürümü üreten eğitim çalışmasının `run_id`'si ve holdout metrikleri | **ACTIVE** | [`reports/evaluation/training_run_20261216_125134.md`](../reports/evaluation/training_run_20261216_125134.md) |
| **Önceki Sürüm Yedekleri** | `models/production/backup/<run_id>/` | - | Terfi öncesi artifact kopyaları (geri dönüş için) | **ARCHIVE** | - |
| **PLAYER Metadata** | `models/production/player_metadata.json` | **v16** | MAE metrikleri, `rotation_availability` ve hiperparametreler | **ACTIVE** | [`models/production/player_metadata.json`](../models/production/player_metadata.json) |

---

## 2. Core Datasets & Processing Layer

| Dataset | Yol | Satır / Boyut | Rolü |
|---|---|---:|---|
| **Takım Model Verisi (V3)** | `data/training/team_model_ready_{YYYY_YY}.csv` | 2.500+ / sezon | Continuous Elo, Dean Oliver Four Factors, Kadro Devamlılığı ve Ayrıştırılmış Eksik Dakika (`v12`) |
| **Oyuncu Model Verisi (V4)** | `data/training/player_model_ready.csv` | 165.988 satır | 6 sezonluk oyuncu form, kullanım, pozisyon ve rakip izin özellikleri |
| **Sezonluk Takım Özellikleri** | `data/season={YYYY-YY}/features/team_features.csv` | Sezonluk | Maç öncesi `shift(1)` taktiksel ve tempo özellikleri |
| **Sezonluk Oyuncu Özellikleri** | `data/season={YYYY-YY}/features/player_features.csv` | Sezonluk | Maç öncesi oyuncu form ve dakika özellikleri |
| **İlk 5 / Starter Bayrakları** | `data/season={YYYY-YY}/raw/player_starters.csv` | Maç başı 10 satır | BoxScoreTraditionalV3 teyitli ilk 5 oyuncuları |
| **Kadro Analizi & Çekirdek** | `data/season={YYYY-YY}/analysis/core_players.csv` | Takım başı | Takımların ana rotasyon oyuncuları |
| **Açılış Elo Puanları** | `data/season=2026-27/analysis/team_elo_initial.json` | 30 takım | Önceki sezon zinciri + 2 sezonluk yetenek düzeltmesi |

---

## 3. Frontend Store & Servis Veritabanları

| Depo | Yol | Durum | Açıklama |
|---|---|:---:|---|
| **Sezon SQLite Veritabanı** | `data/frontend_store/season_{YYYY_YY}.db` | **ACTIVE** | Maçlar, detaylı kutu istatistikleri, oyuncu formları ve PBP anları |
| **Küresel SQLite Veritabanı** | `data/frontend_store/global.db` | **ACTIVE** | Oyuncu profilleri, takas geçmişi ve lig geneli özetler |
| **Canlı Tahmin Kaydı** | `data/predictions/shadow_predictions_log.jsonl` | **ACTIVE** | API çağrılarının tahmin kaydı (tip-off öncesi garanti edilmez; prospektif ölçüm defterden yapılır) |
| **Paper Trading Defteri** | `data/predictions/paper_ledger_2026_27.jsonl` | **ACTIVE** | 2026-27 kilitli sezon maç öncesi dondurulmuş tahminler; 2026-11-16 sonrası kayıtlar model girdilerini (`features`), oyuncu projeksiyonlarını (`players`) ve gölge aday olasılıklarını (`shadow`) da taşır |
| **İnce Oyuncu Geçmişi** | `data/training/player_history_slim.csv` | **ACTIVE** | `player_model_ready.csv` dosyasının ham maç satırları (24 MB); bulut snapshot oyuncu projeksiyonlarını bununla üretir (`src/processing/player_history_slim.py`, yayın sırasında yenilenir) |
| **WIN Gölge Adayı** | `models/experimental/win_live_roster_shadow.pkl` | **SHADOW** | Kadro özellikleri canlı varsayımla eğitilmiş lojistik regresyon; yalnızca deftere ikinci olasılık olarak yazılır, servis edilmez |
| **Statik Site Durumu (bulut)** | GitHub release `demo-data`: `stores-closed.tar.gz`, `static-api.tar.gz` | **ACTIVE** | Kapanmış sezon store'ları ve önceki statik dışa aktarım; `pages.yml` her çalışmada okur ve dışa aktarımı geri yükler ([`cloud_services.md`](cloud_services.md)) |
| **Canlı Site Belgeleri (bulut)** | Worker `nba-live`, Durable Object `DocStore` | **ACTIVE** | Defter, günün sakatlık raporu, bugün ve yarının tahminleri; `scripts/ops/live_docs.py` yazar, site önce buradan okur |
| **Oyun Veritabanı (bulut)** | Supabase (`supabase/migrations/`) | **ACTIVE** | Maçlar ve model oranları, pick'em, handikap, draft, istatistik tahmini, coin bakiyeleri ([`supabase/README.md`](../supabase/README.md)) |

---

## 4. Rapor ve Denetim Envanteri

| Rapor | Yol | Kapsam |
|---|---|---|
| **Model Mimarisi Raporu** | [`reports/production/model_performance_and_architecture_report.md`](../reports/production/model_performance_and_architecture_report.md) | Üç model ailesinin uçtan uca mimarisi, sızıntı önlemleri ve bilinen sınırlar (metrik tablosu yok) |
| **Walk-Forward Benchmark (otomatik)** | [`reports/evaluation/multi_season_walk_forward_backtest.md`](../reports/evaluation/multi_season_walk_forward_backtest.md) | 5 sezonluk expanding walk-forward, baseline'lar ve bootstrap CI (`scripts/walk_forward_benchmark.py`) |
| **Paper Trading Raporu (otomatik)** | [`reports/evaluation/paper_ledger_2026_27.md`](../reports/evaluation/paper_ledger_2026_27.md) | 2026-27 dondurulmuş tahminler vs saf Elo / son-10, sürüm bazında (`scripts/paper_ledger_report.py`) |
| **WIN Modeli Raporu** | [`docs/reports/models/win_probability_model.md`](reports/models/win_probability_model.md) | WIN modelinin tek açıklama yeri: iş akışı, özellikler, walk-forward ve canlı sezon blokları (otomatik), sınırlar, karar geçmişi |
| **SCORE Modeli Raporu** | [`docs/reports/models/score_model.md`](reports/models/score_model.md) | Tempo, hücum reytingi ve fark modelleri |
| **PLAYER Modeli Raporu** | [`docs/reports/models/player_props_model.md`](reports/models/player_props_model.md) | PLAYER'ın tek açıklama yeri: iş akışı ve servis zinciri, özellikler, canlıya yakın sonuç, 2026-27 defter bloğu, karar geçmişi |
| **Rotasyon Ayrıştırma Deneyi**| [`reports/backtests/2026-10-25_win_rotation_continuity/README.md`](../reports/backtests/2026-10-25_win_rotation_continuity/README.md) | `v12` rotasyon devamlılığı ve eksik dakika deneyi |
| **WIN ve SCORE Etkileşimi (2026-12-16)** | [`reports/backtests/2026-12-16_win_score_coupling/README.md`](../reports/backtests/2026-12-16_win_score_coupling/README.md) | WIN olasılığının SCORE tarafından etkilenmediğinin kanıtı, kazanan çelişkisi oranı ve kimin haklı çıktığı |
| **WIN Özellik Denetimi (2026-12-16)** | [`reports/backtests/2026-12-16_win_feature_audit/README.md`](../reports/backtests/2026-12-16_win_feature_audit/README.md) | 9 / 10 / 11 özellikli set karşılaştırması ve benchmark'ın iki takım satırıyla hizalanması |
| **WIN Canlı Kadro Gölge Adayı** | [`reports/backtests/2026-11-16_win_live_roster_shadow/README.md`](../reports/backtests/2026-11-16_win_live_roster_shadow/README.md) | Canlı varsayımla eğitilmiş WIN adayı, walk-forward ölçümü ve önceden sabitlenmiş karar kuralı |
| **Skor Farkı Bant Deneyi** | [`reports/backtests/2026-12-10_margin_bands/README.md`](../reports/backtests/2026-12-10_margin_bands/README.md) | Tahmin edilen fark bantlarında handikap tutma oranı ve eğim düzeltmesi; kazanç yok, uygulanmadı |
| **Toplam Skor Düzeltme Deneyi** | [`reports/backtests/2026-12-10_total_shrink/README.md`](../reports/backtests/2026-12-10_total_shrink/README.md) | Toplamı son-10 ortalamasına çekme ve sezon içi sapma düzeltmesi; kazanç yok, uygulanmadı |
| **Oyuncu Sayı Uzlaştırma Deneyi** | [`reports/backtests/2026-12-10_player_reconciliation/README.md`](../reports/backtests/2026-12-10_player_reconciliation/README.md) | Oyuncu sayılarını takım skoruna uydurma kuralları; mevcut kural korundu |
| **Kadro Elo Düzeltme Deneyi** | [`reports/backtests/2026-10-24_roster_elo_adjustment/README.md`](../reports/backtests/2026-10-24_roster_elo_adjustment/README.md) | Açılış Elo kadro yetenek düzeltmesi analizi |
| **SCORE Rotasyon Deneyi (`v13`)** | [`reports/backtests/2026-10-25_score_rotation_features/README.md`](../reports/backtests/2026-10-25_score_rotation_features/README.md) | Fark modeline kadro özellikleri; `v13` terfi kaydı |
| **PLAYER Rotasyon Deneyi (`v14`)** | [`reports/backtests/2026-10-25_player_rotation_features/README.md`](../reports/backtests/2026-10-25_player_rotation_features/README.md) | Oyuncu modeline takım rotasyon bağlamı; `v14` terfi kaydı |
| **PLAYER L1 Deneyi (`v15`)** | [`reports/backtests/2026-10-25_player_l1_objectives/README.md`](../reports/backtests/2026-10-25_player_l1_objectives/README.md) | Üç hedefte L1 medyan amaç fonksiyonu; `v15` terfi kaydı |
| **2025-26 Canlı Tekrar (`v15`)** | [`reports/backtests/2026-11-02_live_replay_v15/README.md`](../reports/backtests/2026-11-02_live_replay_v15/README.md) | Her maçın API kod yolundan o sabahki verilerle yeniden tahmini |
| **Erken Sezon Deneyi** | [`reports/backtests/2026-10-21_early_season/README.md`](../reports/backtests/2026-10-21_early_season/README.md) | Önceki sezon priorlarından mevcut forma geçiş pencereleri |
| **Erken Sezon Geçiş Raporu** | [`docs/early_season_transitions.md`](early_season_transitions.md) | Sezon başı prior devir kuralları |

Diğer tarih damgalı deney ve denetim kayıtlarının tamamı: [`reports/README.md`](../reports/README.md) ve `reports/backtests/`, `reports/audits/` klasörleri.
