# PLAYER Modeli (PTS / REB / AST)

Maçta süre alması beklenen her oyuncunun sayı, ribaund ve asistini tahmin eder. Bu dosya PLAYER modelinin tek açıklama yeridir: iş akışı, özellikler, bilinen sınırlar ve karar geçmişi burada, güncel rakamlar otomatik bloklarda.

| | |
|---|---|
| Sürüm | `v17` (`config/production_artifacts.yaml`; `carry_forward` rotasyon `v16`'da terfi etti, `v17`'de manifest ile yeniden eğitildi) |
| Artefaktlar | `models/production/player_model_{pts,reb,ast}.pkl`, `player_features.pkl`, `player_metadata.json` |
| Algoritma | LightGBM, L1 (medyan) amaç, `SimpleImputer` (ortalama) ile; üç hedef için ayrı model |
| Özellik sözleşmesi | `config/features/player.yaml` (24 özellik, açık liste) |
| Eğitim verisi | `data/training/player_model_ready.csv` (`src/processing/player_dataset_builder.py`), 2020-21..2025-26, 165,988 satır |
| Baz çizgi | Oyuncunun maç öncesi EMA-10 ortalaması |

<!-- BEGIN GENERATED: walk-forward (scripts/walk_forward_benchmark.py; do not edit) -->
## Güncel Walk-Forward Sonuçları (`v17`)

Kaynak: `reports/evaluation/multi_season_walk_forward_backtest.json` (üretim: 2026-12-16T19:50:55Z, commit `c5ec84d`). 5 genişleyen pencere sezonu, 6,276 görülmemiş maç.

| Sezon | Satır | PTS MAE (EMA-10) | REB MAE (EMA-10) | AST MAE (EMA-10) |
|---|---:|---:|---:|---:|
| 2021-22 | 27,894 | 4.546 (4.627) | 1.909 (1.945) | 1.268 (1.302) |
| 2022-23 | 27,651 | 4.586 (4.689) | 1.893 (1.936) | 1.266 (1.308) |
| 2023-24 | 28,105 | 4.465 (4.572) | 1.861 (1.898) | 1.304 (1.350) |
| 2024-25 | 28,134 | 4.553 (4.662) | 1.891 (1.942) | 1.302 (1.349) |
| 2025-26 | 28,594 | 4.508 (4.610) | 1.869 (1.915) | 1.305 (1.348) |
| **Toplam** | **140,378** | **4.531** (4.632) | **1.885** (1.927) | **1.289** (1.332) |

EMA-10 baseline'ı geçilen sezon sayısı: PTS 5/5, REB 5/5, AST 5/5.

Canlıya yakın (üç rotasyon özelliği "önceki maçta oynayan oynar" varsayımıyla): PTS üretim modeli `4.531`, rotasyon özelliksiz `4.537`, canlı varsayımla yeniden eğitim `4.531`; REB üretim modeli `1.885`, rotasyon özelliksiz `1.886`, canlı varsayımla yeniden eğitim `1.885`; AST üretim modeli `1.289`, rotasyon özelliksiz `1.290`, canlı varsayımla yeniden eğitim `1.289`.
- PTS MAE, canlı varsayımla yeniden eğitim eksi üretim: ortalama fark +0.000, %95 CI [+0.000, +0.000] -> fark anlamlı değil (CI sıfırı kapsıyor)
- REB MAE, canlı varsayımla yeniden eğitim eksi üretim: ortalama fark +0.000, %95 CI [+0.000, +0.000] -> fark anlamlı değil (CI sıfırı kapsıyor)
- AST MAE, canlı varsayımla yeniden eğitim eksi üretim: ortalama fark +0.000, %95 CI [+0.000, +0.000] -> fark anlamlı değil (CI sıfırı kapsıyor)
<!-- END GENERATED: walk-forward -->

## Kilitli Sezon 2026-27 (prospektif, otomatik)

<!-- BEGIN GENERATED: ledger-player (scripts/refresh_reports.py; do not edit) -->
Kaynak: `reports/evaluation/paper_ledger_2026_27.md` (2026-12-16). `v17` için henüz notlanmış oyuncu satırı yok.
<!-- END GENERATED: ledger-player -->

---

## 1. İş Akışı (veriden rapora)

