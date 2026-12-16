# Çok Sezonlu Expanding-Window Walk-Forward Backtest Raporu

> Bu dosya `scripts/walk_forward_benchmark.py` tarafından üretilir; elle düzenlenmez.

**Rapor Tarihi:** 2026-12-16T19:50:55Z  
**Ölçülen Üretim Yapılandırması:** WIN `v17` (eğitim 2026-12-16), SCORE `v17` (eğitim 2026-12-16), PLAYER `v17` (eğitim 2026-12-16); git `c5ec84d`  
**Yöntem:** Kesintisiz Genişleyen Zaman Pencereleri (Expanding Window). Her sezon yalnızca önceki tamamlanmış sezonlarla eğitilen modellerle test edilmiştir; geleceğe dönük hiçbir bilgi sızıntısı (leakage) bulunmamaktadır.  
**Toplam Görülmemiş Test Maçı:** 6276 maç (5 ayrı NBA sezonu)

---

## 1. Genel Özet Karnesi (5 Sezonun Ağırlıklı Ortalaması)

### Galibiyet Olasılığı (WIN Model) vs. Pregame Elo Baseline
| Model / Taban Çizgisi | Brier Score (Düşük = İyi) | ROC-AUC | Doğruluk (Accuracy) |
|---|---:|---:|---:|
| **Logistic Regression (Üretim Mimarisi)** | **0.2094** | **0.7218** | **%66.48** |
| **Lojistik Regresyon Benchmark** | 0.2096 | 0.7214 | %66.62 |
| **Saf Elo Baseline** | 0.2157 | 0.7017 | %65.54 |
| **Elo Karşısında Fark (Üretim; Brier için + = daha iyi)** | **+0.0063** | **+0.0201** | **+0.94 puan** |

### Takım Skoru (SCORE Model) vs. Son 10 Maç Sayıları Baseline
| Metrik | Model (Çok Sezonlu) | Son 10 Maç Taban Çizgisi | Fark / Kazanım |
|---|---:|---:|---:|
| **Toplam Skor MAE** | **14.84 sayı** | 14.95 sayı | **-0.11 sayı** |
| **Sayı Farkı (Margin) MAE** | **10.81 sayı** | 11.41 sayı | **-0.60 sayı** |
| **Conformal %80 Kapsama (toplam / margin)** | **%79.7 / %79.9** | - | hedef %80 |

### Oyuncu Tahminleri (PLAYER Model) vs. EMA-10 Ortalaması
| Hedef İstatistik | LightGBM Modeli MAE | EMA-10 Taban Çizgisi | MAE İyileşmesi | Toplam Test Satırı |
|---|---:|---:|---:|---:|
| **Sayı (PTS)** | **4.53** | 4.63 | **-0.100 sayı** | 140,378 |
| **Ribaund (REB)** | **1.88** | 1.93 | **-0.042 rib** | 140,378 |
| **Asist (AST)** | **1.29** | 1.33 | **-0.043 ast** | 140,378 |

---

## 2. Sezon Bazında Ayrıntılı Walk-Forward Sonuçları

