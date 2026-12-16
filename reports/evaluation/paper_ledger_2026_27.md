# Paper Trading Defteri Raporu (2026-27)

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** 2026-12-16T19:49:09Z
**Üretim Sürümü:** `v17`
**Defter:** 337 kayıt, 337 sonuçlanmış ve geçerli, 0 bekleyen, 0 geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: 2026-12-15

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`v17` / live)

Henüz sonuçlanmış canlı kayıt yok.

---

## 2. Sürüm ve Kaynak Bazında Döküm

| Sürüm / Kaynak | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |
|---|---:|---:|---:|---:|---:|---:|
| `v15/backfill` | 1 | %100.0 | 0.2159 | 0.5863 | 18.40 | 13.80 |
| `v15/live` | 336 | %65.2 | 0.2182 | 0.2200 | 15.23 | 11.16 |
| **Tümü (karışık sürüm)** | 337 | %65.3 | 0.2181 | 0.2211 | 15.24 | 11.17 |

`backfill` kayıtları dondurulmuş çağrı değildir (maç tarihinden önceki verilerle sonradan üretildi, sakatlık raporu yok); güncel sürümün başarısı yalnızca `live` satırlarıyla ölçülür.

---

## 4. Gölge WIN Adayları (`v17` / live)

Henüz gölge olasılığı taşıyan sonuçlanmış kayıt yok (alan 2026-11-16 sonrasındaki kayıtlara yazılır).

Karar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.

---

## 5. Oyuncu Projeksiyonları (`v17` / live)

Henüz oyuncu projeksiyonu taşıyan sonuçlanmış kayıt yok (alan 2026-11-16 sonrasındaki kayıtlara yazılır).

---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
