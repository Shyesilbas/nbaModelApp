# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-12-15T06:06:39Z
**Üretim Sürümü:** `v15`
**Defter:** 378 kayıt, 378 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-12-14

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 334 | 334 | saf Elo eşleşen |
| Doğruluk | %65.0 | %65.0 | saf Elo |
| Brier | 0.2185 | 0.2200 | saf Elo |
| ROC-AUC | 0.7091 | 0.7040 | saf Elo |
| Log-Loss | 0.6283 | - | |
| Ev sahibi kazanma oranı | %51.8 | - | |
| Toplam MAE | 15.31 | 14.93 | son-10 sayı (n=330) |
| Margin MAE | 11.21 | 11.47 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | -0.0016 | [-0.0102, +0.0076] | %63.3 | fark anlamlı değil (CI sıfırı kapsıyor) (n=334) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | +0.0051 | [-0.0220, +0.0293] | %63.3 | fark anlamlı değil (CI sıfırı kapsıyor) (n=334) |
| Toplam MAE vs son-10 | +0.36 | [-0.22, +1.01] | %11.1 | fark anlamlı değil (CI sıfırı kapsıyor) (n=330) |
| Margin MAE vs son-10 | -0.25 | [-0.70, +0.19] | %86.5 | fark anlamlı değil (CI sıfırı kapsıyor) (n=330) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 101 | %54.5 | %53.5 |
| 60-70% | 103 | %64.5 | %65.0 |
| 70-80% | 93 | %74.9 | %71.0 |
| 80-100% | 37 | %84.4 | %81.1 |

### Skor farkı bantları (skor modelinin öne koyduğu taraf = favori)

Handikap çizgisi tahmin edilen farkın tam sayı kısmı + 0.5'tir ve rakibe verilir (113-111 tahmini rakibe +2.5 verir). Çizgi tutar: favori çizginin altında kazanır ya da kaybeder. İkisi birden: favori kazanır ve çizgi tutar. Yakınlık: gerçek fark tahmine 3 / 6 sayı içinde düştü; son-10 baseline aynı maçlarda.

| Tahmin edilen fark | Maç | Ort. tahmin | Ort. gerçek | Favori kazandı (beklenen) | Çizgi tuttu (beklenen) | İkisi birden (beklenen) | ±3 model / son-10 | ±6 model / son-10 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 0-3 | 101 | 1.5 | +0.3 | %55.5 (%54.3) | %47.5 (%50.0) | %3.0 (%4.3) | %12.9 / %12.1 | %32.7 / %26.3 |
| 3-6 | 92 | 4.4 | +4.6 | %63.0 (%62.6) | %44.6 (%50.3) | %7.6 (%12.8) | %23.9 / %14.1 | %33.7 / %32.6 |
| 6-10 | 96 | 7.9 | +6.0 | %69.8 (%71.9) | %55.2 (%50.1) | %25.0 (%21.9) | %22.9 / %17.0 | %46.9 / %34.0 |
| 10+ | 45 | 12.9 | +11.4 | %82.2 (%82.5) | %60.0 (%50.2) | %42.2 (%32.7) | %15.6 / %13.3 | %37.8 / %40.0 |
| **Tümü** | 334 | 5.7 | +4.6 | %65.3 (%65.4) | %50.6 (%50.1) | %15.9 (%15.6) | %19.2 / %14.2 | %37.7 / %32.1 |

±3 içinde kalma, model - son-10 (pozitif = model daha sık yakın): +4.5 puan [+0.6, +8.5] (n=330); model daha iyi (CI sıfırın üstünde).
±6 içinde kalma, model - son-10 (pozitif = model daha sık yakın): +5.5 puan [+1.6, +9.6] (n=330); model daha iyi (CI sıfırın üstünde).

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
| `v15/live` | 334 | %65.0 | 0.2185 | 0.2200 | 15.31 | 11.21 |
| **Tümü (karışık sürüm)** | 378 | %63.5 | 0.2214 | 0.2214 | 15.28 | 11.44 |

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
| 2026-12-14 | 11 | %81.8 | 0.1874 | 0.2184 | 14.14 | 10.21 |

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 181 | 0.2407 | 0.2405 | 0.2464 | +0.0003 [-0.0026, +0.0033] | -0.0057 [-0.0132, +0.0005] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

181 maç, oynaması beklenen ve oynayan 3479 oyuncu satırı. Oynaması beklenenlerin %90.7'i sahaya çıktı; sahaya çıkanların %98.3'i projeksiyon listesindeydi. Dakika MAE 4.84; ham model sayı MAE 5.088.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 3479 | 4.620 | 4.689 | -0.069 [-0.118, -0.015] | model daha iyi (CI sıfırın altında) |
| REB | 3479 | 1.920 | 1.924 | -0.004 [-0.030, +0.030] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 3479 | 1.383 | 1.395 | -0.012 [-0.035, +0.012] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
