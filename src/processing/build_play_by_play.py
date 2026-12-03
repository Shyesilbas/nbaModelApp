import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

import pandas as pd
from nba_api.stats.endpoints import playbyplayv3

ROOT = Path(__file__).resolve().parents[2]

if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.ingestion.atomic_io import write_text_atomic
from src.ingestion.nba_api_client import call_nba_api
from src.processing.pbp_payload import clean_value, payload_from_actions


def pick(row: pd.Series, *names: str, default: Any = None) -> Any:
    for name in names:
        if name in row.index:
            value = clean_value(row.get(name), None)
            if value is not None:
                return value
    return default


def norm_game_id(value: Any) -> str:
    return str(value).split(".")[0].zfill(10)


def season_token(season: str) -> str:
    return season.replace("-", "_")


def season_from_game_id(game_id: str) -> str | None:
    gid = norm_game_id(game_id)
    if len(gid) < 5 or not gid.startswith("00"):
        return None
    try:
        start_year = 2000 + int(gid[3:5])
    except ValueError:
        return None
    return f"{start_year}-{str(start_year + 1)[-2:]}"


def raw_pbp_dir_for_season(season: str) -> Path:
    return ROOT / "data" / f"season={season}" / "raw" / "play_by_play"


def resolve_game_season(row: dict[str, Any], explicit_season: str | None = None) -> str | None:
    return explicit_season or row.get("SEASON") or season_from_game_id(str(row.get("GAME_ID") or ""))


def finals_prefix_for_season(season: str | None) -> str | None:
    if not season:
        return None
    try:
        return f"004{int(str(season).split('-')[0]) % 100:02d}004"
    except (TypeError, ValueError):
        return None


def row_matches_season_type(row: dict[str, Any], season_type: str, season: str | None) -> bool:
    if str(row.get("SEASON_TYPE")) == season_type:
        return True
    if season_type != "NBA Finals":
        return False
    prefix = finals_prefix_for_season(season or row.get("SEASON"))
    return bool(prefix and norm_game_id(row.get("GAME_ID")).startswith(prefix))


def build_play_by_play_payload(
    game_id: str,
    home_team: str | None,
    away_team: str | None,
    start_period: int,
    end_period: int,
) -> dict[str, Any]:
    pbp = call_nba_api(
        playbyplayv3.PlayByPlayV3,
        game_id=game_id,
        start_period=start_period,
        end_period=end_period,
    )
    df = pbp.get_data_frames()[0]
    if df.empty:
        raise ValueError(f"No play-by-play rows returned for {game_id}")

    return payload_from_actions(df, game_id, home_team, away_team)


def load_game_index(season: str | None = None) -> list[dict[str, Any]]:
    """Schedule + results rows from the pipeline data (one season, or every season)."""
    from src.core.season_utils import discover_seasons
    from src.frontend_store.builders import build_games_feed

    seasons = [season] if season else list(discover_seasons())
    rows: list[dict[str, Any]] = []
    for s in seasons:
        feed = build_games_feed(s)
        rows.extend(feed.astype(object).where(feed.notna(), None).to_dict(orient="records"))
    return rows


def select_games(args: argparse.Namespace) -> list[dict[str, Any]]:
    index = load_game_index(args.season)
    rows_by_gid = {norm_game_id(row.get("GAME_ID")): row for row in index if row.get("GAME_ID")}
    selected: list[dict[str, Any]] = []

    if args.game_id:
        for raw_gid in args.game_id:
            gid = norm_game_id(raw_gid)
            row = dict(rows_by_gid.get(gid, {}))
            row["GAME_ID"] = gid
            row.setdefault("HOME_TEAM_ABBREVIATION", args.home_team)
            row.setdefault("AWAY_TEAM_ABBREVIATION", args.away_team)
            selected.append(row)
    elif args.season:
        selected = [row for row in index if str(row.get("SEASON")) == args.season]
    else:
        raise ValueError("Provide --game-id or --season.")

    if args.season_type:
        allowed = {value.strip() for value in args.season_type}
        selected = [
            row
            for row in selected
            if any(row_matches_season_type(row, season_type, args.season) for season_type in allowed)
        ]

    if args.final_only:
        selected = [row for row in selected if str(row.get("GAME_STATUS", "")).lower() == "final"]

    seen = set()
    deduped = []
    for row in selected:
        gid = norm_game_id(row.get("GAME_ID"))
        if gid in seen:
            continue
        seen.add(gid)
        row["GAME_ID"] = gid
        deduped.append(row)

    deduped.sort(key=lambda row: (str(row.get("GAME_DATE") or ""), str(row.get("GAME_ID") or "")))
    if args.limit:
        deduped = deduped[: args.limit]
    return deduped


