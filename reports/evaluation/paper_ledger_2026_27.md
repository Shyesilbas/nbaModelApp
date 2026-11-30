# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-11-30T06:47:49Z
**Üretim Sürümü:** `v15`
**Defter:** 296 kayıt, 296 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-11-29

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 252 | 252 | saf Elo eşleşen |
| Doğruluk | %65.9 | %66.7 | saf Elo |
| Brier | 0.2120 | 0.2086 | saf Elo |
| ROC-AUC | 0.7282 | 0.7321 | saf Elo |
| Log-Loss | 0.6133 | - | |
| Ev sahibi kazanma oranı | %52.4 | - | |
| Toplam MAE | 15.59 | 15.20 | son-10 sayı (n=248) |
| Margin MAE | 11.23 | 11.49 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | +0.0034 | [-0.0069, +0.0146] | %28.4 | fark anlamlı değil (CI sıfırı kapsıyor) (n=252) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | -0.0039 | [-0.0406, +0.0274] | %39.4 | fark anlamlı değil (CI sıfırı kapsıyor) (n=252) |
| Toplam MAE vs son-10 | +0.38 | [-0.24, +1.05] | %11.8 | fark anlamlı değil (CI sıfırı kapsıyor) (n=248) |
| Margin MAE vs son-10 | -0.23 | [-0.75, +0.36] | %78.8 | fark anlamlı değil (CI sıfırı kapsıyor) (n=248) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 71 | %54.5 | %53.5 |
| 60-70% | 79 | %64.5 | %64.6 |
| 70-80% | 69 | %74.6 | %71.0 |
| 80-100% | 33 | %84.4 | %84.9 |

---

## 2. Sürüm ve Kaynak Bazında Döküm

| Sürüm / Kaynak | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |
|---|---:|---:|---:|---:|---:|---:|
| `v11/backfill` | 24 | %54.2 | 0.2360 | 0.2182 | 14.70 | 12.47 |
| `v11/live` | 12 | %50.0 | 0.2335 | 0.2227 | 14.25 | 13.13 |
| `v12/live` | 7 | %42.9 | 0.2934 | 0.2406 | 17.10 | 15.87 |
| `v15/backfill` | 1 | %100.0 | 0.2159 | 0.5863 | 18.40 | 13.80 |
| `v15/live` | 252 | %65.9 | 0.2120 | 0.2086 | 15.59 | 11.23 |
| **Tümü (karışık sürüm)** | 296 | %63.8 | 0.2167 | 0.2120 | 15.51 | 11.53 |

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

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 99 | 0.2417 | 0.2423 | 0.2393 | -0.0006 [-0.0042, +0.0031] | +0.0024 [-0.0036, +0.0091] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

99 maç, oynaması beklenen ve oynayan 1909 oyuncu satırı. Oynaması beklenenlerin %90.8'i sahaya çıktı; sahaya çıkanların %98.6'i projeksiyon listesindeydi. Dakika MAE 4.87; ham model sayı MAE 5.085.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 1909 | 4.580 | 4.631 | -0.051 [-0.106, +0.006] | fark anlamlı değil (CI sıfırı kapsıyor) |
| REB | 1909 | 1.926 | 1.930 | -0.004 [-0.037, +0.034] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 1909 | 1.394 | 1.390 | +0.004 [-0.028, +0.039] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
