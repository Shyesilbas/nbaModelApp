"""Headline figures of docs/project_status.md, README.md and the model docs, rendered from the generated reports.

The hand-written docs carry numbers that go stale on every benchmark run or ledger update. Those
numbers live between ``<!-- BEGIN GENERATED: <name> -->`` markers and are rewritten from
``multi_season_walk_forward_backtest.json`` and ``paper_ledger_<season>.json`` by
``scripts/refresh_reports.py``; everything outside the markers is left alone.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from src.core.artifact_paths import production_release
from src.core.season_utils import season_to_file_token
from src.evaluation.bootstrap import verdict, verdict_en

WALK_FORWARD_JSON = "reports/evaluation/multi_season_walk_forward_backtest.json"
LEDGER_SEASON = "2026-27"
LEDGER_MIN_GAMES = 300  # below this the live sample cannot separate the model from Elo

PLAYER_TARGETS = ("pts", "reb", "ast")


def _markers(name: str) -> tuple[str, str]:
    return (f"<!-- BEGIN GENERATED: {name} (scripts/refresh_reports.py; do not edit) -->",
            f"<!-- END GENERATED: {name} -->")


def apply_named_block(text: str, name: str, body: str) -> str:
    begin, end = _markers(name)
    pattern = re.compile(re.escape(f"<!-- BEGIN GENERATED: {name}") + r".*?" + re.escape(end), re.S)
    if not pattern.search(text):
        raise ValueError(f"missing generated block markers for '{name}'")
    return pattern.sub(lambda _: f"{begin}\n{body.strip()}\n{end}", text, count=1)


def _sig(ci: dict | None) -> str:
    return "n/a" if not ci else f"{ci['mean_diff']:+.4f}, 95% CI [{ci['ci_low']:+.4f}, {ci['ci_high']:+.4f}]"


def _significant(ci: dict | None) -> bool:
    return bool(ci) and ci["ci_high"] < 0


def _yes_no(ci: dict | None) -> str:
    return "yes" if _significant(ci) else "no"


def readme_table(wf: dict) -> str:
    """Plain-language results table: model vs the simple baseline, seasons won, whether the gap is real."""
    version = production_release() or wf["provenance"]["win"]["version"]
    folds = wf["folds"]
    aw, as_, ap = wf["aggregate_win"], wf["aggregate_score"], wf["aggregate_player"]
    sig = wf["significance_vs_baseline"]
    n = len(folds)
    seasons = f"{folds[0]['test_season']} to {folds[-1]['test_season']}"

    def won(better) -> str:
        return f"{sum(bool(better(f)) for f in folds)} of {n}"

    score = lambda f, key, side: f["score"][side][key]
    player_won = won(lambda f: all(f["player"][t]["model_mae"] < f["player"][t]["baseline_mae"] for t in PLAYER_TARGETS))
    player_real = "yes" if all(_significant(sig.get(f"player_{t}")) for t in PLAYER_TARGETS) else "no"
    mae = lambda d, k: "`" + " / ".join(f"{d[t][k]:.2f}" for t in PLAYER_TARGETS) + "`"
    return "\n".join([
        f"Release `{version}`, {n} seasons ({seasons}, {wf['total_unseen_games']:,} games), each season predicted by "
        "models trained only on the seasons before it. Lower is better for Brier and for the errors.",
        "",
        "| Prediction | Model | Simple baseline | Seasons better | Real difference? |",
        "| :--- | :--- | :--- | :---: | :---: |",
        f"| Game winner | Brier `{aw['production_brier']:.4f}`, right {aw['production_accuracy']:.1%} of the time | "
        f"Elo + home court `{aw['elo_brier']:.4f}` | {won(lambda f: f['win']['production']['brier'] < f['win']['pregame_elo']['brier'])} "
        f"| {_yes_no(sig.get('win_brier'))} |",
        f"| Point margin | off by `{as_['model_margin_mae']:.2f}` points | last-10 averages `{as_['baseline_margin_mae']:.2f}` "
        f"| {won(lambda f: score(f, 'margin_mae', 'model') < score(f, 'margin_mae', 'rolling_baseline'))} "
        f"| {_yes_no(sig.get('score_margin'))} |",
        f"| Total points | off by `{as_['model_total_mae']:.2f}` points | last-10 averages `{as_['baseline_total_mae']:.2f}` "
        f"| {won(lambda f: score(f, 'total_mae', 'model') < score(f, 'total_mae', 'rolling_baseline'))} "
        f"| {_yes_no(sig.get('score_total'))} |",
        f"| Player points / rebounds / assists | off by {mae(ap, 'model_mae')} | recent form (EMA-10) "
        f"{mae(ap, 'baseline_mae')} | {player_won} | {player_real} |",
    ])


def readme_significance(wf: dict) -> str:
    """Two plain sentences under the README table: how to read it and the live caveat."""
    sig = wf["significance_vs_baseline"]
    live = sig.get("win_brier_live_like")
    live_text = ""
    if live and "live_like_serve" in wf.get("win_availability_audit", {}):
        live_text = (
            f" One caveat: in training the roster features come from each game's own box score, while live the "
            f"model only knows the injury report, so the live winner gain over Elo is smaller "
            f"(`{live['mean_diff']:+.4f}` instead of `{sig['win_brier']['mean_diff']:+.4f}`)."
        )
    tail = (" The model's edge is in the winner, the margin and player stats; for total points it is no better "
            "than last-10 averages." if not _significant(sig.get("score_total")) else "")
    return (
        "Brier is the squared error of the win probability (0.25 = coin flip). \"Real difference\" means the 95% "
        "bootstrap interval of model minus baseline stays below zero." + live_text + tail +
        " Per-season tables: `reports/evaluation/multi_season_walk_forward_backtest.md`."
    )


def status_walk_forward(wf: dict) -> str:
    aw, as_, ap = wf["aggregate_win"], wf["aggregate_score"], wf["aggregate_player"]
    sig, audit = wf["significance_vs_baseline"], wf.get("win_availability_audit", {})
    day = wf["timestamp"][:10]
    folds = wf["folds"]
    won = sum(f["win"]["production"]["brier"] < f["win"]["pregame_elo"]["brier"] for f in folds)
    seasons = f"`{folds[0]['test_season']}` to `{folds[-1]['test_season']}`"
    ci_w, ci_t, ci_m = sig["win_brier"], sig["score_total"], sig["score_margin"]
    lines = [
        f"Expanding walk-forward evaluation across {len(folds)} unseen seasons ({seasons}), generated {day} by "
        "`scripts/walk_forward_benchmark.py` (`reports/evaluation/multi_season_walk_forward_backtest.md`; "
        "CI = date-block bootstrap 95%):",
        f"- **WIN**: Brier **`{aw['production_brier']:.4f}`** (vs Elo baseline `{aw['elo_brier']:.4f}`, CI of the "
        f"difference `[{ci_w['ci_low']:+.4f}, {ci_w['ci_high']:+.4f}]`, {won}/{len(folds)} seasons), ROC-AUC "
        f"**`{aw['production_auc']:.4f}`**, Accuracy **`{aw['production_accuracy']:.2%}`** "
        f"({wf['total_unseen_games']:,} games). ECE `{wf['win_reliability']['ece']:.4f}`.",
    ]
    live = sig.get("win_brier_live_like")
    if live and "live_like_retrain" in audit:
        lines.append(
            "- **WIN, live-like availability**: training and backtest build the four roster features "
            "(`ABS_DIFF`, `MISSING_ROT_MINS_DIFF`, `ROT_CONTINUITY_DIFF`, `ACTIVE_WT_GS_DIFF`) from each game's own box "
            "score, while live serving only has the injury report and \"whoever played the previous game plays\". With "
            f"that default and no injury report the same model scores Brier `{audit['live_like_serve']['brier']:.4f}` "
            f"(retrained on it: `{audit['live_like_retrain']['brier']:.4f}`), a gain of `{-live['mean_diff']:.4f}` over "
            f"Elo (CI `[{live['ci_low']:+.4f}, {live['ci_high']:+.4f}]`) instead of `{-ci_w['mean_diff']:.4f}`; without "
            f"the four features `{audit['no_availability']['brier']:.4f}`. The injury report adds some of the remaining "
            "gap live. Section 4 of the walk-forward report.")
    lines.append(
        f"- **SCORE** (production pipeline incl. OOF residual correction, per-fold conformal radii): Total MAE "
        f"**`{as_['model_total_mae']:.2f} pts`** (vs last-10 `{as_['baseline_total_mae']:.2f} pts`, CI "
        f"`[{ci_t['ci_low']:+.3f}, {ci_t['ci_high']:+.3f}]`{'' if _significant(ci_t) else ': not significant'}), "
        f"Margin MAE **`{as_['model_margin_mae']:.2f} pts`** (vs last-10 `{as_['baseline_margin_mae']:.2f} pts`, CI "
        f"`[{ci_m['ci_low']:+.3f}, {ci_m['ci_high']:+.3f}]`), Conformal 80% coverage "
        f"**`{as_['average_conformal_80_coverage']:.1f}%`** total / **`{as_['average_conformal_80_margin_coverage']:.1f}%`** "
        f"margin, radii learned only from each fold's training seasons. The raw ridge outputs (no correction) score "
        f"`{as_['raw_total_mae']:.2f}` / `{as_['raw_margin_mae']:.2f}`.")
    pc = {t: sig.get(f"player_{t}") for t in PLAYER_TARGETS}
    lines.append(
        f"- **PLAYER**: PTS MAE **`{ap['pts']['model_mae']:.3f}`** (vs EMA-10 `{ap['pts']['baseline_mae']:.3f}`, CI of "
        f"the difference `[{pc['pts']['ci_low']:+.3f}, {pc['pts']['ci_high']:+.3f}]`), REB MAE "
        f"**`{ap['reb']['model_mae']:.3f}`** (vs EMA-10 `{ap['reb']['baseline_mae']:.3f}`), AST MAE "
        f"**`{ap['ast']['model_mae']:.3f}`** (vs EMA-10 `{ap['ast']['baseline_mae']:.3f}`) "
        f"({ap['pts']['total_samples']:,} rows).")
    return "\n".join(lines)


def status_ledger(ledger: dict) -> str:
    cur, rel = ledger["current_live"], ledger["production_release"]
    head = (f"Generated by `scripts/paper_ledger_report.py` (`reports/evaluation/paper_ledger_"
            f"{season_to_file_token(ledger['season'])}.md`) on {ledger['generated_utc'][:10]}: "
            f"{ledger['graded']} frozen predictions graded, {ledger['pending']} pending, last game "
            f"{ledger['last_game_date']}.")
    # WIN keeps its record across releases that re-promote it unchanged, so it can have games when the
    # new release has none yet.
    win, win_rel = _win_record(ledger)
    if win.get("games"):
        ci = win.get("brier_vs_elo")
        verdict_text = verdict_en(ci) if ci else "no comparison"
        sample = ("Too few games to separate the model from Elo yet; "
                  f"re-check after ~{LEDGER_MIN_GAMES} games." if win["games"] < LEDGER_MIN_GAMES
                  else "Enough games for a first read of the difference.")
        head += (f" WIN {win_rel} live, {win['games']} games: Brier `{win['brier']:.4f}` vs pure Elo "
                 f"`{win.get('elo_brier', float('nan')):.4f}` (difference {_sig(ci)}: {verdict_text}). {sample}")
    if not cur.get("games"):
        return head + f" SCORE `{rel}`: no graded live games yet."
    return (f"{head} SCORE `{rel}` live, {cur['games']} games: total MAE "
            f"`{cur['mae_total']:.2f}` vs last-10 `{cur.get('base_mae_total', float('nan')):.2f}`, margin MAE "
            f"`{cur['mae_margin']:.2f}` vs `{cur.get('base_mae_margin', float('nan')):.2f}`.")


def _sig_tr(ci: dict | None) -> str:
    return "yok" if not ci else f"{ci['mean_diff']:+.4f}, %95 CI [{ci['ci_low']:+.4f}, {ci['ci_high']:+.4f}]"


def _win_record(ledger: dict) -> tuple[dict, str]:
    """WIN live record over every release serving today's WIN model, and its label (e.g. `v15`-`v17`)."""
    win, rels = ledger.get("win_current_live"), ledger.get("win_releases") or []
    if not win or not win.get("games"):
        return ledger["current_live"], f"`{ledger['production_release']}`"
    return win, (f"`{rels[0]}`-`{rels[-1]}` (same WIN model)" if len(rels) > 1 else f"`{rels[0]}`")