def write_payload(payload: dict[str, Any], out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"{payload['game_id']}.json"
    write_text_atomic(json.dumps(payload, indent=2), out_path)
    return out_path


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fetch NBA play-by-play data and cache structured JSON under data/season=*/raw/play_by_play.",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument("--game-id", nargs="+", help="One or more NBA game IDs.")
    target.add_argument("--season", help="Season label, e.g. 2025-26.")
    parser.add_argument("--season-type", action="append", help="Filter season mode by SEASON_TYPE. Repeatable.")
    parser.add_argument("--home-team", help="Fallback home abbreviation for --game-id not found in source.")
    parser.add_argument("--away-team", help="Fallback away abbreviation for --game-id not found in source.")
    parser.add_argument("--out-dir", help="Override output directory for PBP JSON cache. Defaults to data/season=<season>/raw/play_by_play.")
    parser.add_argument("--start-period", type=int, default=1)
    parser.add_argument("--end-period", type=int, default=4)
    parser.add_argument("--limit", type=int, help="Limit number of selected games, useful for smoke tests.")
    parser.add_argument("--sleep", type=float, default=0.6, help="Delay between API calls in seconds.")
    parser.add_argument("--force", action="store_true", help="Overwrite existing cached JSON files.")
    parser.add_argument("--dry-run", action="store_true", help="Print selected games without calling the NBA API.")
    parser.add_argument("--final-only", action=argparse.BooleanOptionalAction, default=True)
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    games = select_games(args)
    out_dir = Path(args.out_dir) if args.out_dir else None

    if not games:
        print("No games selected.")
        return 0

    output_label = out_dir if out_dir else "data/season=<season>/raw/play_by_play"
    print(f"Selected {len(games)} game(s). Output: {output_label}")
    if args.dry_run:
        for idx, row in enumerate(games, start=1):
            gid = norm_game_id(row["GAME_ID"])
            season = resolve_game_season(row, args.season)
            target_dir = out_dir or raw_pbp_dir_for_season(season or "unknown")
            out_path = target_dir / f"{gid}.json"
            status = "exists" if out_path.exists() else "missing"
            print(
                f"[{idx}/{len(games)}] {gid} "
                f"{row.get('AWAY_TEAM_ABBREVIATION') or '?'} @ {row.get('HOME_TEAM_ABBREVIATION') or '?'} "
                f"{row.get('GAME_DATE') or ''} {row.get('SEASON_TYPE') or ''} [{status}]"
            )
        return 0

    written = 0
    skipped = 0
    failed = 0

    for idx, row in enumerate(games, start=1):
        gid = norm_game_id(row["GAME_ID"])
        season = resolve_game_season(row, args.season)
        if not season and not out_dir:
            print(f"  failed {gid}: unable to resolve season for default output path", file=sys.stderr)
            failed += 1
            continue
        target_dir = out_dir or raw_pbp_dir_for_season(str(season))
        out_path = target_dir / f"{gid}.json"
        if out_path.exists() and not args.force:
            print(f"[{idx}/{len(games)}] skip existing {gid}")
            skipped += 1
            continue

        home_team = row.get("HOME_TEAM_ABBREVIATION") or args.home_team
        away_team = row.get("AWAY_TEAM_ABBREVIATION") or args.away_team
        try:
            print(f"[{idx}/{len(games)}] fetching {gid} {away_team or '?'} @ {home_team or '?'}")
            payload = build_play_by_play_payload(
                gid,
                home_team=home_team,
                away_team=away_team,
                start_period=args.start_period,
                end_period=args.end_period,
            )
            path = write_payload(payload, target_dir)
            print(f"  wrote {path} ({len(payload['events'])} events)")
            written += 1
        except Exception as exc:
            print(f"  failed {gid}: {exc}", file=sys.stderr)
            failed += 1

        if args.sleep > 0 and idx < len(games):
            time.sleep(args.sleep)

    print(f"Done. written={written} skipped={skipped} failed={failed}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
