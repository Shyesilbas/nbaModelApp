# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-12-06T06:47:41Z
**Üretim Sürümü:** `v15`
**Defter:** 327 kayıt, 327 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-12-05

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 283 | 283 | saf Elo eşleşen |
| Doğruluk | %65.7 | %66.1 | saf Elo |
| Brier | 0.2151 | 0.2141 | saf Elo |
| ROC-AUC | 0.7191 | 0.7177 | saf Elo |
| Log-Loss | 0.6207 | - | |
| Ev sahibi kazanma oranı | %52.3 | - | |
| Toplam MAE | 15.70 | 15.29 | son-10 sayı (n=279) |
| Margin MAE | 11.02 | 11.19 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | +0.0010 | [-0.0092, +0.0106] | %42.0 | fark anlamlı değil (CI sıfırı kapsıyor) (n=283) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | +0.0014 | [-0.0296, +0.0298] | %51.9 | fark anlamlı değil (CI sıfırı kapsıyor) (n=283) |
| Toplam MAE vs son-10 | +0.40 | [-0.26, +1.10] | %12.0 | fark anlamlı değil (CI sıfırı kapsıyor) (n=279) |
| Margin MAE vs son-10 | -0.15 | [-0.63, +0.33] | %74.4 | fark anlamlı değil (CI sıfırı kapsıyor) (n=279) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 79 | %54.5 | %54.4 |
| 60-70% | 92 | %64.6 | %64.1 |
| 70-80% | 76 | %74.7 | %72.4 |
| 80-100% | 36 | %84.4 | %80.6 |

---

## 2. Sürüm ve Kaynak Bazında Döküm

| Sürüm / Kaynak | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |
|---|---:|---:|---:|---:|---:|---:|
| `v11/backfill` | 24 | %54.2 | 0.2360 | 0.2182 | 14.70 | 12.47 |
| `v11/live` | 12 | %50.0 | 0.2335 | 0.2227 | 14.25 | 13.13 |
| `v12/live` | 7 | %42.9 | 0.2934 | 0.2406 | 17.10 | 15.87 |
| `v15/backfill` | 1 | %100.0 | 0.2159 | 0.5863 | 18.40 | 13.80 |
| `v15/live` | 283 | %65.7 | 0.2151 | 0.2141 | 15.70 | 11.02 |
| **Tümü (karışık sürüm)** | 327 | %63.9 | 0.2190 | 0.2164 | 15.61 | 11.32 |

`backfill` kayıtları dondurulmuş çağrı değildir (maç tarihinden önceki verilerle sonradan üretildi, sakatlık raporu yok); güncel sürümün başarısı yalnızca `live` satırlarıyla ölçülür.

---

## 3. Haftalık Seyir (`v15` / live)

| Hafta | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |
|---|---:|---:|---:|---:|---:|---:|
| 2026-10-26 | 48 | %62.5 | 0.2100 | 0.2082 | 16.69 | 11.57 |
| 2026-11-02 | 54 | %74.1 | 0.1641 | 0.1723 | 13.11 | 10.55 |
| 2026-11-09 | 51 | %68.6 | 0.2058 | 0.1880 | 13.82 | 12.99 |
| 2026-11-16 | 51 | %66.7 | 0.2318 | 0.2353 | 17.60 | 9.96 |
| 2026-11-23 | 48 | %56.2 | 0.2534 | 0.2435 | 17.05 | 11.16 |
| 2026-11-30 | 31 | %64.5 | 0.2402 | 0.2585 | 16.55 | 9.27 |

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 130 | 0.2414 | 0.2418 | 0.2439 | -0.0004 [-0.0032, +0.0025] | -0.0025 [-0.0093, +0.0038] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

130 maç, oynaması beklenen ve oynayan 2487 oyuncu satırı. Oynaması beklenenlerin %90.4'i sahaya çıktı; sahaya çıkanların %98.3'i projeksiyon listesindeydi. Dakika MAE 4.95; ham model sayı MAE 5.183.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 2487 | 4.628 | 4.667 | -0.038 [-0.092, +0.020] | fark anlamlı değil (CI sıfırı kapsıyor) |
| REB | 2487 | 1.962 | 1.951 | +0.011 [-0.023, +0.051] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 2487 | 1.390 | 1.388 | +0.003 [-0.023, +0.028] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
