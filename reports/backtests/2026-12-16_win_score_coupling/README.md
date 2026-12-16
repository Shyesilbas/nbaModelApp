# WIN ve SCORE Etkileşimi (2026-12-16)

Soru: WIN modelinin kazanma olasılığı SCORE modeli tarafından baskılanıyor mu, iki model birbirini nasıl etkiliyor?

## Kod Yolu
- **WIN, SCORE'dan girdi almıyor.** Eski `SCORE_PRED_MARGIN` istifleme özelliği `v12`'de kaldırıldı; `apply_score_prediction_enrichment` sütunu yalnızca düşürüyor.
- **SCORE, WIN'den girdi almıyor.** `predict_score` WIN yanıtını yalnızca iki modelin kazananı çeliştiğinde metin uyarısı (`confidence_warning`) üretmek için okuyor.
- **Kazanan her yerde WIN'den geliyor:** API (`/predict/win`, `/predict/game_full`), paper ledger (`predicted_winner`), pick'em `model_pick` ve site. SCORE yalnızca skor, fark, toplam ve pick'em handikap çizgisinde kullanılıyor.
- **Ortak girdi:** SCORE fark modelinin 11 özelliğinden 9'u WIN ile aynı (WIN'de `IS_HOME` ve `REST_DIFF`, fark modelinde `DAYS_REST` ve `OPP_DAYS_REST` var). İki model aynı bilginin iki okuması; bağımsız ikinci görüş değil.

## Ölçüm
`code/run_coupling.py`: walk-forward 2021-22..2025-26 (6,276 maç). Her katta WIN ve SCORE benchmark'taki gibi yalnızca önceki sezonlarla eğitiliyor. Bootstrap: tarih blokları, 10,000 tekrar, seed 42. Sonuçlar `results.json` dosyasında.

| Ölçü | Değer |
|---|---|
| SCORE farkı ile WIN probit korelasyonu | 0.980 (son üç katta 0.989-0.993) |
| Kazanan çelişkisi | 426 maç, %6.8 (2025-26: %3.8) |
| Çelişen maçlarda haklı çıkan | WIN 216, SCORE 210 |
| Çelişen maçlarda en büyük SCORE farkı | 3.8 sayı; WIN olasılığı 0.33-0.61 |
| Brier, SCORE farkından türetilen olasılık eksi WIN | +0.0015 [+0.0006, +0.0024]: WIN daha iyi |
| Fark MAE, WIN'den türetilen fark eksi SCORE | -0.055 [-0.090, -0.021] sayı; etkinin çoğu 2021-22 ve 2022-23 katlarında |

Canlı defter 2026-27 (334 maç, v15): 4 çelişki (%1.2), ikisinde WIN ikisinde SCORE haklı. Korelasyon 0.995.

## Karar
- **Baskılama yok.** WIN olasılığı hiçbir yolda SCORE tarafından değiştirilmiyor ya da kırpılmıyor.
- **Çelişki gürültü.** Çelişki yalnızca başabaş maçlarda çıkıyor ve bu maçlarda iki model eşit sıklıkla haklı. Kazananı SCORE'a göre değiştirmek ya da harmanlamak kazanç getirmez, çünkü SCORE'dan türetilen olasılık WIN'den daha kötü.
- **SCORE farkını WIN'den türetmek benimsenmedi.** Kazanç 0.06 sayı ve son katlarda yok (2024-25'te ters yönde). Bunu benimsemek iki modeli birbirine bağlar.
- **Site düzeltildi.** Önceden fark, WIN'in seçtiği takıma ait gibi yazılıyordu, sarı İngilizce "Winner divergence" uyarısı gösteriliyordu ve `/predict/game_full` yolu %51'lik maça "orta güven" diyordu. Artık fark skor modelinin önde gördüğü takımla yazılıyor; çelişki iki dilli bir "Başabaş maç" notu olarak gösteriliyor; güven bandı backend ile aynı dört kesim noktasını (`confidence.ts`) kullanıyor. Kullanılmayan dört bileşen silindi.

Çalıştırma: `PYTHONPATH=. python3 reports/backtests/2026-12-16_win_score_coupling/code/run_coupling.py`