| Sezon | Test Maçı | WIN Brier (Üretim / Elo) | WIN AUC (Üretim / Elo) | SCORE Total MAE (Mod / Base) | SCORE Margin MAE (Mod / Base) | Conformal 80% | PTS MAE (Mod / Base) | REB MAE (Mod / Base) | AST MAE (Mod / Base) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **2021-22** | 1256 | 0.2136 / 0.2206 | 0.7126 / 0.6919 | 14.58 / 14.62 | 10.98 / 11.56 | %82.3 | 4.55 / 4.63 | 1.91 / 1.94 | 1.27 / 1.30 |
| **2022-23** | 1248 | 0.2242 / 0.2290 | 0.6678 / 0.6443 | 14.80 / 14.97 | 10.10 / 10.57 | %77.6 | 4.59 / 4.69 | 1.89 / 1.94 | 1.27 / 1.31 |
| **2023-24** | 1259 | 0.2057 / 0.2114 | 0.7352 / 0.7169 | 14.67 / 14.78 | 10.98 / 11.58 | %81.4 | 4.46 / 4.57 | 1.86 / 1.90 | 1.30 / 1.35 |
| **2024-25** | 1256 | 0.2028 / 0.2118 | 0.7440 / 0.7187 | 14.89 / 15.02 | 10.82 / 11.50 | %78.6 | 4.55 / 4.66 | 1.89 / 1.94 | 1.30 / 1.35 |
| **2025-26** | 1257 | 0.2008 / 0.2058 | 0.7489 / 0.7362 | 15.28 / 15.38 | 11.18 / 11.86 | %78.5 | 4.51 / 4.61 | 1.87 / 1.92 | 1.30 / 1.35 |

---

## 3. Anlamlılık ve Sezon Bazında Tutarlılık

Fark = model kaybı - baseline kaybı (negatif = model daha iyi). %95 aralık, aynı tarihteki maçlar birlikte örneklenerek (date-block, 2000 tekrar) hesaplanır.

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum | Kazanılan Sezon |
|---|---:|---:|---:|---|---:|
| WIN Brier vs saf Elo | -0.0063 | [-0.0082, -0.0042] | %100.0 | model daha iyi (CI sıfırın altında) | 5/5 |
| WIN Brier vs saf Elo (canlı kadro varsayımı) | -0.0026 | [-0.0045, -0.0006] | %99.5 | model daha iyi (CI sıfırın altında) | - |
| WIN ROC-AUC, model eksi saf Elo (pozitif = model daha iyi) | +0.0195 | [+0.0128, +0.0259] | %100.0 | model daha iyi (CI sıfırın üstünde) | 5/5 |
| SCORE toplam MAE vs son-10 | -0.110 | [-0.183, -0.032] | %99.9 | model daha iyi (CI sıfırın altında) | 5/5 |
| SCORE margin MAE vs son-10 | -0.603 | [-0.705, -0.498] | %100.0 | model daha iyi (CI sıfırın altında) | 5/5 |
| PLAYER PTS MAE vs EMA-10 | -0.100 | [-0.109, -0.093] | %100.0 | model daha iyi (CI sıfırın altında) | 5/5 |
| PLAYER REB MAE vs EMA-10 | -0.042 | [-0.045, -0.039] | %100.0 | model daha iyi (CI sıfırın altında) | 5/5 |
| PLAYER AST MAE vs EMA-10 | -0.042 | [-0.045, -0.040] | %100.0 | model daha iyi (CI sıfırın altında) | 5/5 |

Conformal %80 toplam kapsaması sezonlar arasında %77.6 - %82.3 aralığında. Yarıçaplar her fold'da yalnızca o fold'un eğitim sezonlarının temporal OOF artıklarından hesaplanır (test sezonu hiçbir aşamada görülmez); sezon başına yarıçaplar JSON raporunda `conformal_80_radius` altındadır.

Playoff maçlarında (toplam 452) margin kapsaması: tek yarıçapla %73.9, playoff'a özel yarıçapla (üretimde sunulan) %78.3. Playoff margin hataları daha büyük olduğu için normal sezon yarıçapı bu maçları hedefin altında kapsıyordu.

