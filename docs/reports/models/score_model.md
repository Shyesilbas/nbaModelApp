# SCORE Modeli (Toplam Skor ve Sayı Farkı)

Her maç için beklenen toplam sayıyı, ev sahibi-deplasman sayı farkını (`PRED_MARGIN`), takım skorlarını ve %80 conformal tahmin aralıklarını üretir. Bu dosya SCORE modelinin tek açıklama yeridir: iş akışı, alt modeller, bilinen sınırlar ve karar geçmişi burada, güncel rakamlar otomatik bloklardadır.

| | |
|---|---|
| Sürüm | `v17` (`config/production_artifacts.yaml`) |
| Artefaktlar | `models/production/score_model_{pace,home_rtg,away_rtg,margin,ridge_total}.pkl`, `score_metadata.json` |
| Sözleşme | `config/features/score.yaml` (açık özellik listeleri; `tests/test_training_contracts.py` ve `tests/test_score_paths_parity.py` denetler) |
| Algoritma | Standartlaştırılmış `RidgeCV` alt modelleri + playoff-özel toplam OOF artık düzeltmesi (`Ridge`) + conformal aralıklar |
| Hedefler | Kutu skorundaki gerçekleşen final sayıları (`ACTUAL_PTS`, `ACTUAL_OPP_PTS`, toplam ve fark) |
| Eğitim verisi | 2020-21 .. 2025-26 (`data/training/team_model_ready_<sezon>.csv`, 14,780 takım satırı); kilitli `2026-27` kullanılmaz |
| Baz çizgi | İki takımın son 10 maç attığı ve yediği sayı ortalamaları |

<!-- BEGIN GENERATED: walk-forward (scripts/walk_forward_benchmark.py; do not edit) -->
## Güncel Walk-Forward Sonuçları (`v17`)

Kaynak: `reports/evaluation/multi_season_walk_forward_backtest.json` (üretim: 2026-12-16T19:50:55Z, commit `c5ec84d`). 5 genişleyen pencere sezonu, 6,276 görülmemiş maç.

| Sezon | Maç | Toplam MAE | Son-10 Toplam MAE | Fark MAE | Son-10 Fark MAE | %80 Kapsama (toplam / fark) |
|---|---:|---:|---:|---:|---:|---:|
| 2021-22 | 1,256 | 14.58 | 14.62 | 10.98 | 11.56 | %82.3 / %80.2 |
| 2022-23 | 1,248 | 14.80 | 14.97 | 10.10 | 10.57 | %77.6 / %83.7 |
| 2023-24 | 1,259 | 14.67 | 14.78 | 10.98 | 11.58 | %81.4 / %78.1 |
| 2024-25 | 1,256 | 14.89 | 15.02 | 10.82 | 11.50 | %78.6 / %79.5 |
| 2025-26 | 1,257 | 15.28 | 15.38 | 11.18 | 11.86 | %78.5 / %78.0 |
| **Ortalama** | **6,276** | **14.84** | **14.95** | **10.81** | **11.41** | **%79.7** (toplam) |

Son-10 baseline'ı toplamda 5/5, farkta 5/5 sezonda geçildi. SCORE, üretim hattıyla ölçülür (OOF artık düzeltmesi dahil); yarıçaplar her katta yalnızca eğitim sezonlarından öğrenilir.
- Toplam MAE, model eksi son-10: ortalama fark -0.110, %95 CI [-0.183, -0.032] -> model daha iyi (CI sıfırın altında)
- Fark MAE, model eksi son-10: ortalama fark -0.603, %95 CI [-0.705, -0.498] -> model daha iyi (CI sıfırın altında)
<!-- END GENERATED: walk-forward -->

## Kilitli Sezon 2026-27 (prospektif, otomatik)

<!-- BEGIN GENERATED: ledger-score (scripts/refresh_reports.py; do not edit) -->
Kaynak: `reports/evaluation/paper_ledger_2026_27.md` (2026-12-16). `v17` için henüz sonuçlanmış canlı maç yok.
<!-- END GENERATED: ledger-score -->

---

## 1. İş Akışı (veriden rapora)

