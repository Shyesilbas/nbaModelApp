# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-12-07T00:03:51Z
**Üretim Sürümü:** `v15`
**Defter:** 333 kayıt, 328 sonuçlanmış ve geçerli, 5 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-12-06

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 284 | 284 | saf Elo eşleşen |
| Doğruluk | %65.8 | %66.2 | saf Elo |
| Brier | 0.2145 | 0.2135 | saf Elo |
| ROC-AUC | 0.7206 | 0.7194 | saf Elo |
| Log-Loss | 0.6195 | - | |
| Ev sahibi kazanma oranı | %52.5 | - | |
| Toplam MAE | 15.66 | 15.24 | son-10 sayı (n=280) |
| Margin MAE | 10.99 | 11.17 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | +0.0010 | [-0.0085, +0.0107] | %40.5 | fark anlamlı değil (CI sıfırı kapsıyor) (n=284) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | +0.0012 | [-0.0309, +0.0307] | %50.6 | fark anlamlı değil (CI sıfırı kapsıyor) (n=284) |
| Toplam MAE vs son-10 | +0.41 | [-0.27, +1.13] | %11.8 | fark anlamlı değil (CI sıfırı kapsıyor) (n=280) |
| Margin MAE vs son-10 | -0.16 | [-0.66, +0.33] | %75.0 | fark anlamlı değil (CI sıfırı kapsıyor) (n=280) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 79 | %54.5 | %54.4 |
| 60-70% | 92 | %64.6 | %64.1 |
| 70-80% | 77 | %74.7 | %72.7 |
| 80-100% | 36 | %84.4 | %80.6 |

---

## 2. Sürüm ve Kaynak Bazında Döküm

| Sürüm / Kaynak | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |
|---|---:|---:|---:|---:|---:|---:|
| `v11/backfill` | 24 | %54.2 | 0.2360 | 0.2182 | 14.70 | 12.47 |
| `v11/live` | 12 | %50.0 | 0.2335 | 0.2227 | 14.25 | 13.13 |
| `v12/live` | 7 | %42.9 | 0.2934 | 0.2406 | 17.10 | 15.87 |
| `v15/backfill` | 1 | %100.0 | 0.2159 | 0.5863 | 18.40 | 13.80 |
| `v15/live` | 284 | %65.8 | 0.2145 | 0.2135 | 15.66 | 10.99 |
| **Tümü (karışık sürüm)** | 328 | %64.0 | 0.2185 | 0.2159 | 15.58 | 11.29 |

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
| 2026-11-30 | 32 | %65.6 | 0.2346 | 0.2521 | 16.17 | 9.08 |

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 131 | 0.2400 | 0.2404 | 0.2424 | -0.0004 [-0.0031, +0.0024] | -0.0024 [-0.0090, +0.0038] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

131 maç, oynaması beklenen ve oynayan 2506 oyuncu satırı. Oynaması beklenenlerin %90.4'i sahaya çıktı; sahaya çıkanların %98.3'i projeksiyon listesindeydi. Dakika MAE 4.94; ham model sayı MAE 5.180.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 2506 | 4.629 | 4.670 | -0.040 [-0.095, +0.018] | fark anlamlı değil (CI sıfırı kapsıyor) |
| REB | 2506 | 1.958 | 1.949 | +0.010 [-0.024, +0.050] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 2506 | 1.391 | 1.388 | +0.003 [-0.023, +0.029] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