1. **Veri:** `scripts/ops/cloud_morning_sync.py` oyuncu maç günlüklerini ve resmi sakatlık raporunu çeker; `src/processing/player_dataset_builder.py` eğitim satırlarını kurar (oynayan oyuncu, maç başına bir satır).
2. **Özellikler:** form ve verimlilik sütunları yalnızca önceki maçlardan (`shift(1)`) gelir; rakibin pozisyona göre izin verdiği istatistikler ve pozisyon bayrakları `add_player_matchup_features` (`src/features/player_form.py`) ile eklenir. Üç takım rotasyon özelliği `v16` ile birlikte eğitimde de canlı varsayımla (`rotation_availability: carry_forward`, `apply_player_rotation_availability`, `src/features/roster_absence.py`), canlıda ise sakatlık raporu + aynı varsayımla (`live_roster_metrics`) kurulur.
3. **Eğitim ve terfi:** `PYTHONPATH=. python3 scripts/retrain_pipeline.py` (`PlayerModelTrainer`, `src/training/player_trainer.py`). Sezonlar `config/training_manifest.yaml`'dan gelir; trainer manifest verilmezse de yalnızca manifest sezonlarını okur, kilitli sezon hiçbir yolda eğitime girmez. Holdout, manifestin kalibrasyon sezonudur (`2024-25`); gönderilen model tüm uygun satırlarla yeniden eğitilir.
4. **Servis zinciri** (`get_player_predictions`, `src/api/services/player_projection.py`):
   1. Kadro: aktif kadro ve son maçlar; sakatlık raporu ve kullanıcı geçersiz kılmaları oyuncu durumu olur.
   2. Ham tahmin: üç LightGBM modeli.
   3. Sezon başı: oyuncunun ilk 3 maçında geçen normal sezon ortalaması en çok 0.40 ağırlıkla karıştırılır (`blend_early_season_projection`, `docs/early_season_transitions.md`).
   4. Dakika ve kullanım: rol-dakika modeli (`src/features/starter_history.py`) dakikayı, `redistribute_usage_and_minutes` (`src/api/services/usage_redistribution.py`) dışarıdaki oyuncuların payını takım arkadaşlarına dağıtır.
   5. Takım skoruna uzlaştırma: oyuncu sayılarının toplamı SCORE modelinin takım skorunu aşarsa fark, oynama olasılığı düşük oyunculardan daha çok kesilir (`team_reconciliation`, `src/inference/team_reconciliation.py`); hiçbir zaman yukarı ölçeklenmez.
   Maç sayfası (`/predict/game_full`), oyuncu uç noktası ve paper trading anlık görüntüsü bu tek zinciri kullanır.
5. **Paper trading:** `scripts/paper_trading_snapshot.py` her oyuncunun uzlaştırılmış ve ham sayısını, dakikasını ve durumunu deftere dondurur; `src/evaluation/ledger_detail.py` oynayan oyuncularda EMA-10 ile karşılaştırır.
6. **Raporlar:** `scripts/refresh_reports.py` bu dosyadaki iki otomatik bloğu yeniler; walk-forward (`scripts/walk_forward_benchmark.py`) üretim modeli değişince yeniden koşar.

## 2. Özellikler (24)

