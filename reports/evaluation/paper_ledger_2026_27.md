# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-12-02T06:47:45Z
**Üretim Sürümü:** `v15`
**Defter:** 311 kayıt, 311 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-12-01

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 267 | 267 | saf Elo eşleşen |
| Doğruluk | %65.2 | %66.3 | saf Elo |
| Brier | 0.2163 | 0.2137 | saf Elo |
| ROC-AUC | 0.7153 | 0.7172 | saf Elo |
| Log-Loss | 0.6230 | - | |
| Ev sahibi kazanma oranı | %52.4 | - | |
| Toplam MAE | 15.47 | 15.19 | son-10 sayı (n=263) |
| Margin MAE | 11.16 | 11.37 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | +0.0026 | [-0.0073, +0.0129] | %31.0 | fark anlamlı değil (CI sıfırı kapsıyor) (n=267) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | -0.0018 | [-0.0367, +0.0283] | %43.7 | fark anlamlı değil (CI sıfırı kapsıyor) (n=267) |
| Toplam MAE vs son-10 | +0.27 | [-0.36, +0.93] | %22.1 | fark anlamlı değil (CI sıfırı kapsıyor) (n=263) |
| Margin MAE vs son-10 | -0.19 | [-0.68, +0.34] | %75.6 | fark anlamlı değil (CI sıfırı kapsıyor) (n=263) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 75 | %54.6 | %53.3 |
| 60-70% | 87 | %64.5 | %64.4 |
| 70-80% | 71 | %74.7 | %70.4 |
| 80-100% | 34 | %84.3 | %82.3 |

---

## 2. Sürüm ve Kaynak Bazında Döküm

| Sürüm / Kaynak | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |
|---|---:|---:|---:|---:|---:|---:|
| `v11/backfill` | 24 | %54.2 | 0.2360 | 0.2182 | 14.70 | 12.47 |
| `v11/live` | 12 | %50.0 | 0.2335 | 0.2227 | 14.25 | 13.13 |
| `v12/live` | 7 | %42.9 | 0.2934 | 0.2406 | 17.10 | 15.87 |
| `v15/backfill` | 1 | %100.0 | 0.2159 | 0.5863 | 18.40 | 13.80 |
| `v15/live` | 267 | %65.2 | 0.2163 | 0.2137 | 15.47 | 11.16 |
| **Tümü (karışık sürüm)** | 311 | %63.3 | 0.2202 | 0.2162 | 15.41 | 11.45 |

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
| 2026-11-30 | 15 | %53.3 | 0.2887 | 0.2980 | 13.39 | 9.87 |

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 114 | 0.2477 | 0.2484 | 0.2470 | -0.0007 [-0.0039, +0.0025] | +0.0007 [-0.0049, +0.0073] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

114 maç, oynaması beklenen ve oynayan 2184 oyuncu satırı. Oynaması beklenenlerin %90.4'i sahaya çıktı; sahaya çıkanların %98.5'i projeksiyon listesindeydi. Dakika MAE 4.89; ham model sayı MAE 5.133.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 2184 | 4.594 | 4.649 | -0.055 [-0.101, -0.007] | model daha iyi (CI sıfırın altında) |
| REB | 2184 | 1.933 | 1.921 | +0.011 [-0.026, +0.057] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 2184 | 1.402 | 1.396 | +0.005 [-0.022, +0.035] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
