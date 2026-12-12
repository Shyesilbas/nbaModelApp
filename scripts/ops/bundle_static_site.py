#!/usr/bin/env python3
"""Pack the closed seasons' per-game files of a static export into a few bundles before deploying.

The static export (``build_static_site.py``) writes three small files per finished game: detail,
play-by-play and quarters (``frontend-data-api/<kind>/<GAME_ID>/season_<season>.json``, about 10 KB
each). Closed seasons never change, yet they made up about 10,400 of the site's 13,000 files, and the
hosting has a per-deployment file limit (Cloudflare Pages: 20,000). This step runs on the copy that is
deployed, never on the export kept in the ``demo-data`` release (incremental exports and the ESPN
backfill keep working on single files).

Each closed season's games are grouped by GAME_ID without its last two digits (100 consecutive games
of one season type), so the frontend derives the bundle from the GAME_ID alone:

    frontend-data-api/bundles/<kind>/<season>/<GAME_ID[:-2]>.json   {"<GAME_ID>": <payload>, ...}
    frontend-data-api/bundles/index.json                            {"seasons": [...], "kinds": [...]}

A bundle is about 1.2 MB of JSON and 120 KB on the wire (the host compresses it). The frontend reader
is ``staticPath``'s companion in frontend/src/lib/staticData.ts (``bundleFor``); tests/test_static_site.py
pins both sides.

Usage:
    python3 scripts/ops/bundle_static_site.py --api frontend/dist/api --current 2026-27
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

KINDS = ("games", "play-by-play", "game-quarters")
DATA = "frontend-data-api"
_FILE = re.compile(r"^season_(\d{4}-\d{2})\.json$")


def bundle_key(game_id: str) -> str:
    """Bundle a game belongs to: its GAME_ID without the last two digits (mirrors ``bundleFor``)."""
    return game_id[:-2]


def bundle_file(kind: str, season: str, game_id: str) -> str:
    return f"{DATA}/bundles/{kind}/{season}/{bundle_key(game_id)}.json"


def bundle(api: Path, current: str) -> dict:
    groups: dict[str, dict[str, object]] = defaultdict(dict)
    sources: list[Path] = []
    seasons: set[str] = set()
    for kind in KINDS:
        base = api / DATA / kind
        if not base.is_dir():
            continue
        for game_dir in base.iterdir():
            if not game_dir.is_dir():
                continue
            for path in game_dir.iterdir():
                match = _FILE.match(path.name)
                if not match or match.group(1) >= current:
                    continue
                season = match.group(1)
                groups[bundle_file(kind, season, game_dir.name)][game_dir.name] = json.loads(path.read_text(encoding="utf-8"))
                sources.append(path)
                seasons.add(season)
    for rel, entries in groups.items():
        out = api / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(entries, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    for path in sources:
        path.unlink()
        if not any(path.parent.iterdir()):
            path.parent.rmdir()
    index = {"seasons": sorted(seasons), "kinds": list(KINDS)}
    (api / DATA / "bundles").mkdir(parents=True, exist_ok=True)
    (api / DATA / "bundles" / "index.json").write_text(json.dumps(index), encoding="utf-8")
    return {"files": len(sources), "bundles": len(groups), "seasons": sorted(seasons)}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--api", required=True, type=Path, help="The deployed copy's api/ directory")
    parser.add_argument("--current", required=True, help="Current season (kept as single files), e.g. 2026-27")
    args = parser.parse_args()
    result = bundle(args.api, args.current)
    total = sum(1 for p in args.api.rglob("*") if p.is_file())
    print(f"Bundled {result['files']} game files of {', '.join(result['seasons']) or 'no season'} "
          f"into {result['bundles']} bundles; {total} files left under {args.api}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
