"""Current walk-forward figures written into each model's hand-written spec.

The model docs under ``docs/reports/models/`` mix design notes (hand-written) with
numbers. The numbers go stale on every retrain, so they live between two markers and are
rewritten from ``multi_season_walk_forward_backtest.json`` by
``scripts/walk_forward_benchmark.py``; everything outside the markers is left alone.
"""
from __future__ import annotations

import re
from pathlib import Path

from src.evaluation.bootstrap import verdict_en

BEGIN = "<!-- BEGIN GENERATED: walk-forward (scripts/walk_forward_benchmark.py; do not edit) -->"
END = "<!-- END GENERATED: walk-forward -->"
MODEL_DOCS = {
    "win": "docs/reports/models/win_probability_model.md",
    "score": "docs/reports/models/score_model.md",
    "player": "docs/reports/models/player_props_model.md",
}
_BLOCK = re.compile(re.escape(BEGIN) + r".*?" + re.escape(END), re.S)


def _header(summary: dict, family: str) -> str:
    prov = summary.get("provenance", {})
    version = prov.get(family, {}).get("version", "?")
    return (
        f"## Walk-Forward Results (`{version}`)\n\n"
        f"From `reports/evaluation/multi_season_walk_forward_backtest.json` "
        f"(generated {summary.get('timestamp', '?')}, commit `{prov.get('git_commit', '?')}`). "
        f"{summary.get('folds_evaluated', 0)} expanding-window seasons, "
        f"{summary.get('total_unseen_games', 0):,} unseen games."
    )


def _ci_line(name: str, ci: dict | None, digits: int) -> str:
    if not ci:
        return f"- {name}: not enough data"
    return (f"- {name}: mean diff {ci['mean_diff']:+.{digits}f}, 95% CI "
            f"[{ci['ci_low']:+.{digits}f}, {ci['ci_high']:+.{digits}f}] ({verdict_en(ci)})")


def _win(summary: dict) -> str:
    rows = ["| Season | Games | Model Brier | Elo Brier | Diff | Model Log-Loss | Elo Log-Loss | AUC | Accuracy |",
            "|---|---:|---:|---:|---:|---:|---:|---:|---:|"]
    won = 0
    for f in summary["folds"]:
        m, e = f["win"]["production"], f["win"]["pregame_elo"]
        won += m["brier"] < e["brier"]
        rows.append(f"| {f['test_season']} | {f['test_games']:,} | {m['brier']:.4f} | {e['brier']:.4f} | "
                    f"{m['brier'] - e['brier']:+.4f} | {m['log_loss']:.4f} | {e['log_loss']:.4f} | "
                    f"{m['roc_auc']:.4f} | {m['accuracy']:.2%} |")
    a = summary["aggregate_win"]
    rows.append(f"| **Total** | **{summary['total_unseen_games']:,}** | **{a['production_brier']:.4f}** | "
                f"**{a['elo_brier']:.4f}** | **{a['production_brier'] - a['elo_brier']:+.4f}** | - | - | "
                f"**{a['production_auc']:.4f}** | **{a['production_accuracy']:.2%}** |")
    sig = summary.get("significance_vs_baseline", {})
    lines = [
        "\n".join(rows), "",
        f"Beats pure Elo + home court in {won}/{len(summary['folds'])} seasons.",
        _ci_line("Brier, model minus Elo (date-block bootstrap)", sig.get("win_brier"), 4),
    ]
    audit = summary.get("win_availability_audit", {})
    if {"live_like_serve", "live_like_retrain", "no_availability"} <= set(audit):
        lines += [
            f"- Live-like roster (carry-forward default, no injury report): Brier "
            f"{audit['live_like_serve']['brier']:.4f} (retrained on it: "
            f"{audit['live_like_retrain']['brier']:.4f}; without the 4 roster features: {audit['no_availability']['brier']:.4f}).",
            _ci_line("Brier, live-like model minus Elo", sig.get("win_brier_live_like"), 4),
        ]
    return "\n".join(lines)


