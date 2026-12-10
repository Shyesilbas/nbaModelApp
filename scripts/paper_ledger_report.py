#!/usr/bin/env python3
"""Prospective report for the locked season's paper-trading ledger.

Grades every frozen pre-tip prediction in data/predictions/paper_ledger_<season>.jsonl against
the finished games and compares it with baselines computed from games strictly before each
game date: pure Elo (season opening Elo chained through the season's results, with home court)
for the win probability, and each side's last-10 points scored and allowed for the total and
margin. Results are split by model version and origin (live vs backfill), because a summary over
mixed releases does not describe any one model.

Writes reports/evaluation/paper_ledger_<token>.md and .json. Read-only on the ledger.

    PYTHONPATH=. python3 scripts/paper_ledger_report.py --season 2026-27
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.core.season_utils import season_to_file_token  # noqa: E402
from src.evaluation.bootstrap import verdict, verdict_higher_better  # noqa: E402
from src.evaluation.paper_ledger import MIN_PRIOR_GAMES, build_report  # noqa: E402


def _fmt(x, digits=4):
    return "-" if x is None else f"{x:.{digits}f}"


def _ci_row(label: str, ci: dict | None, digits: int) -> str:
    if not ci:
        return f"| {label} | - | - | - | yetersiz veri |\n"
    return (
        f"| {label} | {ci['mean_diff']:+.{digits}f} | [{ci['ci_low']:+.{digits}f}, {ci['ci_high']:+.{digits}f}] "
        f"| %{ci['p_model_better'] * 100:.1f} | {verdict(ci)} (n={ci['n']}) |\n"
    )


def _ci_cell(ci: dict | None, digits: int) -> str:
    if not ci:
        return "-"
    return f"{ci['mean_diff']:+.{digits}f} [{ci['ci_low']:+.{digits}f}, {ci['ci_high']:+.{digits}f}]"


def _exp(cell: dict, key: str) -> str:
    v = cell.get(f"expected_{key}")
    return f" (%{v * 100:.1f})" if v is not None else ""


def render_markdown(rep: dict) -> str:
    cur = rep["current_live"]
    rel = rep["production_release"]
    md = f"""# Paper Trading Defteri Raporu ({rep['season']})

> Bu dosya `scripts/paper_ledger_report.py` tarafından üretilir; elle düzenlenmez.
> Kilitli sezon: yalnızca prospektif izleme. Bu sonuçlar model seçimi veya ayar için kullanılmaz.

**Rapor Tarihi:** {rep['generated_utc']}
**Üretim Sürümü:** `{rel}`
**Defter:** {rep['ledger_rows']} kayıt, {rep['graded']} sonuçlanmış ve geçerli, {rep['pending']} bekleyen, {rep['invalid_late']} geç (tip-off sonrası, sayılmaz). Son sonuçlanan maç: {rep['last_game_date'] or '-'}

---

## 1. Güncel Sürüm, Canlı Kayıtlar (`{rel}` / live)

"""
    if not cur.get("games"):
        md += "Henüz sonuçlanmış canlı kayıt yok.\n"
    else:
        md += f"""| Metrik | Model | Baseline | Baseline |
|---|---:|---:|---|
| Maç | {cur['games']} | {cur.get('elo_games', '-')} | saf Elo eşleşen |
| Doğruluk | %{cur['accuracy'] * 100:.1f} | %{(cur.get('elo_accuracy') or 0) * 100:.1f} | saf Elo |
| Brier | {_fmt(cur['brier'])} | {_fmt(cur.get('elo_brier'))} | saf Elo |
| ROC-AUC | {_fmt(cur.get('roc_auc'))} | {_fmt(cur.get('elo_auc'))} | saf Elo |
| Log-Loss | {_fmt(cur['log_loss'])} | - | |
| Ev sahibi kazanma oranı | %{cur['home_win_rate'] * 100:.1f} | - | |
| Toplam MAE | {_fmt(cur['mae_total'], 2)} | {_fmt(cur.get('base_mae_total'), 2)} | son-10 sayı (n={cur.get('baseline_games', 0)}) |
| Margin MAE | {_fmt(cur['mae_margin'], 2)} | {_fmt(cur.get('base_mae_margin'), 2)} | son-10 sayı + ev avantajı |

Not: model MAE satırları tüm maçlar üzerindedir; baseline sütunu yalnızca iki takımın da en az {MIN_PRIOR_GAMES} önceki maçı olan alt kümede hesaplanır. Anlamlılık testi aynı alt kümede eşleştirilmiştir.

### Anlamlılık (fark = model - baseline, negatif = model daha iyi, date-block bootstrap %95)