Not: SCORE modeli üretim hattıyla ölçülür: dört ridge modeli, ardından eğitim sezonlarının OOF artıklarından öğrenilen playoff toplam düzeltmesi (`ridge_total`; margin artık düzeltmesi `v17`'de kaldırıldı). Düzeltmesiz ham model: toplam MAE 14.90, margin MAE 10.81.

---

## 4. WIN Kadro Bilgisi Denetimi (look-ahead)

Eğitim ve backtest, kadro özelliklerini (`ABS_DIFF`, `MISSING_ROT_MINS_DIFF`, `ROT_CONTINUITY_DIFF`, `ACTIVE_WT_GS_DIFF`) o maçın kendi box score'undan üretir; canlıda bu bilgi sakatlık raporundan ve "önceki maçta oynayan oynar" varsayımından gelir. Aşağıdaki satırlar aynı walk-forward'ı farklı kadro varsayımlarıyla çalıştırır. Canlı varsayım sakatlık raporunu içermez, yani raporun getirdiği bilgi için alt sınırdır.

| Varyant | Brier | Log loss | Elo'ya karşı Brier farkı |
|---|---:|---:|---:|
| Üretim: maç kaydındaki gerçek kadro (eğitim ve test) | 0.2094 | 0.6057 | -0.0063 |
| Üretim modeli, test sezonunda canlı varsayımla (önceki maçta oynayan oynar) | 0.2131 | 0.6151 | -0.0026 |
| Canlı varsayımla yeniden eğitilmiş ve test edilmiş | 0.2120 | 0.6122 | -0.0037 |
| Kadro özellikleri (4 adet) olmadan | 0.2137 | 0.6160 | -0.0020 |
| Saf Elo | 0.2157 | 0.6203 | +0.0000 |

Canlı varsayımla üretim modeli vs saf Elo: fark -0.0026, %95 CI [-0.0045, -0.0006], model daha iyi (CI sıfırın altında).

### PLAYER Rotasyon Bilgisi Denetimi (look-ahead)

PLAYER modelinin üç takım özelliği (`MISSING_ROT_MINS`, `ROT_CONTINUITY`, `ACTIVE_WT_GS`) canlıda sakatlık raporu ve "önceki maçta oynayan oynar" (`carry_forward`) varsayımıyla kurulur; `v16` ile birlikte eğitimde de aynı `carry_forward` modu kullanılır. Aşağıda üretim modeli, canlı varsayımla yeniden eğitim, rotasyon özelliksiz model ve EMA-10 karşılaştırılır. Satırlar yalnızca maçta oynayan oyunculardır; dakika tahmini ve sakatlık raporu bu denetimin dışındadır (onları kilitli sezon defteri ölçer).

| Varyant | PTS MAE | REB MAE | AST MAE |
|---|---:|---:|---:|
| Üretim yapılandırması (`rotation_availability` sözleşmesine göre) | 4.531 | 1.885 | 1.289 |
| Üretim modeli, test sezonunda canlı varsayımla | 4.531 | 1.885 | 1.289 |
| Canlı varsayımla yeniden eğitilmiş ve test edilmiş | 4.531 | 1.885 | 1.289 |
| Rotasyon özellikleri (3 adet) olmadan | 4.537 | 1.886 | 1.290 |
| EMA-10 baseline | 4.632 | 1.927 | 1.332 |

| Karşılaştırma (canlı varsayım) | Ortalama Fark | %95 CI | Yorum |
|---|---:|---:|---|
| PTS: üretim modeli vs EMA-10 | -0.1004 | [-0.1090, -0.0925] | model daha iyi (CI sıfırın altında) |
| PTS: yeniden eğitilmiş vs üretim modeli | +0.0000 | [+0.0000, +0.0000] | fark anlamlı değil (CI sıfırı kapsıyor) |
| REB: üretim modeli vs EMA-10 | -0.0422 | [-0.0453, -0.0391] | model daha iyi (CI sıfırın altında) |
| REB: yeniden eğitilmiş vs üretim modeli | +0.0000 | [+0.0000, +0.0000] | fark anlamlı değil (CI sıfırı kapsıyor) |
| AST: üretim modeli vs EMA-10 | -0.0425 | [-0.0454, -0.0399] | model daha iyi (CI sıfırın altında) |
| AST: yeniden eğitilmiş vs üretim modeli | +0.0000 | [+0.0000, +0.0000] | fark anlamlı değil (CI sıfırı kapsıyor) |

---

## 5. WIN Güvenilirlik Tablosu (Üretim, 5 Sezon Birleşik)

Ev sahibi galibiyet olasılığı bantlarında tahmin edilen ile gerçekleşen oran. ECE (maç ağırlıklı) = **0.0157**.

| Tahmin bandı | Maç | Ortalama tahmin | Gerçekleşen |
|---|---:|---:|---:|
| 0.0-0.2 | 298 | 0.150 | 0.138 |
| 0.2-0.3 | 424 | 0.252 | 0.250 |
| 0.3-0.4 | 744 | 0.353 | 0.335 |
| 0.4-0.5 | 973 | 0.453 | 0.495 |
| 0.5-0.6 | 1100 | 0.551 | 0.555 |
| 0.6-0.7 | 1066 | 0.649 | 0.655 |
| 0.7-0.8 | 960 | 0.747 | 0.730 |
| 0.8-1.0 | 711 | 0.861 | 0.845 |

---

## 6. WIN Güven Bantları (Üretim, Sezon Bazlı, Canlı Tablo Formatı)

Her maçta modelin favori dediği takımın olasılığına göre bantlar. "Gerçekleşen": o bandda favori denen takımların gerçekten kazanma oranı. Canlı izleme (paper ledger) tablosuyla aynı biçimdir.

| Sezon | Band | Maç | Model dedi | Gerçekleşen |
|---|---|---:|---:|---:|
| 2021-22 | 50-60% | 389 | 55.0% | 55.3% |
| 2021-22 | 60-70% | 385 | 64.8% | 67.5% |
| 2021-22 | 70-80% | 279 | 74.9% | 70.2% |
| 2021-22 | 80-100% | 203 | 85.6% | 81.8% |
| 2021-22 | **ECE** | 1256 | 67.4% | 66.6% (ECE 0.0255) |
| 2022-23 | 50-60% | 480 | 54.7% | 49.8% |
| 2022-23 | 60-70% | 357 | 64.7% | 64.1% |
| 2022-23 | 70-80% | 270 | 74.4% | 72.6% |
| 2022-23 | 80-100% | 141 | 85.5% | 78.7% |
| 2022-23 | **ECE** | 1248 | 65.3% | 62.1% (ECE 0.0320) |
| 2023-24 | 50-60% | 409 | 55.0% | 51.6% |
| 2023-24 | 60-70% | 366 | 64.7% | 64.2% |
| 2023-24 | 70-80% | 270 | 74.6% | 75.9% |
| 2023-24 | 80-100% | 214 | 85.7% | 86.9% |
| 2023-24 | **ECE** | 1259 | 67.2% | 66.5% (ECE 0.0171) |
| 2024-25 | 50-60% | 393 | 54.9% | 54.7% |
| 2024-25 | 60-70% | 364 | 64.9% | 67.9% |
| 2024-25 | 70-80% | 276 | 74.9% | 73.6% |
| 2024-25 | 80-100% | 223 | 86.1% | 87.4% |
| 2024-25 | **ECE** | 1256 | 67.7% | 68.5% (ECE 0.0145) |
| 2025-26 | 50-60% | 402 | 55.1% | 55.2% |
| 2025-26 | 60-70% | 338 | 65.1% | 65.7% |
| 2025-26 | 70-80% | 289 | 74.9% | 75.8% |
| 2025-26 | 80-100% | 228 | 86.0% | 87.7% |
| 2025-26 | **ECE** | 1257 | 68.0% | 68.7% (ECE 0.0071) |
| Birleşik | 50-60% | 2073 | 54.9% | 53.2% |
| Birleşik | 60-70% | 1810 | 64.8% | 65.9% |
| Birleşik | 70-80% | 1384 | 74.7% | 73.6% |
| Birleşik | 80-100% | 1009 | 85.8% | 85.0% |
| Birleşik | **ECE** | 6276 | 67.1% | 66.5% (ECE 0.0126) |