def _score(summary: dict) -> str:
    rows = ["| Season | Games | Total MAE | Last-10 Total MAE | Margin MAE | Last-10 Margin MAE | 80% Coverage (total / margin) |",
            "|---|---:|---:|---:|---:|---:|---:|"]
    won_t = won_m = 0
    for f in summary["folds"]:
        m, b = f["score"]["model"], f["score"]["rolling_baseline"]
        won_t += m["total_mae"] < b["total_mae"]
        won_m += m["margin_mae"] < b["margin_mae"]
        rows.append(f"| {f['test_season']} | {f['test_games']:,} | {m['total_mae']:.2f} | {b['total_mae']:.2f} | "
                    f"{m['margin_mae']:.2f} | {b['margin_mae']:.2f} | "
                    f"{m.get('conformal_80_total_coverage', float('nan')):.1f}% / "
                    f"{m.get('conformal_80_margin_coverage', float('nan')):.1f}% |")
    a = summary["aggregate_score"]
    rows.append(f"| **Average** | **{summary['total_unseen_games']:,}** | **{a['model_total_mae']:.2f}** | "
                f"**{a['baseline_total_mae']:.2f}** | **{a['model_margin_mae']:.2f}** | "
                f"**{a['baseline_margin_mae']:.2f}** | **{a['average_conformal_80_coverage']:.1f}%** (total) |")
    sig = summary.get("significance_vs_baseline", {})
    n = len(summary["folds"])
    rot_note = (
        " Roster availability features are built with the live carry-forward default in training and in this backtest (no box-score look-ahead)."
        if a.get("rotation_availability") == "carry_forward"
        else ""
    )
    return "\n".join([
        "\n".join(rows), "",
        f"Beats the last-10 baseline in {won_t}/{n} seasons on total and {won_m}/{n} on margin. "
        f"Measured on the full production pipeline (including playoff-only total residual correction); conformal radii are learned only from each fold's training seasons.{rot_note}",
        _ci_line("Total MAE, model minus last-10", sig.get("score_total"), 3),
        _ci_line("Margin MAE, model minus last-10", sig.get("score_margin"), 3),
    ])


def _player(summary: dict) -> str:
    stats = ("pts", "reb", "ast")
    rows = ["| Season | Rows | " + " | ".join(f"{s.upper()} MAE (EMA-10)" for s in stats) + " |",
            "|---|---:|" + "---:|" * len(stats)]
    for f in summary["folds"]:
        p = f["player"]
        cells = " | ".join(f"{p[s]['model_mae']:.3f} ({p[s]['baseline_mae']:.3f})" for s in stats)
        rows.append(f"| {f['test_season']} | {p['pts']['samples']:,} | {cells} |")
    a = summary["aggregate_player"]
    cells = " | ".join(f"**{a[s]['model_mae']:.3f}** ({a[s]['baseline_mae']:.3f})" for s in stats)
    rows.append(f"| **Total** | **{a['pts']['total_samples']:,}** | {cells} |")
    won = {s: sum(f["player"][s]["model_mae"] < f["player"][s]["baseline_mae"] for f in summary["folds"])
           for s in stats}
    n = len(summary["folds"])
    lines = [
        "\n".join(rows), "",
        "Seasons better than EMA-10: " + ", ".join(f"{s.upper()} {won[s]}/{n}" for s in stats) + ".",
    ]
    audit = summary.get("player_rotation_audit", {})
    if all({"live_like_serve", "live_like_retrain", "no_rotation"} <= set(audit.get(s, {})) for s in stats):
        trained_live_like = all(abs(audit[s]["production"] - audit[s]["live_like_retrain"]) < 1e-9 for s in stats)
        if trained_live_like:
            # Production already builds the rotation features with the carry-forward default, so the
            # table above is the live-like figure and a serve-vs-retrain comparison would be all zeros.
            lines += [
                "",
                "The three rotation features are built with the live carry-forward default in training and in this "
                "backtest, so the table above is already the live-like figure (no box-score look-ahead). Without the "
                "rotation features: " + ", ".join(f"{s.upper()} `{audit[s]['no_rotation']:.3f}`" for s in stats) + ".",
            ]
        else:
            lines += [
                "",
                "Live-like check (carry-forward rotation default): "
                + "; ".join(f"{s.upper()} prod `{audit[s]['live_like_serve']:.3f}`, no-rotation "
                            f"`{audit[s]['no_rotation']:.3f}`, carry-forward retrain `{audit[s]['live_like_retrain']:.3f}`"
                            for s in stats) + ".",
            ] + [_ci_line(f"{s.upper()} MAE, live-like retrain minus prod", audit[s].get("retrain_vs_serve"), 3)
                 for s in stats]
    return "\n".join(lines)


_RENDER = {"win": _win, "score": _score, "player": _player}


def render_block(summary: dict, family: str) -> str:
    return f"{BEGIN}\n{_header(summary, family)}\n\n{_RENDER[family](summary)}\n{END}"


def apply_block(text: str, block: str) -> str:
    """Replace the generated block, or insert it before the first ``---`` rule after the header."""
    if _BLOCK.search(text):
        return _BLOCK.sub(lambda _: block, text, count=1)
    marker = "\n---\n"
    i = text.find(marker)
    if i < 0:
        return text.rstrip() + "\n\n" + block + "\n"
    return text[:i] + "\n\n" + block + "\n" + text[i:]


def update_model_docs(summary: dict, root: Path) -> list[Path]:
    written = []
    for family, rel in MODEL_DOCS.items():
        path = root / rel
        new = apply_block(path.read_text(), render_block(summary, family))
        if new != path.read_text():
            path.write_text(new)
            written.append(path)
    return written