| Grup | Özellikler |
|---|---|
| Form ve verimlilik (13) | `PTS_LAST_5`, `PTS_EMA_10`, `PTS_PER_MIN_LAST_10`, `REB_LAST_5`, `REB_EMA_10`, `REB_PER_MIN_LAST_10`, `AST_LAST_5`, `AST_EMA_10`, `AST_PER_MIN_LAST_10`, `MIN_LAST_3`, `MIN_EMA_10`, `MIN_TREND`, `USG_PCT_EMA_10` |
| Maç bağlamı (3) | `IS_HOME`, `IS_PLAYOFF`, `DAYS_REST` |
| Pozisyon ve rakip (5) | `IS_GUARD`, `IS_BIG`, `OPP_POS_PTS_ALLOWED_LAST_10`, `OPP_POS_REB_ALLOWED_LAST_10`, `OPP_POS_AST_ALLOWED_LAST_10` |
| Takım rotasyonu (3) | `MISSING_ROT_MINS` (eksik rotasyon dakikası payı), `ROT_CONTINUITY` (aktif rotasyon oranı), `ACTIVE_WT_GS` (aktif kadronun dakika ağırlıklı Game Score'u) |

Özellik koruması (`check_feature_matrix`) yalnızca iki çifti neredeyse aynı buluyor: `PTS_LAST_5` ile `PTS_EMA_10`, `AST_LAST_5` ile `AST_EMA_10` (korelasyon 0.98). Ağaç modelinde zararsız.

## 3. Bilinen Sınırlar

1. **Tarihsel sakatlık raporu yokluğu (kısmen çözüldü):** `v14`/`v15`'te üç rotasyon özelliği eğitimde maçın kendi kutu skorundan geliyordu ve canlı varsayımla servis edildiğinde rotasyon özelliksiz modelden kötü sonuç veriyordu (`4.559` vs `4.537`). `v16` ile eğitimde de `rotation_availability: carry_forward` ("önceki maçta oynayan oynar") kullanılarak ileriye bakış kaldırıldı; canlıya yakın 5 sezonluk walk-forward'da PTS `4.531`, REB `1.885`, AST `1.289` ile hem EMA-10 hem de rotasyon özelliksiz model (`4.537` / `1.886` / `1.290`) geçildi. Geçmiş sezonlar için eksiksiz maç önü sakatlık raporu arşivi olmadığı için eğitim hâlâ canlı raporun alt sınırını görür; canlıda sakatlık raporu bunun üzerine ek bilgi taşır.
2. **Ham toplam takım skorunu aşar:** ham oyuncu sayılarının toplamı takım başına yaklaşık 130, gerçekleşen yaklaşık 110 sayıdır. Uzlaştırma bunu düzeltir (defterde ham MAE yukarıdaki blokta); kural `reports/backtests/2026-12-10_player_reconciliation/` ile seçildi.
3. **Walk-forward yalnızca modeli ölçer:** satırlar maçta oynayan oyunculardır; dakika tahmini, sakatlık raporu, sezon başı karışımı ve uzlaştırma yalnızca kilitli sezon defterinde ölçülür.
4. **İki ayrı holdout:** `player_metadata.json` içindeki metrikler trainer'ın iç holdout'udur, `2024-25` (`carry_forward` üzerinde PTS `4.547` / EMA-10 `4.675`, REB `1.890` / `1.946`, AST `1.300` / `1.351`). `scripts/retrain_pipeline.py`'nin terfi kapısı ise 2025-26'yı görmeyen kopyayı o sezonda `carry_forward` üzerinde ölçer (playoff dahil; `reports/evaluation/training_run_20261216_194733.md`, PTS `4.505`, REB `1.867`, AST `1.302`). İkisi farklı sezonlardır; güncel karşılaştırma için walk-forward bloğu esastır.

## 4. Karar Geçmişi

| Sürüm / tarih | Değişiklik | Kanıt |
|---|---|---|
| `v13` | 21 özellik: form, verimlilik, pozisyon ve rakip izinleri | walk-forward PTS `4.537` |
| `v14` (2026-10-25) | 3 takım rotasyon özelliği (24) | `reports/backtests/2026-10-25_player_rotation_features/` (kutu skoruyla ölçüldü, bkz. Sınır 1) |
| `v15` (2026-10-25) | L1 (medyan) amaç, üç hedefte | `reports/backtests/2026-10-25_player_l1_objectives/`: REB `-0.020`, AST `-0.026`, PTS `-0.001`, 5/5 sezon |
| `v16` (2026-12-16) | 3 rotasyon özelliği eğitimde `carry_forward` (`config/features/player.yaml`) | Canlıya yakın walk-forward PTS `4.559 -> 4.531` (`-0.028`), REB `1.892 -> 1.885` (`-0.007`), AST `1.295 -> 1.289` (`-0.005`), 5/5 sezon EMA-10'un önünde |
| 2026-10 | Sezon başı oyuncu önceliği ve taban | `reports/backtests/2026-10-21_early_season/`, `reports/backtests/2026-10-23_prior_floor/` |
| 2026-12-10 | Uzlaştırma kuralı korundu (tekdüze ölçek daha kötü) | `reports/backtests/2026-12-10_player_reconciliation/` |

## 5. Train-Serve Paritesi

- Eğitim ve servis aynı `add_player_matchup_features` fonksiyonunu çağırır; eksik özellik servis tarafında `NaN` olur ve modelin imputer'ı eğitim ortalamasını kullanır.
- Kilitli sezon `2026-27` eğitim, ayar ve özellik seçiminde kullanılmaz; trainer bunu varsayılan olarak da uygular (`tests/test_training_contracts.py`).