def win_doc_ledger(ledger: dict) -> str:
    """Locked-season WIN record for docs/reports/models/win_probability_model.md."""
    cur, rel = _win_record(ledger)
    src = f"`reports/evaluation/paper_ledger_{season_to_file_token(ledger['season'])}.md`"
    if not cur.get("games"):
        return f"Source: {src} ({ledger['generated_utc'][:10]}). No graded live games for {rel} yet."
    ci = cur.get("brier_vs_elo")
    lines = [
        f"Source: {src} ({ledger['generated_utc'][:10]}, last game {ledger['last_game_date']}). Pre-tip frozen "
        f"{rel} live calls, {cur['games']} games: Brier `{cur['brier']:.4f}` (pure Elo `{cur.get('elo_brier', float('nan')):.4f}`), "
        f"ROC-AUC `{cur['roc_auc']:.4f}` (Elo `{cur.get('elo_auc', float('nan')):.4f}`), accuracy {cur['accuracy'] * 100:.1f}%.",
        f"- Brier, model minus Elo: {_sig(ci)} ({verdict_en(ci)}).",
    ]
    bands = cur.get("bands") or []
    if bands:
        lines.append("- Confidence bands (avg confidence / actual): " + ", ".join(
            f"{b['label']} ({b['games']} games) {b['mean_confidence'] * 100:.1f}% / {b['accuracy'] * 100:.1f}%" for b in bands) + ".")
    for name, sh in (ledger.get("shadow_current_live") or {}).items():
        lines.append(f"- Shadow candidate `{name}`: {sh['games']} games, candidate minus prod Brier {_sig(sh.get('shadow_vs_production'))} "
                     f"({verdict_en(sh.get('shadow_vs_production'))}; decision rule: end of regular season and >= 600 shared games).")
    return "\n".join(lines)


