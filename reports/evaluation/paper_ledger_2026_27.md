# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-12-12T04:16:36Z
**Üretim Sürümü:** `v15`
**Defter:** 353 kayıt, 353 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-12-10

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v15` / live)

| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | 309 | 309 | saf Elo eşleşen |
| Doğruluk | %64.4 | %65.4 | saf Elo |
| Brier | 0.2189 | 0.2195 | saf Elo |
| ROC-AUC | 0.7075 | 0.7049 | saf Elo |
| Log-Loss | 0.6292 | - | |
| Ev sahibi kazanma oranı | %51.8 | - | |
| Toplam MAE | 15.42 | 14.97 | son-10 sayı (n=305) |
| Margin MAE | 11.26 | 11.51 | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az 3 önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
| Brier vs saf Elo | -0.0005 | [-0.0098, +0.0089] | %54.4 | fark anlamlı değil (CI sıfırı kapsıyor) (n=309) |
| ROC-AUC vs saf Elo (pozitif = model iyi) | +0.0025 | [-0.0282, +0.0292] | %56.7 | fark anlamlı değil (CI sıfırı kapsıyor) (n=309) |
| Toplam MAE vs son-10 | +0.43 | [-0.16, +1.05] | %8.1 | fark anlamlı değil (CI sıfırı kapsıyor) (n=305) |
| Margin MAE vs son-10 | -0.23 | [-0.68, +0.26] | %83.0 | fark anlamlı değil (CI sıfırı kapsıyor) (n=305) |

### Kalibrasyon (tahmin edilen kazananın olasılığı)

| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |
|---|---:|---:|---:|
| 50-60% | 89 | %54.4 | %51.7 |
| 60-70% | 100 | %64.5 | %65.0 |
| 70-80% | 83 | %74.8 | %69.9 |
| 80-100% | 37 | %84.4 | %81.1 |

### Skor farkı bantları (skor modelinin öne koyduğu taraf = favori)

Handikap çizgisi tahmin edilen farkın tam sayı kısmı + 0.5'tir ve rakibe verilir (113-111 tahmini rakibe +2.5 verir). Çizgi tutar: favori çizginin altında kazanır ya da kaybeder. İkisi birden: favori kazanır ve çizgi tutar. Yakınlık: gerçek fark tahmine 3 / 6 sayı içinde düştü; son-10 baseline aynı maçlarda.

| Tahmin edilen fark | Maç | Ort. tahmin | Ort. gerçek | Favori kazandı (beklenen) | Çizgi tuttu (beklenen) | İkisi birden (beklenen) | ±3 model / son-10 | ±6 model / son-10 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 0-3 | 91 | 1.5 | +0.1 | %53.8 (%54.3) | %49.5 (%50.0) | %3.3 (%4.3) | %14.3 / %11.2 | %33.0 / %27.0 |
| 3-6 | 87 | 4.4 | +4.8 | %63.2 (%62.7) | %44.8 (%50.3) | %8.1 (%13.0) | %23.0 / %14.9 | %33.3 / %34.5 |
| 6-10 | 86 | 7.9 | +5.5 | %68.6 (%71.8) | %54.6 (%50.1) | %23.3 (%21.9) | %20.9 / %17.9 | %45.4 / %32.1 |
| 10+ | 45 | 12.9 | +11.4 | %82.2 (%82.5) | %60.0 (%50.2) | %42.2 (%32.7) | %15.6 / %13.3 | %37.8 / %40.0 |
| **Tümü** | 309 | 5.7 | +4.6 | %64.7 (%65.6) | %51.1 (%50.1) | %15.9 (%15.8) | %18.8 / %14.4 | %37.2 / %32.5 |

±3 içinde kalma, model - son-10 (pozitif = model daha sık yakın): +3.9 puan [+0.0, +8.0] (n=305); fark anlamlı değil (CI sıfırı kapsıyor).
±6 içinde kalma, model - son-10 (pozitif = model daha sık yakın): +4.6 puan [+0.0, +8.8] (n=305); fark anlamlı değil (CI sıfırı kapsıyor).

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
| `v15/live` | 309 | %64.4 | 0.2189 | 0.2195 | 15.42 | 11.26 |
| **Tümü (karışık sürüm)** | 353 | %62.9 | 0.2220 | 0.2209 | 15.37 | 11.50 |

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
| 2026-12-07 | 19 | %47.4 | 0.2751 | 0.3001 | 13.36 | 15.52 |

---

## 4. Gölge WIN Adayları (`v15` / live)

Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.

| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |
|---|---:|---:|---:|---:|---|---|
| `win_live_roster_v1` | 156 | 0.2464 | 0.2449 | 0.2495 | +0.0014 [-0.0016, +0.0045] | -0.0031 [-0.0089, +0.0026] |

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v15` / live)

156 maç, oynaması beklenen ve oynayan 2991 oyuncu satırı. Oynaması beklenenlerin %90.4'i sahaya çıktı; sahaya çıkanların %98.0'i projeksiyon listesindeydi. Dakika MAE 4.89; ham model sayı MAE 5.101.

| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |
|---|---:|---:|---:|---|---|
| PTS | 2991 | 4.610 | 4.655 | -0.045 [-0.095, +0.007] | fark anlamlı değil (CI sıfırı kapsıyor) |
| REB | 2991 | 1.931 | 1.927 | +0.004 [-0.025, +0.037] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST | 2991 | 1.380 | 1.391 | -0.011 [-0.038, +0.017] | fark anlamlı değil (CI sıfırı kapsıyor) |

Model sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
