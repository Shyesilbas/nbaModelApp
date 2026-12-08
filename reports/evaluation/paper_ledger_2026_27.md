# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-12-08T06:47:50Z
**Üretim Sürümü:** `v15`
**Defter:** 338 kayıt, 338 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-12-07

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 294 | 294 | saf Elo eşleşen |
| Doğruluk | %65.0 | %66.0 | saf Elo |
| Brier | 0.2159 | 0.2153 | saf Elo |
| ROC-AUC | 0.7169 | 0.7154 | saf Elo |
| Log-Loss | 0.6223 | - | |
| Ev sahibi kazanma oranı | %52.4 | - | |
| Toplam MAE | 15.57 | 15.11 | son-10 sayı (n=290) |
| Margin MAE | 11.05 | 11.27 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | +0.0006 | [-0.0086, +0.0105] | %45.1 | fark anlamlı değil (CI sıfırı kapsıyor) (n=294) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | +0.0015 | [-0.0311, +0.0288] | %51.2 | fark anlamlı değil (CI sıfırı kapsıyor) (n=294) |
| Toplam MAE vs son-10 | +0.45 | [-0.18, +1.12] | %8.6 | fark anlamlı değil (CI sıfırı kapsıyor) (n=290) |
| Margin MAE vs son-10 | -0.20 | [-0.68, +0.29] | %79.7 | fark anlamlı değil (CI sıfırı kapsıyor) (n=290) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 85 | %54.4 | %51.8 |
| 60-70% | 94 | %64.6 | %64.9 |
| 70-80% | 78 | %74.8 | %71.8 |
| 80-100% | 37 | %84.4 | %81.1 |

---

## 2. Sürüm ve Kaynak Bazında Döküm

| Sürüm / Kaynak | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |
|---|---:|---:|---:|---:|---:|---:|
| `v11/backfill` | 24 | %54.2 | 0.2360 | 0.2182 | 14.70 | 12.47 |
| `v11/live` | 12 | %50.0 | 0.2335 | 0.2227 | 14.25 | 13.13 |
| `v12/live` | 7 | %42.9 | 0.2934 | 0.2406 | 17.10 | 15.87 |
| `v15/backfill` | 1 | %100.0 | 0.2159 | 0.5863 | 18.40 | 13.80 |
| `v15/live` | 294 | %65.0 | 0.2159 | 0.2153 | 15.57 | 11.05 |
| **Tümü (karışık sürüm)** | 338 | %63.3 | 0.2195 | 0.2174 | 15.50 | 11.33 |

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
| 2026-11-30 | 38 | %63.2 | 0.2368 | 0.2508 | 15.31 | 9.29 |
| 2026-12-07 | 4 | %25.0 | 0.2623 | 0.2972 | 16.35 | 16.15 |

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 141 | 0.2417 | 0.2414 | 0.2440 | +0.0003 [-0.0024, +0.0034] | -0.0023 [-0.0090, +0.0036] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

141 maç, oynaması beklenen ve oynayan 2704 oyuncu satırı. Oynaması beklenenlerin %90.5'i sahaya çıktı; sahaya çıkanların %98.2'i projeksiyon listesindeydi. Dakika MAE 4.95; ham model sayı MAE 5.161.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 2704 | 4.635 | 4.678 | -0.044 [-0.100, +0.017] | fark anlamlı değil (CI sıfırı kapsıyor) |
| REB | 2704 | 1.941 | 1.934 | +0.007 [-0.025, +0.045] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 2704 | 1.388 | 1.390 | -0.002 [-0.026, +0.024] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