1. **Veri:** `scripts/ops/cloud_morning_sync.py` maç günlüklerini, kutu skorlarını ve resmi sakatlık raporunu çeker. Eğitim satırları sezon başına `data/training/team_model_ready_<sezon>.csv` dosyasındadır (`src/processing/rebuild_training_data.py`).
2. **Özellikler:** Tempo ve hücum/savunma reytingi ortalamaları yalnızca önceki maçlardan (`shift(1)`) hesaplanır; güç ve dinlenme farkları `add_win_strength_features` (`src/features/win_strength_features.py`), kadro özellikleri `build_absence_deltas` (`src/features/roster_absence.py`) ile eklenir.
3. **Eğitim ve terfi:** `PYTHONPATH=. python3 scripts/retrain_pipeline.py` (`ScoreModelTrainer`, `src/training/score_trainer.py`). Sezonlar `config/training_manifest.yaml`'dan gelir. Kalibrasyon sezonunu (`2024-25`) görmeyen kopya iç holdout metriklerini üretir; terfi kapısı `2025-26` doğrulama sezonunda önceki üretim metrikleriyle (`models/production/clean_holdout_metrics.json`) karşılaştırır. Terfi edilen alt modeller tüm uygun satırlarla yeniden eğitilir; temporal OOF artıklarından bağlam düzeltmesi ve %50 / %80 / %90 conformal yarıçaplar öğrenilir.
4. **Servis:** `build_features` (`src/features/build_matchup_features.py`) maç önü satırlarını kurar; `src/api/services/score_prediction.py` ve `ScorePredictor` (`src/inference/score_predictor.py`) dört alt modeli çalıştırır, ilk 6 maçta geçen sezon ortalamasıyla harmanlar (`docs/early_season_transitions.md`), toplam skora playoff OOF artık düzeltmesini uygular ve `home = (total + margin) / 2`, `away = (total - margin) / 2` ile takım skorlarını türetir. Playoff maçlarında fark aralığı için ayrı yarıçap (`+/-19.5`, normal sezonda `+/-17.2`) kullanılır.
5. **Paper trading:** `scripts/paper_trading_snapshot.py` her maçtan önce toplam, fark ve takım skorlarını `data/predictions/paper_ledger_2026_27.jsonl` defterine dondurur; sonuçlar gelince `scripts/paper_ledger_report.py` son-10 baz çizgisiyle karşılaştırır.
6. **Raporlar:** `scripts/refresh_reports.py` her sabah defter raporunu yeniler ve bu dosyadaki otomatik blokları günceller; `scripts/walk_forward_benchmark.py` üretim modeli değişince yeniden koşar. `tests/test_docs_consistency.py` bayat bloğu yakalar.

## 2. Alt Modeller ve Özellikler

