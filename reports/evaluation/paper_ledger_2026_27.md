# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-12-04T10:27:14Z
**Üretim Sürümü:** `v15`
**Defter:** 323 kayıt, 323 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-12-03

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 279 | 279 | saf Elo eşleşen |
| Doğruluk | %65.6 | %66.7 | saf Elo |
| Brier | 0.2149 | 0.2129 | saf Elo |
| ROC-AUC | 0.7187 | 0.7201 | saf Elo |
| Log-Loss | 0.6205 | - | |
| Ev sahibi kazanma oranı | %52.7 | - | |
| Toplam MAE | 15.61 | 15.19 | son-10 sayı (n=275) |
| Margin MAE | 11.03 | 11.21 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | +0.0021 | [-0.0080, +0.0123] | %32.8 | fark anlamlı değil (CI sıfırı kapsıyor) (n=279) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | -0.0014 | [-0.0350, +0.0290] | %43.8 | fark anlamlı değil (CI sıfırı kapsıyor) (n=279) |
| Toplam MAE vs son-10 | +0.41 | [-0.28, +1.10] | %12.1 | fark anlamlı değil (CI sıfırı kapsıyor) (n=275) |
| Margin MAE vs son-10 | -0.15 | [-0.65, +0.37] | %72.0 | fark anlamlı değil (CI sıfırı kapsıyor) (n=275) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 77 | %54.6 | %53.2 |
| 60-70% | 91 | %64.6 | %64.8 |
| 70-80% | 75 | %74.7 | %72.0 |
| 80-100% | 36 | %84.4 | %80.6 |

---

## 2. Sürüm ve Kaynak Bazında Döküm

| Sürüm / Kaynak | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |
|---|---:|---:|---:|---:|---:|---:|
| `v11/backfill` | 24 | %54.2 | 0.2360 | 0.2182 | 14.70 | 12.47 |
| `v11/live` | 12 | %50.0 | 0.2335 | 0.2227 | 14.25 | 13.13 |
| `v12/live` | 7 | %42.9 | 0.2934 | 0.2406 | 17.10 | 15.87 |
| `v15/backfill` | 1 | %100.0 | 0.2159 | 0.5863 | 18.40 | 13.80 |
| `v15/live` | 279 | %65.6 | 0.2149 | 0.2129 | 15.61 | 11.03 |
| **Tümü (karışık sürüm)** | 323 | %63.8 | 0.2189 | 0.2154 | 15.54 | 11.33 |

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
| 2026-11-30 | 27 | %63.0 | 0.2425 | 0.2523 | 15.80 | 9.16 |

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 126 | 0.2416 | 0.2423 | 0.2421 | -0.0007 [-0.0035, +0.0023] | -0.0004 [-0.0057, +0.0059] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

126 maç, oynaması beklenen ve oynayan 2409 oyuncu satırı. Oynaması beklenenlerin %90.3'i sahaya çıktı; sahaya çıkanların %98.3'i projeksiyon listesindeydi. Dakika MAE 4.92; ham model sayı MAE 5.185.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 2409 | 4.628 | 4.664 | -0.036 [-0.090, +0.021] | fark anlamlı değil (CI sıfırı kapsıyor) |
| REB | 2409 | 1.953 | 1.945 | +0.008 [-0.025, +0.050] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 2409 | 1.389 | 1.385 | +0.005 [-0.021, +0.031] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
