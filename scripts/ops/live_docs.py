#!/usr/bin/env python3
"""Keep the site's live documents current in the Cloudflare Worker between Pages builds.

The public site is built by pages.yml a few times a day; between builds the paper ledger gets new
pre-tip records and the official injury report changes statuses. Those few documents (listed by
``export_live`` in build_static_site.py) are stored in the Worker "nba-live" (PUT /docs, kept by the
DocStore object in cloudflare/live-relay/src/docs.js); the site asks the Worker first and falls back to
its own copy (frontend/src/lib/staticData.ts).

upload   Send the live documents a full export wrote (pages.yml, after build_static_site.py):
         every path in ``<dir>/_live_docs.json``.
refresh  Compare the Worker's site.json with this checkout (snapshot.yml): "ledger" when the ledger
         holds more frozen predictions, "injuries" when the newest official injury report differs in
         content (pages_stale.py) or the day changed; export only those parts and upload them. Prints
         "current" or "updated: <parts>".

Each upload carries the time its export started; the Worker keeps a document only if it is not older
than the stored one, so a slow export finishing after a newer one never puts old data back.
Needs DOCS_WRITE_KEY (the Worker secret of the same name).

Usage:
    PYTHONPATH=. python3 scripts/ops/live_docs.py upload --dir site/api --generated-at 2026-12-13T15:00:00+00:00
    PYTHONPATH=. python3 scripts/ops/live_docs.py refresh --out /tmp/live
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import importlib.util
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

WORKER_URL = "https://nba-live.shyesilbas.workers.dev"
TIMEOUT = 60
# Documents per PUT: one request with all 45 used 7 ms of the Worker's 10 ms CPU limit (free plan).
BATCH = 12


def _load(name: str):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(f"{name}.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def upload(api_dir: Path, paths: list[str], generated_at: str, key: str, worker: str = WORKER_URL) -> dict:
    """PUT the files under ``api_dir`` to the Worker as gzip, BATCH per request; returns the summed answer."""
    total = {"written": 0, "skipped": []}
    for start in range(0, len(paths), BATCH):
        answer = _put(api_dir, paths[start:start + BATCH], generated_at, key, worker)
        total["written"] += answer.get("written") or 0
        total["skipped"] += answer.get("skipped") or []
    return total


def _put(api_dir: Path, paths: list[str], generated_at: str, key: str, worker: str) -> dict:
    manifest = {"generated_at": generated_at, "docs": []}
    files = {}
    for i, rel in enumerate(paths):
        raw = (api_dir / rel).read_bytes()
        manifest["docs"].append({"path": rel, "etag": hashlib.sha256(raw).hexdigest()[:32]})
        files[f"d{i}"] = (f"d{i}.json.gz", gzip.compress(raw, 9, mtime=0), "application/gzip")
    files["manifest"] = (None, json.dumps(manifest), "application/json")
    response = requests.put(
        f"{worker}/docs", files=files, headers={"Authorization": f"Bearer {key}"}, timeout=TIMEOUT
    )
    if response.status_code != 200:
        raise RuntimeError(f"PUT /docs answered {response.status_code}: {response.text[:200]}")
    return response.json()


def worker_site(worker: str = WORKER_URL) -> dict | None:
    """The Worker's copy of site.json, or None when it holds none yet."""
    response = requests.get(f"{worker}/docs/site.json", timeout=20)
    if response.status_code == 404:
        return None
    response.raise_for_status()
    return response.json()


def due_parts(site: dict | None) -> tuple[str, ...]:
    """Which live parts this checkout would change: "ledger", "injuries", both or none."""
    from src.core.season_utils import get_default_season
    from src.ingestion.nba_injury_report import ET

    if not site or site.get("current_season") != get_default_season():
        return ("ledger", "injuries")
    stale = _load("pages_stale")
    parts = []
    if stale.behind_ledger(site):
        parts.append("ledger")
    if site.get("live_date") != datetime.now(ET).date().isoformat() or stale.injury_stale(site):
        parts.append("injuries")
    return tuple(parts)


def refresh(out: Path, key: str, worker: str = WORKER_URL, force: bool = False) -> str:
    build = _load("build_static_site")
    from src.core.season_utils import get_default_season

    site = worker_site(worker)
    parts = build.LIVE_PARTS if force else due_parts(site)
    if not parts:
        return "current"
    generated_at = now_iso()
    started = time.time()
    current = get_default_season()
    ex = build.Exporter(out)
    seasons = ex.client.get(f"{build.DATA}/seasons").json() or []
    build.export_live(ex, current, seasons, (site or {}).get("prediction_days", 2), parts, previous=site)
    paths = json.loads((out / build.LIVE_FILE).read_text(encoding="utf-8"))
    answer = upload(out, paths, generated_at, key, worker)
    print(
        f"live docs: {len(paths)} exported in {time.time() - started:.0f}s, {answer.get('written')} stored, "
        f"{len(answer.get('skipped') or [])} skipped as older; {len(ex.missing)} URLs without data",
        file=sys.stderr,
    )
    return "updated: " + ",".join(parts)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    up = sub.add_parser("upload")
    up.add_argument("--dir", required=True, type=Path, help="The export's api directory")
    up.add_argument("--generated-at", required=True, help="When the export started (ISO time)")
    ref = sub.add_parser("refresh")
    ref.add_argument("--out", required=True, type=Path, help="Scratch directory for the export")
    ref.add_argument("--force", action="store_true", help="Export and upload every part")
    for p in (up, ref):
        p.add_argument("--worker", default=WORKER_URL)
    args = parser.parse_args()

    key = os.environ.get("DOCS_WRITE_KEY", "")
    if not key:
        print("DOCS_WRITE_KEY is not set", file=sys.stderr)
        return 1
    if args.command == "upload":
        paths = json.loads((args.dir / "_live_docs.json").read_text(encoding="utf-8"))
        answer = upload(args.dir, paths, args.generated_at, key, args.worker)
        print(f"live docs: {answer.get('written')} stored, {len(answer.get('skipped') or [])} skipped as older")
        return 0
    print(refresh(args.out, key, args.worker, args.force))
    return 0


if __name__ == "__main__":
    sys.exit(main())