| Alt Model | Artefakt | Özellikler | Rol |
|---|---|---|---|
| Tempo | `score_model_pace.pkl` | `PACE_LAST_10`, `OPP_PACE_LAST_10` (2) | Beklenen maç temposu (48 dk pozisyon) |
| Ev sahibi hücum reytingi | `score_model_home_rtg.pkl` | `OFF_RTG_LAST_10`, `OPP_DEF_RTG_LAST_10`, `ABS_DELTA`, `OPP_ABS_DELTA` (4) | 100 pozisyon başına ev sahibi sayısı |
| Deplasman hücum reytingi | `score_model_away_rtg.pkl` | `OFF_RTG_LAST_10`, `OPP_DEF_RTG_LAST_10`, `ABS_DELTA`, `OPP_ABS_DELTA` (4) | 100 pozisyon başına deplasman sayısı |
| Sayı farkı | `score_model_margin.pkl` | `ELO_DIFF`, `CLEAN_NET_RTG_DIFF_LAST_10`, `WINRATE_DIFF_LAST_10`, `DAYS_REST`, `OPP_DAYS_REST`, `IS_B2B`, `OPP_IS_B2B`, `ABS_DIFF`, `MISSING_ROT_MINS_DIFF`, `ROT_CONTINUITY_DIFF`, `ACTIVE_WT_GS_DIFF` (11) | Ev sahibi eksi deplasman sayı farkı |
| Toplam artık düzeltmesi | `score_model_ridge_total.pkl` | `is_playoff` (1) | Temporal OOF artıklarından playoff toplam düzeltmesi (`ridge_margin` `v17`'de kaldırıldı) |

Toplam skor hesabı: `total = pace * (home_off_rtg + away_off_rtg) / 100.0` (ardından playoff toplam düzeltmesi). Üretim sürümündeki %80 conformal yarıçaplar (`score_metadata.json`): toplam `+/-24.0`, normal sezon fark `+/-17.2`, playoff fark `+/-19.5`, ev sahibi `+/-15.0`, deplasman `+/-14.8`.

## 3. Bilinen Sınırlar

1. **Toplam skor kazancı mütevazıdır:** `v17`'de `ridge_total` yalnızca `is_playoff` ile sınırlandığında 5 sezonluk walk-forward'da toplam skor MAE'si (`14.84`) son-10 baz çizgisini (`14.95`) 5/5 sezonda anlamlı biçimde geçer (`-0.110` sayı), ancak ana kazanç hâlâ sayı farkı (`margin`, `-0.603` sayı) tarafındadır.
2. **Kadro özelliklerinde ileriye bakış:** Fark modelindeki dört kadro özelliği (`ABS_DIFF`, `MISSING_ROT_MINS_DIFF`, `ROT_CONTINUITY_DIFF`, `ACTIVE_WT_GS_DIFF`) ve hücum reytingindeki `ABS_DELTA` eğitimde maçın kendi kutu skorundan kurulur; canlı serviste sakatlık raporu ve "önceki maçta oynayan oynar" (`carry_forward`) varsayımı kullanılır. `reports/backtests/2026-12-16_score_audit/` ölçümüne göre toplam skorda kayıp neredeyse sıfırdır (`14.872 -> 14.873`), fark modelinde ise canlıya yakın MAE `10.94` (son-10'dan `-0.47` iyi, 5/5 sezon) olur; sakatlık raporu canlıda aradaki farkın bir kısmını kapatır.
3. **WIN ile ilişki:** SCORE, WIN'den girdi almaz; WIN de SCORE'dan girdi almaz. Kazanan her yerde WIN'den gelir. Fark modeli WIN'in 11 özelliğinden 9'unu paylaştığı için iki model yüksek korelasyonludur (`0.98`); yalnızca başabaş maçlarda çelişirler (`reports/backtests/2026-12-16_win_score_coupling/`).
4. **Sezon başı geçişi:** Eğitim satırları takımın yaklaşık 4. maçından başlar; ilk 6 maçta tempo ve reyting girdileri geçen sezon ortalamalarından kademeli devralınır (`docs/early_season_transitions.md`).

## 4. Karar Geçmişi

| Tarih / sürüm | Karar | Kayıt |
|---|---|---|
| 2026-10-20 | Hedefler `PACE * OFF_RTG / 100` yerine gerçekleşen final sayıları oldu (uzatma maçlarındaki ~13 sayılık eksik sayım giderildi); tempo ve reyting 2'şer doğrusal bağımsız özelliğe indi; Ridge, XGBoost'un yerini aldı | `reports/evaluation/multi_season_walk_forward_backtest.md` |
| `v13` (2026-10-25) | Fark modeline üç rotasyon özelliği (`MISSING_ROT_MINS_DIFF`, `ROT_CONTINUITY_DIFF`, `ACTIVE_WT_GS_DIFF`) eklendi: 5 sezon ham fark MAE `10.832 -> 10.809` (4/5 sezon daha iyi) | `reports/backtests/2026-10-25_score_rotation_features/` |
| 2026-12-10 | Tahmin edilen fark bantlarında eğim küçültme (slope shrink) denendi: MAE kazancı yok, orta bantları bozdu; uygulanmadı | `reports/backtests/2026-12-10_margin_bands/` |
| 2026-12-10 | Toplamı son-10 ortalamasına çekme ve sezon içi sapma düzeltmesi denendi: kazanç yok; uygulanmadı | `reports/backtests/2026-12-10_total_shrink/` |
| 2026-12-16 | WIN ve SCORE etkileşimi ölçüldü: farkı WIN'den türetmek reddedildi; iki model bağımsız bırakıldı | `reports/backtests/2026-12-16_win_score_coupling/` |
| `v16` (2026-12-16) | Manifest üzerinden temiz yeniden eğitim ve terfi | git geçmişi |
| `v17` (2026-12-16) | `score_model_ridge_margin.pkl` emekliye ayrıldı (`10.85 -> 10.81` fark MAE, `-0.0361`) ve `score_model_ridge_total.pkl` yalnızca `is_playoff` ile sınırlandı (`14.87 -> 14.84` toplam MAE, `-0.0295`, son-10'a karşı 5/5 sezon anlamlı); `ScoreModelTrainer` varsayılan olarak manifest sezonlarına kilitlendi | `reports/backtests/2026-12-16_score_audit/`, `reports/evaluation/training_run_20261216_194733.md` |

## 5. Train-Serve Paritesi

- Eğitim ve canlı servis aynı `add_win_strength_features` ve `roster_absence` fonksiyonlarını kullanır; her alt model kendi `SimpleImputer(mean)` + `StandardScaler` hattını taşır.
- Playoff conformal fark yarıçapı yalnızca eğitim sezonlarının playoff artıklarından (en az 100 maç) öğrenilir; walk-forward'da playoff fark kapsaması tek yarıçapla `%74.3`, playoff yarıçapıyla `%77.9`'dur (452 playoff maçı).
