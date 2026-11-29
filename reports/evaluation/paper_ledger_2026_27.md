# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-11-29T06:47:49Z
**Üretim Sürümü:** `v15`
**Defter:** 286 kayıt, 286 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-11-28

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 242 | 242 | saf Elo eşleşen |
| Doğruluk | %66.1 | %67.4 | saf Elo |
| Brier | 0.2103 | 0.2068 | saf Elo |
| ROC-AUC | 0.7332 | 0.7378 | saf Elo |
| Log-Loss | 0.6097 | - | |
| Ev sahibi kazanma oranı | %52.5 | - | |
| Toplam MAE | 15.75 | 15.31 | son-10 sayı (n=238) |
| Margin MAE | 11.22 | 11.50 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | +0.0034 | [-0.0077, +0.0150] | %29.2 | fark anlamlı değil (CI sıfırı kapsıyor) (n=242) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | -0.0045 | [-0.0424, +0.0299] | %39.3 | fark anlamlı değil (CI sıfırı kapsıyor) (n=242) |
| Toplam MAE vs son-10 | +0.43 | [-0.16, +1.10] | %8.9 | fark anlamlı değil (CI sıfırı kapsıyor) (n=238) |
| Margin MAE vs son-10 | -0.26 | [-0.80, +0.33] | %81.8 | fark anlamlı değil (CI sıfırı kapsıyor) (n=238) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 68 | %54.4 | %52.9 |
| 60-70% | 75 | %64.5 | %65.3 |
| 70-80% | 67 | %74.7 | %71.6 |
| 80-100% | 32 | %84.5 | %84.4 |

---

## 2. Sürüm ve Kaynak Bazında Döküm

| Sürüm / Kaynak | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |
|---|---:|---:|---:|---:|---:|---:|
| `v11/backfill` | 24 | %54.2 | 0.2360 | 0.2182 | 14.70 | 12.47 |
| `v11/live` | 12 | %50.0 | 0.2335 | 0.2227 | 14.25 | 13.13 |
| `v12/live` | 7 | %42.9 | 0.2934 | 0.2406 | 17.10 | 15.87 |
| `v15/backfill` | 1 | %100.0 | 0.2159 | 0.5863 | 18.40 | 13.80 |
| `v15/live` | 242 | %66.1 | 0.2103 | 0.2068 | 15.75 | 11.22 |
| **Tümü (karışık sürüm)** | 286 | %64.0 | 0.2154 | 0.2106 | 15.64 | 11.53 |

`backfill` kayıtları dondurulmuş çağrı değildir (maç tarihinden önceki verilerle sonradan üretildi, sakatlık raporu yok); güncel sürümün başarısı yalnızca `live` satırlarıyla ölçülür.

---

## 3. Haftalık Seyir (`v15` / live)

| Hafta | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |
|---|---:|---:|---:|---:|---:|---:|
| 2026-10-26 | 48 | %62.5 | 0.2100 | 0.2082 | 16.69 | 11.57 |
| 2026-11-02 | 54 | %74.1 | 0.1641 | 0.1723 | 13.11 | 10.55 |
| 2026-11-09 | 51 | %68.6 | 0.2058 | 0.1880 | 13.82 | 12.99 |
| 2026-11-16 | 51 | %66.7 | 0.2318 | 0.2353 | 17.60 | 9.96 |
| 2026-11-23 | 38 | %55.3 | 0.2533 | 0.2411 | 18.44 | 11.06 |

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 89 | 0.2396 | 0.2410 | 0.2378 | -0.0014 [-0.0050, +0.0023] | +0.0018 [-0.0048, +0.0093] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

89 maç, oynaması beklenen ve oynayan 1715 oyuncu satırı. Oynaması beklenenlerin %90.7'i sahaya çıktı; sahaya çıkanların %98.5'i projeksiyon listesindeydi. Dakika MAE 4.94; ham model sayı MAE 5.128.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 1715 | 4.580 | 4.630 | -0.050 [-0.111, +0.014] | fark anlamlı değil (CI sıfırı kapsıyor) |
| REB | 1715 | 1.941 | 1.944 | -0.003 [-0.037, +0.039] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 1715 | 1.398 | 1.394 | +0.004 [-0.030, +0.041] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