def score_doc_ledger(ledger: dict) -> str:
    """Locked-season SCORE record for docs/reports/models/score_model.md."""
    cur, rel = ledger["current_live"], ledger["production_release"]
    src = f"`reports/evaluation/paper_ledger_{season_to_file_token(ledger['season'])}.md`"
    if not cur.get("games"):
        return f"Source: {src} ({ledger['generated_utc'][:10]}). No graded live games for `{rel}` yet."
    ci_t, ci_m = cur.get("total_vs_last10"), cur.get("margin_vs_last10")
    lines = [
        f"Source: {src} ({ledger['generated_utc'][:10]}, last game {ledger['last_game_date']}). Pre-tip frozen "
        f"`{rel}` live calls, {cur['games']} games: total MAE `{cur['mae_total']:.2f}` "
        f"(last-10 `{cur.get('base_mae_total', float('nan')):.2f}`), margin MAE `{cur['mae_margin']:.2f}` "
        f"(last-10 `{cur.get('base_mae_margin', float('nan')):.2f}`).",
        f"- Total MAE, model minus last-10: {_sig(ci_t)} ({verdict_en(ci_t)}).",
        f"- Margin MAE, model minus last-10: {_sig(ci_m)} ({verdict_en(ci_m)}).",
    ]
    return "\n".join(lines)


