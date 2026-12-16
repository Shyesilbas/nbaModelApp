# WIN Modeli (maç kazananı, 1X2): Tasarım, İş Akışı ve Denetim

WIN modeli her maç için ev sahibinin kazanma olasılığını verir (NBA'de beraberlik yoktur; "X" yok). Bu dosya modelin tek açıklama yeridir: rakamlar aşağıdaki otomatik bloklardadır, diğer dokümanlar buraya bağlanır.

| | |
|---|---|
| Artefakt | `models/production/win_model.pkl`, özellik sırası `models/production/win_features.json`, üst veri `models/production/win_metadata.json` |
| Sözleşme | `config/features/win.yaml` (açık özellik listesi; `tests/test_win_contract.py` artefaktla aynı olduğunu denetler) |
| Algoritma | `SimpleImputer(mean)` + `StandardScaler` + `LogisticRegression(C=1)`, kalibrasyonsuz |
| Hedef | `WIN` (takım satırı kazandı mı); servis ev sahibi satırından olasılık verir |
| Eğitim verisi | 2020-21 .. 2025-26, her maçın iki takım satırı (14,780 satır); kilitli `2026-27` hiç okunmaz |
| Sürüm | `v15` (11 özellikli set `v12`'de terfi etti, `v15` sürümüyle aynı veride yeniden yazıldı) |

<!-- BEGIN GENERATED: walk-forward (scripts/walk_forward_benchmark.py; do not edit) -->
## Güncel Walk-Forward Sonuçları (`v15`)

Kaynak: `reports/evaluation/multi_season_walk_forward_backtest.json` (üretim: 2026-12-16T11:48:09Z, commit `8abcb89`). 5 genişleyen pencere sezonu, 6,276 görülmemiş maç.

| Sezon | Maç | Model Brier | Elo Brier | Fark | Model Log-Loss | Elo Log-Loss | AUC | Doğruluk |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2021-22 | 1,256 | 0.2136 | 0.2206 | -0.0069 | 0.6164 | 0.6326 | 0.7126 | 66.64% |
| 2022-23 | 1,248 | 0.2242 | 0.2290 | -0.0048 | 0.6399 | 0.6503 | 0.6678 | 62.10% |
| 2023-24 | 1,259 | 0.2057 | 0.2114 | -0.0057 | 0.5971 | 0.6094 | 0.7352 | 66.48% |
| 2024-25 | 1,256 | 0.2028 | 0.2118 | -0.0090 | 0.5901 | 0.6106 | 0.7440 | 68.47% |
| 2025-26 | 1,257 | 0.2008 | 0.2058 | -0.0050 | 0.5852 | 0.5987 | 0.7489 | 68.66% |
| **Toplam** | **6,276** | **0.2094** | **0.2157** | **-0.0063** | - | - | **0.7218** | **66.48%** |

Model, saf Elo'dan (ev sahibi avantajlı) 5/5 sezonda daha düşük Brier verdi.
- Brier, model eksi Elo (tarih blok bootstrap): ortalama fark -0.0063, %95 CI [-0.0082, -0.0042] -> model daha iyi (CI sıfırın altında)
- Canlıya yakın kadro (önceki maçta oynayan oynar, sakatlık raporu yok): Brier 0.2131 (bu varsayımla yeniden eğitilince 0.2120; dört kadro özelliği olmadan 0.2137).
- Brier, canlıya yakın model eksi Elo: ortalama fark -0.0026, %95 CI [-0.0045, -0.0006] -> model daha iyi (CI sıfırın altında)
<!-- END GENERATED: walk-forward -->

## Kilitli Sezon 2026-27 (prospektif, otomatik)

<!-- BEGIN GENERATED: ledger-win (scripts/refresh_reports.py; do not edit) -->
Kaynak: `reports/evaluation/paper_ledger_2026_27.md` (2026-12-16, son maç 2026-12-15). Maç önü dondurulmuş `v15` canlı çağrıları, 336 maç: Brier `0.2182` (saf Elo `0.2200`), ROC-AUC `0.7110` (Elo `0.7050`), doğruluk %65.2.
- Brier, model eksi Elo: -0.0018, %95 CI [-0.0105, +0.0077] -> fark anlamlı değil (CI sıfırı kapsıyor).
- Güven bantları (ortalama güven / gerçekleşen): 50-60% 102 maç %54.5 / %53.9, 60-70% 104 maç %64.5 / %65.4, 70-80% 93 maç %74.9 / %71.0, 80-100% 37 maç %84.4 / %81.1.
- Gölge aday `win_live_roster_v1`: 183 maç, aday eksi üretim Brier +0.0005, %95 CI [-0.0025, +0.0035] -> fark anlamlı değil (CI sıfırı kapsıyor) (karar kuralı: normal sezon sonu ve en az 600 ortak maç).
<!-- END GENERATED: ledger-win -->

---

## 1. İş Akışı (veriden rapora)

1. **Veri:** `scripts/ops/cloud_morning_sync.py` (GitHub Actions `morning-sync.yml`) maç günlüklerini, kutu skorlarını ve resmi sakatlık raporunu çeker. Eğitim satırları sezon başına `data/training/team_model_ready_<sezon>.csv` dosyasındadır (`src/processing/rebuild_training_data.py`).
2. **Özellikler:** Elo, form ve dinlenme farkları `add_win_strength_features` (`src/features/win_strength_features.py`), dört kadro özelliği `build_absence_deltas` / `add_absence_columns` (`src/features/roster_absence.py`) ile üretilir; hepsi yalnızca önceki maçları kullanır (`shift(1)`). Elo, eksiksiz ham maç günlüğünden hesaplanır; canlı servis aynı zinciri kullanır.
3. **Eğitim ve terfi:** `PYTHONPATH=. python3 scripts/retrain_pipeline.py` (`WinModelTrainer`, `src/training/win_trainer.py`). Sezonlar `config/training_manifest.yaml`'dan gelir. Model ailesi (lojistik, L1 lojistik, LightGBM) dört genişleyen katın ortalama Brier'i ile, kalibrasyon (yok / sigmoid / izotonik) iç zaman bloğunda seçilir; şu ana kadar her seferinde kalibrasyonsuz lojistik kazandı. Doğrulama sezonunu görmeyen kopya, önceki terfinin temiz metrikleriyle (`models/production/clean_holdout_metrics.json`) ve manifest eşikleriyle (Brier en çok `0.216`, AUC en az `0.70`) karşılaştırılır; terfi edilen model tüm uygun satırlarla yeniden eğitilir.
4. **Servis:** `build_features` (`src/features/build_matchup_features.py`) maç önü satırı kurar, sakatlık raporunu oyuncu durumu olarak uygular; `src/api/services/win_prediction.py` modeli çalıştırır, `blend_win_probability` (`src/inference/win_blend.py`) takımın ilk 6 maçında saf Elo'yu en çok 0.40 ağırlıkla karıştırır, güven bandı `confidence_bucket` (`src/inference/win_predictor.py`) ile adlandırılır. API, maç sayfası, `scripts/predict_matchup.py`, `scripts/predict_daily_schedule.py` ve paper trading anlık görüntüsü bu tek yolu kullanır.
5. **Paper trading:** Cloudflare Worker, her maçtan 25-30 dakika önce `snapshot.yml` iş akışını tetikler; `scripts/paper_trading_snapshot.py` olasılığı, girdileri ve gölge adayı `data/predictions/paper_ledger_2026_27.jsonl` defterine dondurur. Sonuçlar gelince `scripts/paper_ledger_report.py` defteri notlar.
6. **Raporlar:** `scripts/refresh_reports.py` her sabah defter raporunu yeniler ve bu dosyadaki iki otomatik bloğu, `docs/project_status.md` ve `README.md` bloklarını yeniden yazar; walk-forward benchmark (`scripts/walk_forward_benchmark.py`) üretim modeli değişince yeniden koşar. `tests/test_docs_consistency.py` bayat bloğu yakalar.

## 2. Özellikler (11)

Katsayılar `v15` artefaktından (standartlaştırılmış girdiler, intercept `0.0000`); permütasyon, `win_metadata.json` içindeki holdout ölçümüdür (log-loss artışı, büyük = önemli).

| Özellik | Anlamı | Katsayı | Permütasyon |
|---|---|---:|---:|
| `ELO_DIFF` | Maç önü Elo farkı | `+0.7197` | `0.1479` |
| `CLEAN_NET_RTG_DIFF_LAST_10` | Çöp zamanı ayıklanmış son 10 maç net rating farkı | `+0.2460` | `0.0191` |
| `IS_HOME` | Ev sahibi göstergesi | `+0.2400` | `0.0102` |
| `MISSING_ROT_MINS_DIFF` | Rakibin eksik rotasyon dakikası eksi kendi eksiği | `+0.2154` | `0.0095` |
| `WINRATE_DIFF_LAST_10` | Son 10 maç galibiyet oranı farkı (negatif: yakın maç şansı geriye döner) | `-0.2718` | `0.0074` |
| `ACTIVE_WT_GS_DIFF` | Sahadaki kadronun dakika ağırlıklı Game Score farkı | `+0.1623` | `0.0069` |
| `ABS_DIFF` | Game Score ile ağırlıklı eksik oyuncu farkı | `+0.0945` | `0.0020` |
| `IS_B2B` / `OPP_IS_B2B` | Arka arkaya maç göstergeleri | `-0.0671` / `+0.0668` | `0.0004` / `0.0003` |
| `ROT_CONTINUITY_DIFF` | Bu akşamki rotasyonun son 15 maça benzerliği | `-0.0162` | `0.0002` |
| `REST_DIFF` | Dinlenme günü farkı | `+0.0422` | `-0.0002` |

Modelin gücü neredeyse tamamen Elo, net rating ve iki kadro özelliğinden gelir. `ROT_CONTINUITY_DIFF`, `ABS_DIFF` ve `REST_DIFF` holdout'ta ölçülebilir katkı vermez (bölüm 4).

## 3. Bilinen Sınırlar

1. **Kadro özelliklerinde ileriye bakış:** Eğitim ve benchmark dört kadro özelliğini maçın kendi kutu skorundan (kim oynadı) kurar; canlı servis yalnızca sakatlık raporunu ve "önceki maçta oynayan oynar" varsayımını bilir. Benchmark'ın ana Brier'i bu yüzden üst sınırdır; canlıya yakın satır yukarıdaki blokta. Bu boşluğu kapatmak için eğitilen gölge aday (`win_live_roster_v1`, `reports/backtests/2026-11-16_win_live_roster_shadow/`) yalnızca deftere yazılır.
2. **Tavana yakın:** Elo'ya göre kazanç canlıya yakın koşulda yaklaşık `0.003` Brier (yukarıdaki blok); 2026-27 defterindeki fark henüz anlamlı değil. Daha fazla doğruluk yeni bilgi gerektirir (daha iyi kadro/dakika verisi); piyasa oranları tasarım gereği kullanılmaz.
3. **2025-26 doğrulama sezonu** birçok kararda kullanıldı; beş sezonluk walk-forward ortalaması daha güvenilir tahmindir.
4. **`v15` artefaktının üst verisi:** artefakt `retrain_pipeline.py` yerine doğrudan trainer ile üretildi (`training_manifest` boş, holdout bölmesi `2025-03-29` tarihli kronolojik %80/%20). Veri ve özellikler aynıdır: 2026-12-16'da bugünkü kodla yeniden eğitim aynı katsayıları verdi (en büyük fark `2e-15`). Bir sonraki sürüm manifest yoluyla eğitilmeli.
5. **SCORE ile ilişki:** WIN, SCORE'dan girdi almaz; SCORE da WIN'den girdi almaz. Kazanan her yerde (API, defter, pick'em, site) WIN'den gelir. SCORE fark modeli WIN'in 11 özelliğinden 9'unu paylaşır, bu yüzden iki model büyük ölçüde aynı sinyalin iki okumasıdır (walk-forward korelasyonu 0.98). Kazanan yalnızca başabaş maçlarda çelişir (yaklaşık %7, 2026-27 defterinde %1); bu maçlarda iki model eşit sıklıkla haklı çıkar. Site bu durumu "Başabaş maç" notuyla gösterir (`reports/backtests/2026-12-16_win_score_coupling/`).

## 4. Karar Geçmişi

| Tarih | Karar | Kayıt |
|---|---|---|
| 2026-10-20 | 32 özellikten ileri seçimle 7'ye; iki tam doğrusal bağımlılık çıkarıldı; erken sezon özellik küçültmesi kaldırıldı; eğitim Elo'su canlı Elo ile hizalandı | `reports/production/model_performance_and_architecture_report.md` bölüm 5 |
| 2026-10-23 | `ABS_DIFF` eklendi (8 özellik, `v11`) | `reports/backtests/2026-10-23_win_metadata_check/` |
| 2026-10-25 | Üç rotasyon özelliği eklendi (11 özellik, `v12`): 5 sezon log-loss `0.6088` -> `0.6065`, bootstrap'ların %96.7'sinde daha iyi | `reports/backtests/2026-10-25_win_rotation_continuity/` |
| 2026-11-16 | Canlı varsayımla eğitilmiş gölge aday deftere eklendi; karar kuralı önceden sabitlendi | `reports/backtests/2026-11-16_win_live_roster_shadow/` |
| 2026-12-16 | Denetim: `ABS_DIFF` + `ROT_CONTINUITY_DIFF` çıkarılmış 9 özellikli set 11 özellikle aynı (fark anlamlı değil), sonraki sürüm için sadeleştirme adayı; benchmark üretim eğitimiyle hizalandı (iki takım satırı) | `reports/backtests/2026-12-16_win_feature_audit/` |

Reddedilen girdiler (yeniden denenmemeli):

- **`FG3_REGRESSION_DIFF`** (3'lük isabet regresyonu): 5 sezon log-loss `0.6078`, seçilen setten `+0.0013` kötü.
- **`SCORE_PRED_MARGIN`** (SCORE modelinin fark tahmini): Brier kazancı yok; WIN'i SCORE'a bağlıyor ve OOF satırı olmayan maçları düşürüyordu.
- **`NET_RTG_DIFF_LAST_10`** (ham net rating): çöp zamanı ayıklanmış sürümü beş sezonun hepsinde daha iyi.
- **Takım toplamı oyuncu projeksiyonları** (`TEAM_V3_PROJ_*`): oyuncu modeli örtüşen sonuçlarla eğitildiği için sızıntı; tarih güvenli OOF projeksiyon olmadan kullanılamaz.
- **Kalibrasyon katmanı** (sigmoid / izotonik) ve **LightGBM / L1 lojistik**: her eğitimde genişleyen katlarda kalibrasyonsuz lojistiğin gerisinde.

## 5. Train-Serve Paritesi

- Eğitim (`add_absence_columns`) ve canlı (`live_roster_metrics`, `src/features/roster_absence.py`) kadro özellikleri, aynı oyuncu durumlarıyla aynı sonucu verir: `tests/test_roster_absence.py::test_rotation_continuity_and_missing_mins_parity`, `test_add_absence_columns_rotation_antisymmetry`.
- Boş hücreler eğitimde ve serviste aynı şekilde modelin imputer'ıyla (eğitim ortalaması) doldurulur; serviste hiç kurulamayan özellik `NaN` olarak gelir. Yalnızca bir kadro sütunu veri setinde hiç yoksa eğitim onu `0` (kimse eksik değil) kabul eder.
- Walk-forward benchmark modeli üretim trainer'ı gibi her maçın iki takım satırıyla eğitir ve ev sahibi satırlarında puanlar.
