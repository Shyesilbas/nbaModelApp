# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-12-16T12:09:09Z
**Üretim Sürümü:** `v15`
**Defter:** 380 kayıt, 380 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-12-15

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 336 | 336 | saf Elo eşleşen |
| Doğruluk | %65.2 | %64.9 | saf Elo |
| Brier | 0.2182 | 0.2200 | saf Elo |
| ROC-AUC | 0.7110 | 0.7050 | saf Elo |
| Log-Loss | 0.6277 | - | |
| Ev sahibi kazanma oranı | %51.5 | - | |
| Toplam MAE | 15.23 | 14.85 | son-10 sayı (n=332) |
| Margin MAE | 11.16 | 11.45 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | -0.0018 | [-0.0105, +0.0077] | %66.0 | fark anlamlı değil (CI sıfırı kapsıyor) (n=336) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | +0.0059 | [-0.0228, +0.0304] | %65.9 | fark anlamlı değil (CI sıfırı kapsıyor) (n=336) |
| Toplam MAE vs son-10 | +0.37 | [-0.17, +0.93] | %9.8 | fark anlamlı değil (CI sıfırı kapsıyor) (n=332) |
| Margin MAE vs son-10 | -0.27 | [-0.72, +0.19] | %88.9 | fark anlamlı değil (CI sıfırı kapsıyor) (n=332) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 102 | %54.5 | %53.9 |
| 60-70% | 104 | %64.5 | %65.4 |
| 70-80% | 93 | %74.9 | %71.0 |
| 80-100% | 37 | %84.4 | %81.1 |

### Skor farkı bantları (skor modelinin öne koyduğu taraf = favori)

Handikap çizgisi tahmin edilen farkın tam sayı kısmı + 0.5'tir ve rakibe verilir (113-111 tahmini rakibe +2.5 verir). Çizgi tutar: favori çizginin altında kazanır ya da kaybeder. İkisi birden: favori kazanır ve çizgi tutar. Yakınlık: gerçek fark tahmine 3 / 6 sayı içinde düştü; son-10 baseline aynı maçlarda.

| Tahmin edilen fark | Maç | Ort. tahmin | Ort. gerçek | Favori kazandı (beklenen) | Çizgi tuttu (beklenen) | İkisi birden (beklenen) | ±3 model / son-10 | ±6 model / son-10 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 0-3 | 102 | 1.5 | +0.3 | %55.9 (%54.3) | %47.1 (%50.0) | %2.9 (%4.3) | %12.8 / %12.0 | %32.4 / %26.0 |
| 3-6 | 93 | 4.4 | +4.6 | %63.4 (%62.6) | %45.2 (%50.3) | %8.6 (%12.8) | %24.7 / %14.0 | %34.4 / %33.3 |
| 6-10 | 96 | 7.9 | +6.0 | %69.8 (%71.9) | %55.2 (%50.1) | %25.0 (%21.9) | %22.9 / %17.0 | %46.9 / %34.0 |
| 10+ | 45 | 12.9 | +11.4 | %82.2 (%82.5) | %60.0 (%50.2) | %42.2 (%32.7) | %15.6 / %13.3 | %37.8 / %40.0 |
| **Tümü** | 336 | 5.6 | +4.6 | %65.5 (%65.4) | %50.6 (%50.1) | %16.1 (%15.5) | %19.4 / %14.2 | %37.8 / %32.2 |

±3 içinde kalma, model - son-10 (pozitif = model daha sık yakın): +4.8 puan [+0.7, +8.9] (n=332); model daha iyi (CI sıfırın üstünde).
±6 içinde kalma, model - son-10 (pozitif = model daha sık yakın): +5.4 puan [+1.3, +9.4] (n=332); model daha iyi (CI sıfırın üstünde).

Beklenen oranlar, hataların geçmiş sezonlardaki gibi dağıldığı varsayımıyla hesaplanır (walk-forward margin MAE'den standart sapma 13.6 sayı, normal dağılım); kalibrasyon tablosundaki ortalama güvenin karşılığıdır.

Çizgi modelin kendi tahmininden geldiği için sapmasız bir modelde 'çizgi tuttu' %50 civarındadır; belirgin sapma, modelin o banttaki farkları abarttığını (yüksek) ya da küçümsediğini (düşük) gösterir.

---

## 2. Sürüm ve Kaynak Bazında Döküm

| Sürüm / Kaynak | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |
|---|---:|---:|---:|---:|---:|---:|
| `v11/backfill` | 24 | %54.2 | 0.2360 | 0.2182 | 14.70 | 12.47 |
| `v11/live` | 12 | %50.0 | 0.2335 | 0.2227 | 14.25 | 13.13 |
| `v12/live` | 7 | %42.9 | 0.2934 | 0.2406 | 17.10 | 15.87 |
| `v15/backfill` | 1 | %100.0 | 0.2159 | 0.5863 | 18.40 | 13.80 |
| `v15/live` | 336 | %65.2 | 0.2182 | 0.2200 | 15.23 | 11.16 |
| **Tümü (karışık sürüm)** | 380 | %63.7 | 0.2211 | 0.2213 | 15.21 | 11.40 |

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
| 2026-12-07 | 33 | %54.5 | 0.2570 | 0.2722 | 13.50 | 13.53 |
| 2026-12-14 | 13 | %84.6 | 0.1844 | 0.2173 | 12.40 | 9.26 |

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 183 | 0.2402 | 0.2397 | 0.2460 | +0.0005 [-0.0025, +0.0035] | -0.0059 [-0.0126, +0.0003] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

183 maç, oynaması beklenen ve oynayan 3518 oyuncu satırı. Oynaması beklenenlerin %90.7'i sahaya çıktı; sahaya çıkanların %98.3'i projeksiyon listesindeydi. Dakika MAE 4.84; ham model sayı MAE 5.075.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 3518 | 4.605 | 4.673 | -0.068 [-0.119, -0.011] | model daha iyi (CI sıfırın altında) |
| REB | 3518 | 1.919 | 1.921 | -0.003 [-0.029, +0.028] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 3518 | 1.383 | 1.395 | -0.012 [-0.035, +0.012] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
