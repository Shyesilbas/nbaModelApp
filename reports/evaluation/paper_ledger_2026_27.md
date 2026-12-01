# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-12-01T06:47:38Z
**Üretim Sürümü:** `v15`
**Defter:** 303 kayıt, 303 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-11-30

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 259 | 259 | saf Elo eşleşen |
| Doğruluk | %66.0 | %67.2 | saf Elo |
| Brier | 0.2126 | 0.2095 | saf Elo |
| ROC-AUC | 0.7265 | 0.7296 | saf Elo |
| Log-Loss | 0.6152 | - | |
| Ev sahibi kazanma oranı | %52.5 | - | |
| Toplam MAE | 15.45 | 15.20 | son-10 sayı (n=255) |
| Margin MAE | 11.19 | 11.46 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | +0.0031 | [-0.0075, +0.0135] | %26.2 | fark anlamlı değil (CI sıfırı kapsıyor) (n=259) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | -0.0031 | [-0.0355, +0.0303] | %38.6 | fark anlamlı değil (CI sıfırı kapsıyor) (n=259) |
| Toplam MAE vs son-10 | +0.24 | [-0.44, +0.92] | %25.6 | fark anlamlı değil (CI sıfırı kapsıyor) (n=255) |
| Margin MAE vs son-10 | -0.24 | [-0.76, +0.35] | %80.6 | fark anlamlı değil (CI sıfırı kapsıyor) (n=255) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 73 | %54.6 | %53.4 |
| 60-70% | 82 | %64.4 | %65.8 |
| 70-80% | 70 | %74.7 | %71.4 |
| 80-100% | 34 | %84.3 | %82.3 |

---

## 2. Sürüm ve Kaynak Bazında Döküm

| Sürüm / Kaynak | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |
|---|---:|---:|---:|---:|---:|---:|
| `v11/backfill` | 24 | %54.2 | 0.2360 | 0.2182 | 14.70 | 12.47 |
| `v11/live` | 12 | %50.0 | 0.2335 | 0.2227 | 14.25 | 13.13 |
| `v12/live` | 7 | %42.9 | 0.2934 | 0.2406 | 17.10 | 15.87 |
| `v15/backfill` | 1 | %100.0 | 0.2159 | 0.5863 | 18.40 | 13.80 |
| `v15/live` | 259 | %66.0 | 0.2126 | 0.2095 | 15.45 | 11.19 |
| **Tümü (karışık sürüm)** | 303 | %64.0 | 0.2172 | 0.2127 | 15.39 | 11.49 |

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
| 2026-11-30 | 7 | %71.4 | 0.2359 | 0.2418 | 10.40 | 9.74 |

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 106 | 0.2414 | 0.2419 | 0.2395 | -0.0005 [-0.0039, +0.0026] | +0.0019 [-0.0037, +0.0084] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

106 maç, oynaması beklenen ve oynayan 2036 oyuncu satırı. Oynaması beklenenlerin %90.7'i sahaya çıktı; sahaya çıkanların %98.5'i projeksiyon listesindeydi. Dakika MAE 4.92; ham model sayı MAE 5.148.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 2036 | 4.595 | 4.647 | -0.052 [-0.103, +0.002] | fark anlamlı değil (CI sıfırı kapsıyor) |
| REB | 2036 | 1.941 | 1.931 | +0.010 [-0.029, +0.059] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 2036 | 1.400 | 1.395 | +0.005 [-0.026, +0.037] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
