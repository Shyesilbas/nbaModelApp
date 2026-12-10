# Skor Farkı Bantları ve Eğim Düzeltmesi (2026-12-10)

**Soru:** 2026-27 defterinde tahmin edilen farkı 10+ sayı olan 45 maçta modelin kendi handikap çizgisi %60 tuttu; bu, büyük farkların abartıldığı anlamına mı gelir, ve düzeltilmeli mi?
Kilitli sezon yalnızca soruyu doğurdu; aşağıdaki her şey 2021-22 .. 2025-26 walk-forward katlarında (her test sezonu yalnızca önceki sezonlarla eğitilen SCORE modelleri) hesaplandı. Kod: [`code/margin_bands.py`](code/margin_bands.py), sonuç: [`results.json`](results.json).

Handikap çizgisi = tahmin edilen farkın tam sayı kısmı + 0.5, rakibe verilir; çizgi tutar = favori çizginin altında kazanır ya da kaybeder. Sapmasız modelde ~%50.

## Geçmiş sezonlar (5 sezon, havuz)

| Tahmin edilen fark | Maç | Ort. tahmin | Ort. gerçek | Favori kazandı | Çizgi tuttu |
|---|---:|---:|---:|---:|---:|
| 0-3 | 2017 | 1.47 | 0.98 | %53.4 | %49.6 |
| 3-6 | 1632 | 4.45 | 4.69 | %64.8 | %47.4 |
| 6-10 | 1508 | 7.83 | 7.63 | %72.8 | %49.4 |
| 10+ | 1119 | 13.57 | 13.25 | %83.7 | %53.3 |

10+ bandında çizgi sezona göre %48.9 ile %59.4 arasında tuttu: 2021-22 .. 2023-24 abartılı, 2024-25 ve 2025-26 hafif küçümsenmiş. Ortalama abartı 0.3 sayı.

## Düzeltme denemesi: eğim

fark = b x model farkı; b önceki katların örnek dışı tahminlerinden en küçük kareler ile (iç içe, ilk test sezonu atlandı). b = 0.87 .. 0.95.

- Margin MAE farkı (eğim - model): +0.010 [-0.011, +0.029], 5020 maç. Kazanç yok.
- 10+ bandını %49.5'e çekiyor ama 3-6 ve 6-10 bantlarını %45.7 ve %46.8'e bozuyor (farklar bu kez küçümseniyor).

## Karar

Uygulanmadı. Büyük farklardaki abartı tarihsel olarak küçük (0.3 sayı) ve sezondan sezona yön değiştiriyor; tek parametreli eğim bir bandı düzeltirken diğerlerini bozuyor ve MAE'yi iyileştirmiyor. 2026-27'deki %60 (45 maç, standart hata ~7 puan) bu aralığın içinde; defterdeki bant tablosu izlemeye devam ediyor.
