# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-12-14T05:06:39Z
**Üretim Sürümü:** `v15`
**Defter:** 367 kayıt, 367 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-12-13

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 323 | 323 | saf Elo eşleşen |
| Doğruluk | %64.4 | %65.0 | saf Elo |
| Brier | 0.2195 | 0.2201 | saf Elo |
| ROC-AUC | 0.7076 | 0.7049 | saf Elo |
| Log-Loss | 0.6304 | - | |
| Ev sahibi kazanma oranı | %51.4 | - | |
| Toplam MAE | 15.35 | 14.94 | son-10 sayı (n=319) |
| Margin MAE | 11.24 | 11.48 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | -0.0006 | [-0.0095, +0.0088] | %55.5 | fark anlamlı değil (CI sıfırı kapsıyor) (n=323) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | +0.0027 | [-0.0243, +0.0278] | %55.9 | fark anlamlı değil (CI sıfırı kapsıyor) (n=323) |
| Toplam MAE vs son-10 | +0.39 | [-0.21, +1.04] | %9.3 | fark anlamlı değil (CI sıfırı kapsıyor) (n=319) |
| Margin MAE vs son-10 | -0.22 | [-0.68, +0.26] | %81.7 | fark anlamlı değil (CI sıfırı kapsıyor) (n=319) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 96 | %54.5 | %52.1 |
| 60-70% | 103 | %64.5 | %65.0 |
| 70-80% | 87 | %74.9 | %70.1 |
| 80-100% | 37 | %84.4 | %81.1 |

### Skor farkı bantları (skor modelinin öne koyduğu taraf = favori)

Handikap çizgisi tahmin edilen farkın tam sayı kısmı + 0.5'tir ve rakibe verilir (113-111 tahmini rakibe +2.5 verir). Çizgi tutar: favori çizginin altında kazanır ya da kaybeder. İkisi birden: favori kazanır ve çizgi tutar. Yakınlık: gerçek fark tahmine 3 / 6 sayı içinde düştü; son-10 baseline aynı maçlarda.

| Tahmin edilen fark | Maç | Ort. tahmin | Ort. gerçek | Favori kazandı (beklenen) | Çizgi tuttu (beklenen) | İkisi birden (beklenen) | ±3 model / son-10 | ±6 model / son-10 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 0-3 | 97 | 1.5 | +0.2 | %54.6 (%54.3) | %48.4 (%50.0) | %3.1 (%4.3) | %13.4 / %11.6 | %33.0 / %26.3 |
| 3-6 | 91 | 4.4 | +4.6 | %62.6 (%62.6) | %45.1 (%50.3) | %7.7 (%12.9) | %23.1 / %14.3 | %33.0 / %33.0 |
| 6-10 | 90 | 7.9 | +5.7 | %68.9 (%71.9) | %54.4 (%50.1) | %23.3 (%21.9) | %21.1 / %17.1 | %45.6 / %31.8 |
| 10+ | 45 | 12.9 | +11.4 | %82.2 (%82.5) | %60.0 (%50.2) | %42.2 (%32.7) | %15.6 / %13.3 | %37.8 / %40.0 |
| **Tümü** | 323 | 5.7 | +4.5 | %64.7 (%65.5) | %50.8 (%50.1) | %15.5 (%15.6) | %18.6 / %14.1 | %37.1 / %31.7 |

±3 içinde kalma, model - son-10 (pozitif = model daha sık yakın): +4.1 puan [+0.0, +8.3] (n=319); fark anlamlı değil (CI sıfırı kapsıyor).
±6 içinde kalma, model - son-10 (pozitif = model daha sık yakın): +5.3 puan [+1.0, +9.4] (n=319); model daha iyi (CI sıfırın üstünde).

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
| `v15/live` | 323 | %64.4 | 0.2195 | 0.2201 | 15.35 | 11.24 |
| **Tümü (karışık sürüm)** | 367 | %62.9 | 0.2224 | 0.2214 | 15.31 | 11.48 |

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

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 170 | 0.2448 | 0.2439 | 0.2482 | +0.0009 [-0.0020, +0.0039] | -0.0034 [-0.0089, +0.0018] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

170 maç, oynaması beklenen ve oynayan 3267 oyuncu satırı. Oynaması beklenenlerin %90.6'i sahaya çıktı; sahaya çıkanların %98.2'i projeksiyon listesindeydi. Dakika MAE 4.87; ham model sayı MAE 5.090.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 3267 | 4.609 | 4.665 | -0.056 [-0.107, -0.004] | model daha iyi (CI sıfırın altında) |
| REB | 3267 | 1.925 | 1.927 | -0.003 [-0.031, +0.028] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 3267 | 1.383 | 1.394 | -0.011 [-0.036, +0.015] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
