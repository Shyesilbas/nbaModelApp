#!/usr/bin/env python3
"""Send Telegram messages about what the cloud workflows did.

  snapshot --base SHA   new pre-tip predictions in the ledger since commit SHA
  results  --base SHA   games that became final since commit SHA, graded against the frozen calls
  failure               a workflow run failed (reads GITHUB_WORKFLOW and the run URL from the Actions env)
  test                  a short test message

Reads TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID from the environment (GitHub Actions secrets). When either
is missing, or Telegram cannot be reached, it prints why and exits 0: a notification never fails a run.
"""
import argparse
import html
import io
import json
import os
import subprocess
import sys
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

try:  # the failure message must still go out when the run failed before its packages were installed
    import pandas as pd

    from src.api.services import paper_trading as pt
    from src.core.data_paths import get_data_paths
    from src.core.season_utils import get_default_season, normalize_season
except ImportError as _import_error:
    IMPORT_ERROR: ImportError | None = _import_error
else:
    IMPORT_ERROR = None

LOCAL_TZ = ZoneInfo("Europe/Istanbul")
MAX_MESSAGE = 3900  # Telegram allows 4096 characters per message
SITE_URL = "https://shyesilbas.github.io/nbaModelApp/"


def send(text: str) -> bool:
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
    if not token or not chat_id:
        print("TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not set; skipping the notification.")
        return False
    ok = True
    for chunk in split_message(text):
        data = urllib.parse.urlencode({
            "chat_id": chat_id, "text": chunk, "parse_mode": "HTML", "disable_web_page_preview": "true",
        }).encode()
        try:
            with urllib.request.urlopen(f"https://api.telegram.org/bot{token}/sendMessage", data=data, timeout=20) as r:
                ok &= json.load(r).get("ok", False)
        except Exception as exc:  # the token never appears in the message, only the error type and text
            print(f"Telegram send failed: {type(exc).__name__}: {str(exc).replace(token, '***')}")
            ok = False
    print("Telegram notification sent." if ok else "Telegram notification not delivered.")
    return ok


def split_message(text: str) -> list[str]:
    """Split on blank lines so no game block is cut in half."""
    chunks, current = [], ""
    for block in text.split("\n\n"):
        candidate = f"{current}\n\n{block}" if current else block
        if len(candidate) > MAX_MESSAGE and current:
            chunks.append(current)
            current = block
        else:
            current = candidate
    return chunks + ([current] if current else [])


def git_show(base: str, path: Path) -> str | None:
    rel = path.resolve().relative_to(ROOT).as_posix()
    proc = subprocess.run(["git", "show", f"{base}:{rel}"], cwd=ROOT, capture_output=True, text=True)
    return proc.stdout if proc.returncode == 0 else None


def local_time(start_utc: str) -> str:
    return pd.Timestamp(start_utc).tz_convert(LOCAL_TZ).strftime("%d.%m %H:%M")


def pct(p: float) -> str:
    return f"%{p * 100:.0f}"


def snapshot_message(season: str, base: str) -> str | None:
    before = git_show(base, pt.ledger_path(season)) or ""
    seen = {json.loads(line)["game_id"] for line in before.splitlines() if line.strip()}
    new = [r for r in pt.read_ledger(season) if r["game_id"] not in seen]
    if not new:
        return None
    blocks = [f"<b>Maç öncesi tahmin kaydedildi</b> ({len(new)} maç)"]
    for r in sorted(new, key=lambda r: r["start_utc"]):
        p_home = r["home_win_probability"]
        winner_p = p_home if r["predicted_winner"] == r["home_team"] else 1 - p_home
        lines = [
            f"<b>{r['away_team']} @ {r['home_team']}</b>  {local_time(r['start_utc'])} TR",
            f"Kazanan: <b>{r['predicted_winner']}</b> {pct(winner_p)}",
            f"Skor: {r['away_team']} {r['predicted_away_score']:.0f} - {r['predicted_home_score']:.0f} {r['home_team']}",
        ]
        inj = r.get("injury_report") or {}
        if inj.get("published_et"):
            out = [p for p in inj.get("players", []) if p.get("status") in ("Out", "Doubtful")]
            names = ", ".join(f"{html.escape(p['player_name'])} ({p['team']})" for p in out[:8])
            more = f" +{len(out) - 8}" if len(out) > 8 else ""
            lines.append(f"Sakatlık raporu {inj['published_et']} ET" + (f"; oynamayacak: {names}{more}" if out else ""))
        else:
            lines.append("Sakatlık raporu yok (varsayılan durumlar)")
        blocks.append("\n".join(lines))
    return "\n\n".join(blocks)