def player_doc_ledger(ledger: dict) -> str:
    """Locked-season PLAYER record for docs/reports/models/player_props_model.md."""
    pl, rel = ledger.get("players_current_live"), ledger["production_release"]
    src = f"`reports/evaluation/paper_ledger_{season_to_file_token(ledger['season'])}.md`"
    if not pl:
        return f"Source: {src} ({ledger['generated_utc'][:10]}). No graded player rows for `{rel}` yet."
    lines = [
        f"Source: {src} ({ledger['generated_utc'][:10]}). Pre-tip frozen `{rel}` projections, {pl['games']} games, "
        f"{pl['rows']:,} projected players who played ({(pl['played_share_of_projected'] or 0) * 100:.1f}% of projected). "
        f"Minutes MAE `{pl['minutes_mae']:.2f}`; raw points MAE before team-score reconciliation `{pl['raw_pts_mae']:.3f}`.",
    ]
    for s, st in pl["stats"].items():
        if st.get("model_mae") is None:
            continue
        ci = st.get("model_vs_ema10")
        lines.append(f"- {s.upper()}: model `{st['model_mae']:.3f}`, EMA-10 `{st['ema10_mae']:.3f}`; diff {_sig(ci)} ({verdict_en(ci)}).")
    return "\n".join(lines)


def update_status_docs(root: Path, season: str = LEDGER_SEASON) -> list[Path]:
    """Rewrite the named generated blocks (project status, README, WIN doc ledger); returns the files that changed."""
    wf = json.loads((root / WALK_FORWARD_JSON).read_text())
    ledger_path = root / f"reports/evaluation/paper_ledger_{season_to_file_token(season)}.json"
    ledger = json.loads(ledger_path.read_text()) if ledger_path.exists() else None
    plan = {
        "docs/project_status.md": [("walk-forward-headline", status_walk_forward(wf))]
        + ([("ledger-headline", status_ledger(ledger))] if ledger else []),
        "README.md": [("walk-forward-table", readme_table(wf)), ("walk-forward-significance", readme_significance(wf))],
    }
    if ledger:
        plan["docs/reports/models/win_probability_model.md"] = [("ledger-win", win_doc_ledger(ledger))]
        plan["docs/reports/models/score_model.md"] = [("ledger-score", score_doc_ledger(ledger))]
        plan["docs/reports/models/player_props_model.md"] = [("ledger-player", player_doc_ledger(ledger))]
    changed = []
    for rel, blocks in plan.items():
        path = root / rel
        old = text = path.read_text()
        for name, body in blocks:
            text = apply_named_block(text, name, body)
        if text != old:
            path.write_text(text)
            changed.append(path)
    return changed