| Karşılaştırma | Ortalama Fark | %95 CI | Model daha iyi olasılığı | Yorum |
|---|---:|---:|---:|---|
"""
        md += _ci_row("Brier vs saf Elo", cur.get("brier_vs_elo"), 4)
        auc = cur.get("auc_vs_elo")
        md += (f"| ROC-AUC vs saf Elo (pozitif = model iyi) | {auc['mean_diff']:+.4f} | [{auc['ci_low']:+.4f}, {auc['ci_high']:+.4f}] "
               f"| %{auc['p_model_better'] * 100:.1f} | {verdict_higher_better(auc)} (n={auc['n']}) |\n") if auc else "| ROC-AUC vs saf Elo | - | - | - | yetersiz veri |\n"
        md += _ci_row("Toplam MAE vs son-10", cur.get("total_vs_last10"), 2)
        md += _ci_row("Margin MAE vs son-10", cur.get("margin_vs_last10"), 2)
        md += "\n### Kalibrasyon (tahmin edilen kazananın olasılığı)\n\n| Güven Bandı | Maç | Ortalama Güven | Gerçekleşen Doğruluk |\n|---|---:|---:|---:|\n"
        for b in cur["bands"]:
            md += f"| {b['label']} | {b['games']} | %{b['mean_confidence'] * 100:.1f} | %{b['accuracy'] * 100:.1f} |\n"

        mt = cur.get("margin_tracking")
        if mt:
            md += ("\n### Skor farkı bantları (skor modelinin öne koyduğu taraf = favori)\n\n"
                   "Handikap çizgisi tahmin edilen farkın tam sayı kısmı + 0.5'tir ve rakibe verilir (113-111 tahmini rakibe +2.5 verir). "
                   "Çizgi tutar: favori çizginin altında kazanır ya da kaybeder. İkisi birden: favori kazanır ve çizgi tutar. "
                   "Yakınlık: gerçek fark tahmine 3 / 6 sayı içinde düştü; son-10 baseline aynı maçlarda.\n\n"
                   "| Tahmin edilen fark | Maç | Ort. tahmin | Ort. gerçek | Favori kazandı (beklenen) | Çizgi tuttu (beklenen) | İkisi birden (beklenen) | ±3 model / son-10 | ±6 model / son-10 |\n"
                   "|---|---:|---:|---:|---:|---:|---:|---:|---:|\n")
            for b in mt["bands"] + [{**mt["all"], "label": "**Tümü**"}]:
                md += (f"| {b['label']} | {b['games']} | {b['mean_predicted']:.1f} | {b['mean_actual']:+.1f} | %{b['favorite_won'] * 100:.1f}{_exp(b, 'favorite_won')} "
                       f"| %{b['line_held'] * 100:.1f}{_exp(b, 'line_held')} | %{b['both'] * 100:.1f}{_exp(b, 'both')} | %{b['within_3'] * 100:.1f} / %{(b.get('base_within_3') or 0) * 100:.1f} "
                       f"| %{b['within_6'] * 100:.1f} / %{(b.get('base_within_6') or 0) * 100:.1f} |\n")
            for k in (3, 6):
                ci = mt.get(f"within_{k}_vs_last10")
                if ci:
                    md += (f"\n±{k} içinde kalma, model - son-10 (pozitif = model daha sık yakın): {ci['mean_diff'] * 100:+.1f} puan "
                           f"[{ci['ci_low'] * 100:+.1f}, {ci['ci_high'] * 100:+.1f}] (n={ci['n']}); {verdict_higher_better(ci)}.")
            if mt.get("sigma"):
                md += (f"\n\nBeklenen oranlar, hataların geçmiş sezonlardaki gibi dağıldığı varsayımıyla hesaplanır (walk-forward margin MAE'den "
                       f"standart sapma {mt['sigma']:.1f} sayı, normal dağılım); kalibrasyon tablosundaki ortalama güvenin karşılığıdır.")
            md += "\n\nÇizgi modelin kendi tahmininden geldiği için sapmasız bir modelde 'çizgi tuttu' %50 civarındadır; belirgin sapma, modelin o banttaki farkları abarttığını (yüksek) ya da küçümsediğini (düşük) gösterir.\n"

    md += "\n---\n\n## 2. Sürüm ve Kaynak Bazında Döküm\n\n| Sürüm / Kaynak | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |\n|---|---:|---:|---:|---:|---:|---:|\n"
    for key, s in rep["by_version"].items():
        md += f"| `{key}` | {s['games']} | %{s['accuracy'] * 100:.1f} | {_fmt(s['brier'])} | {_fmt(s.get('elo_brier'))} | {_fmt(s['mae_total'], 2)} | {_fmt(s['mae_margin'], 2)} |\n"
    a = rep["all_valid"]
    if a.get("games"):
        md += f"| **Tümü (karışık sürüm)** | {a['games']} | %{a['accuracy'] * 100:.1f} | {_fmt(a['brier'])} | {_fmt(a.get('elo_brier'))} | {_fmt(a['mae_total'], 2)} | {_fmt(a['mae_margin'], 2)} |\n"
    md += "\n`backfill` kayıtları dondurulmuş çağrı değildir (maç tarihinden önceki verilerle sonradan üretildi, sakatlık raporu yok); güncel sürümün başarısı yalnızca `live` satırlarıyla ölçülür.\n"

    if rep["weekly_current_live"]:
        md += f"\n---\n\n## 3. Haftalık Seyir (`{rel}` / live)\n\n| Hafta | Maç | Doğruluk | Brier | Elo Brier | Toplam MAE | Margin MAE |\n|---|---:|---:|---:|---:|---:|---:|\n"
        for w in rep["weekly_current_live"]:
            md += f"| {w['week']} | {w['games']} | %{w['accuracy'] * 100:.1f} | {_fmt(w['brier'])} | {_fmt(w['elo_brier'])} | {_fmt(w['mae_total'], 2)} | {_fmt(w['mae_margin'], 2)} |\n"

    md += f"\n---\n\n## 4. Gölge WIN Adayları (`{rel}` / live)\n\n"
    shadow = rep.get("shadow_current_live") or {}
    if not shadow:
        md += "Henüz gölge olasılığı taşıyan sonuçlanmış kayıt yok (alan 2026-11-16 sonrasındaki kayıtlara yazılır).\n"
    else:
        md += "Aynı maç önü kaydında üretim modelinin yanına yazılan aday olasılıkları. Fark = aday - karşılaştırılan, negatif = aday daha iyi.\n\n"
        md += "| Aday | Maç | Aday Brier | Üretim Brier | Elo Brier | Aday - Üretim (%95 CI) | Aday - Elo (%95 CI) |\n|---|---:|---:|---:|---:|---|---|\n"
        for name, sh in shadow.items():
            md += (f"| `{name}` | {sh['games']} | {_fmt(sh['shadow_brier'])} | {_fmt(sh['production_brier'])} | {_fmt(sh.get('elo_brier'))} "
                   f"| {_ci_cell(sh.get('shadow_vs_production'), 4)} | {_ci_cell(sh.get('shadow_vs_elo'), 4)} |\n")
    md += ("\nKarar kuralı (kayıt başlamadan sabitlendi, `reports/backtests/2026-11-16_win_live_roster_shadow/README.md`): "
           "aday yalnızca izlenir; normal sezon bitmeden ve en az 600 ortak maç birikmeden terfi değerlendirilmez.\n")

    md += f"\n---\n\n## 5. Oyuncu Projeksiyonları (`{rel}` / live)\n\n"
    pl = rep.get("players_current_live")
    if not pl:
        md += "Henüz oyuncu projeksiyonu taşıyan sonuçlanmış kayıt yok (alan 2026-11-16 sonrasındaki kayıtlara yazılır).\n"
    else:
        md += (f"{pl['games']} maç, oynaması beklenen ve oynayan {pl['rows']} oyuncu satırı. Oynaması beklenenlerin %{(pl['played_share_of_projected'] or 0) * 100:.1f}'i sahaya çıktı; "
               f"sahaya çıkanların %{(pl['box_score_players_listed'] or 0) * 100:.1f}'i projeksiyon listesindeydi. Dakika MAE {pl['minutes_mae']:.2f}; ham model sayı MAE {pl['raw_pts_mae']:.3f}.\n\n")
        md += "| İstatistik | Satır | Model MAE | EMA-10 MAE | Fark (%95 CI) | Yorum |\n|---|---:|---:|---:|---|---|\n"
        for stat, st in pl["stats"].items():
            ci = st.get("model_vs_ema10")
            md += f"| {stat.upper()} | {st['rows']} | {_fmt(st['model_mae'], 3)} | {_fmt(st['ema10_mae'], 3)} | {_ci_cell(ci, 3)} | {verdict(ci) if ci else 'yetersiz veri'} |\n"
        md += ("\nModel sütunu, sayfada gösterilen (takım skoruyla uzlaştırılmış, sakatlık raporu uygulanmış) projeksiyondur. EMA-10, oyuncunun önceki maçlarının üstel ortalamasıdır "
               "ve maçta oynayacağını bilerek hesaplanır; model ise dakikayı da tahmin eder, bu yüzden karşılaştırma walk-forward'daki koşullu ölçümden daha zordur.\n")

    md += """
---

## Okuma Notları

- Tek sezonda eşleştirilmiş MAE farkının standart hatası yaklaşık 0.09 sayıdır; 0.2 sayının altındaki farklar yüzlerce maç birikmeden doğrulanamaz. Erken sezonda CI'lar geniştir.
- Walk-forward referansı (2021-22 .. 2025-26): `reports/evaluation/multi_season_walk_forward_backtest.md`.
"""
    return md


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--season", default="2026-27")
    parser.add_argument("--stdout", action="store_true", help="Print the markdown instead of writing files")
    args = parser.parse_args()

    rep = build_report(args.season)
    md = render_markdown(rep)
    if args.stdout:
        print(md)
        return 0
    token = season_to_file_token(rep["season"])
    out_dir = ROOT / "reports" / "evaluation"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / f"paper_ledger_{token}.json").write_text(json.dumps(rep, indent=2, default=str))
    (out_dir / f"paper_ledger_{token}.md").write_text(md)
    print(f"Wrote {out_dir / f'paper_ledger_{token}.md'} ({rep['graded']} graded games)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