def results_message(season: str, base: str) -> str | None:
    raw_path = Path(get_data_paths(season).team_games_raw)
    before_csv = git_show(base, raw_path)
    before = pt.results_from_frame(pd.read_csv(io.StringIO(before_csv), dtype={"GAME_ID": str})) if before_csv else {}
    results = pt.load_results(season)
    new_ids = set(results) - set(before)
    if not new_ids:
        return None
    graded = {g["game_id"]: g for g in pt.grade(pt.read_ledger(season), results)}
    blocks = [f"<b>Maç sonuçları geldi</b> ({len(new_ids)} maç)"]
    called = []
    by_start = {r["game_id"]: r["start_utc"] for r in pt.read_ledger(season)}
    for gid in sorted(new_ids, key=lambda g: (by_start.get(g, "~"), g)):
        res = results[gid]
        line = f"<b>{res['away_team']} {res['away_score']} - {res['home_score']} {res['home_team']}</b>"
        g = graded.get(gid)
        if g is None:
            line += "\nTahmin kaydı yok"
        else:
            p_home = g["home_win_probability"]
            winner_p = p_home if g["predicted_winner"] == g["home_team"] else 1 - p_home
            verdict = "DOĞRU" if g["correct"] else "YANLIŞ"
            line += (f"\nTahmin {g['predicted_winner']} {pct(winner_p)}: <b>{verdict}</b>"
                     f"\nSkor tahmini {g['predicted_away_score']:.0f}-{g['predicted_home_score']:.0f}, "
                     f"fark hatası {abs(g['predicted_margin'] - g['actual_margin']):.0f}, "
                     f"toplam hatası {abs(g['predicted_total'] - g['actual_total']):.0f}")
            if g["valid"]:
                called.append(g)
        blocks.append(line)
    if called:
        hits = sum(g["correct"] for g in called)
        blocks.append(f"Bu partide: {hits}/{len(called)} doğru")
    season_summary = pt.summarize(list(graded.values()))
    if season_summary.get("accuracy") is not None:
        blocks.append(
            f"Sezon ({season}): {season_summary['games_graded']} maç, isabet {pct(season_summary['accuracy'])}, "
            f"ev sahibi bazı {pct(season_summary['home_baseline_accuracy'])}, "
            f"fark MAE {season_summary['mae_margin']}, toplam MAE {season_summary['mae_total']}\n{SITE_URL}"
        )
    return "\n\n".join(blocks)


def failure_message() -> str:
    server = os.environ.get("GITHUB_SERVER_URL", "https://github.com")
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    run_id = os.environ.get("GITHUB_RUN_ID", "")
    workflow = html.escape(os.environ.get("GITHUB_WORKFLOW", "workflow"))
    url = f"{server}/{repo}/actions/runs/{run_id}" if repo and run_id else ""
    return f"<b>Hata:</b> {workflow} çalışması başarısız oldu.\n{url}".strip()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("kind", choices=["snapshot", "results", "failure", "test"])
    parser.add_argument("--base", help="Commit to compare against (snapshot, results)")
    parser.add_argument("--season", default=None)
    parser.add_argument("--print", action="store_true", help="Print the message instead of sending it")
    args = parser.parse_args()
    if args.kind in ("snapshot", "results") and not args.base:
        parser.error("--base is required")

    try:
        if args.kind in ("snapshot", "results"):
            if IMPORT_ERROR is not None:
                raise IMPORT_ERROR
            season = normalize_season(args.season or get_default_season())
            build = snapshot_message if args.kind == "snapshot" else results_message
            text = build(season, args.base)
        elif args.kind == "failure":
            text = failure_message()
        else:
            now = datetime.now(LOCAL_TZ).strftime("%d.%m.%Y %H:%M")
            text = f"<b>nbaModelApp</b> bildirimleri çalışıyor ({now} TR)."
    except Exception as exc:
        print(f"Could not build the {args.kind} notification: {type(exc).__name__}: {exc}")
        return 0
    if not text:
        print(f"Nothing new for a {args.kind} notification.")
        return 0
    if args.print:
        print(text)
        return 0
    send(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
