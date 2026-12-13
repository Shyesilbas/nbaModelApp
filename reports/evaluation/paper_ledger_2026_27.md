# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-12-13T06:06:39Z
**Üretim Sürümü:** `v15`
**Defter:** 361 kayıt, 361 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-12-12

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 317 | 317 | saf Elo eşleşen |
| Doğruluk | %64.3 | %65.0 | saf Elo |
| Brier | 0.2192 | 0.2199 | saf Elo |
| ROC-AUC | 0.7092 | 0.7067 | saf Elo |
| Log-Loss | 0.6297 | - | |
| Ev sahibi kazanma oranı | %51.1 | - | |
| Toplam MAE | 15.54 | 15.11 | son-10 sayı (n=313) |
| Margin MAE | 11.29 | 11.53 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | -0.0006 | [-0.0095, +0.0083] | %56.5 | fark anlamlı değil (CI sıfırı kapsıyor) (n=317) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | +0.0026 | [-0.0247, +0.0298] | %57.5 | fark anlamlı değil (CI sıfırı kapsıyor) (n=317) |
| Toplam MAE vs son-10 | +0.42 | [-0.16, +1.09] | %7.4 | fark anlamlı değil (CI sıfırı kapsıyor) (n=313) |
| Margin MAE vs son-10 | -0.22 | [-0.67, +0.26] | %81.1 | fark anlamlı değil (CI sıfırı kapsıyor) (n=313) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 95 | %54.4 | %51.6 |
| 60-70% | 101 | %64.5 | %65.3 |
| 70-80% | 84 | %74.8 | %70.2 |
| 80-100% | 37 | %84.4 | %81.1 |

### Skor farkı bantları (skor modelinin öne koyduğu taraf = favori)

Handikap çizgisi tahmin edilen farkın tam sayı kısmı + 0.5'tir ve rakibe verilir (113-111 tahmini rakibe +2.5 verir). Çizgi tutar: favori çizginin altında kazanır ya da kaybeder. İkisi birden: favori kazanır ve çizgi tutar. Yakınlık: gerçek fark tahmine 3 / 6 sayı içinde düştü; son-10 baseline aynı maçlarda.

| Tahmin edilen fark | Maç | Ort. tahmin | Ort. gerçek | Favori kazandı (beklenen) | Çizgi tuttu (beklenen) | İkisi birden (beklenen) | ±3 model / son-10 | ±6 model / son-10 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 0-3 | 96 | 1.5 | +0.1 | %54.2 (%54.3) | %49.0 (%50.0) | %3.1 (%4.3) | %13.5 / %11.7 | %33.3 / %26.6 |
| 3-6 | 89 | 4.4 | +4.8 | %62.9 (%62.6) | %44.9 (%50.3) | %7.9 (%12.9) | %22.5 / %14.6 | %32.6 / %33.7 |
| 6-10 | 87 | 7.9 | +5.8 | %69.0 (%71.8) | %54.0 (%50.1) | %23.0 (%21.9) | %20.7 / %17.6 | %44.8 / %31.8 |
| 10+ | 45 | 12.9 | +11.4 | %82.2 (%82.5) | %60.0 (%50.2) | %42.2 (%32.7) | %15.6 / %13.3 | %37.8 / %40.0 |
| **Tümü** | 317 | 5.7 | +4.6 | %64.7 (%65.4) | %50.8 (%50.1) | %15.5 (%15.6) | %18.3 / %14.4 | %36.9 / %31.9 |

±3 içinde kalma, model - son-10 (pozitif = model daha sık yakın): +3.5 puan [-0.3, +7.6] (n=313); fark anlamlı değil (CI sıfırı kapsıyor).
±6 içinde kalma, model - son-10 (pozitif = model daha sık yakın): +4.8 puan [+0.3, +8.9] (n=313); model daha iyi (CI sıfırın üstünde).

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
| `v15/live` | 317 | %64.3 | 0.2192 | 0.2199 | 15.54 | 11.29 |
| **Tümü (karışık sürüm)** | 361 | %62.9 | 0.2222 | 0.2213 | 15.48 | 11.52 |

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
| 2026-12-07 | 27 | %51.8 | 0.2621 | 0.2812 | 15.41 | 14.60 |

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 164 | 0.2453 | 0.2443 | 0.2489 | +0.0011 [-0.0019, +0.0040] | -0.0035 [-0.0096, +0.0019] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

164 maç, oynaması beklenen ve oynayan 3149 oyuncu satırı. Oynaması beklenenlerin %90.5'i sahaya çıktı; sahaya çıkanların %98.1'i projeksiyon listesindeydi. Dakika MAE 4.87; ham model sayı MAE 5.098.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 3149 | 4.615 | 4.671 | -0.056 [-0.106, +0.000] | fark anlamlı değil (CI sıfırı kapsıyor) |
| REB | 3149 | 1.931 | 1.930 | +0.000 [-0.028, +0.034] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 3149 | 1.387 | 1.399 | -0.013 [-0.037, +0.013] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
