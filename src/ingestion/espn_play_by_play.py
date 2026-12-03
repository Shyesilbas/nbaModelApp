"""ESPN play-by-play in the stats.nba.com payload format, for the cloud (no stats.nba.com access).

``espn_pbp_payload`` maps an ESPN game summary's plays onto the PlayByPlayV3 column layout and runs
the same ``payload_from_actions`` that builds the locally cached files, so quarter scores, per-player
quarter lines, assists, steals, blocks and substitutions come out in the shape the frontend store
expects. ESPN credits a steal or block inside the turnover or missed shot; it becomes its own row
here, as stats.nba.com lists it. Player ids resolve to NBA ids the same way the ESPN box score
ingestion does (``resolve_player_id``), so they match the cloud's box score rows.

This is separate from ``_build_pbp_payload_from_espn`` in ``espn_games_fetcher.py``, whose output
feeds the play-by-play situational model features and is left unchanged.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

import pandas as pd

from src.ingestion.espn_games_fetcher import (
    _normalize_clock,
    _to_int,
    normalize_espn_abbr,
    resolve_player_id,
)
from src.processing.pbp_payload import payload_from_actions

# ESPN play types that stats.nba.com books as turnovers although the type text does not say so.
TURNOVER_TYPES = {
    "traveling", "double dribble", "discontinued dribble", "offensive goaltending", "palming",
    "backcourt", "3-second", "5-second", "8-second", "24-second", "lane violation",
}


def _family_name(display_name: str) -> str:
    """stats.nba.com names the acting player by family name ("Carter Jr.", "Washington")."""
    parts = str(display_name or "").strip().split(" ", 1)
    return parts[1] if len(parts) == 2 else parts[0]


def _iso_clock(display_value: Any) -> str:
    minutes, seconds = _normalize_clock(display_value).split(":")
    return f"PT{int(minutes):02d}M{int(seconds):02d}.00S"


def _athletes(summary: Dict[str, Any], player_lookup: Dict[str, int]) -> Dict[str, Dict[str, Any]]:
    """ESPN athlete id -> NBA id, family name and team, from the summary's box score."""
    athletes: Dict[str, Dict[str, Any]] = {}
    for group in (summary.get("boxscore") or {}).get("players") or []:
        team = normalize_espn_abbr((group.get("team") or {}).get("abbreviation", ""))
        for stats in group.get("statistics") or []:
            for row in stats.get("athletes") or []:
                athlete = row.get("athlete") or {}
                espn_id = str(athlete.get("id") or "")
                name = athlete.get("displayName") or ""
                if not espn_id or espn_id in athletes:
                    continue
                nba_id, _ = resolve_player_id(name, espn_id, player_lookup)
                athletes[espn_id] = {"id": nba_id, "name": _family_name(name), "team": team}
    return athletes


def _team_ids(summary: Dict[str, Any]) -> Dict[str, str]:
    ids: Dict[str, str] = {}
    for comp in ((summary.get("header") or {}).get("competitions") or [{}])[0].get("competitors") or []:
        tid = str(comp.get("id") or (comp.get("team") or {}).get("id") or "")
        abbr = normalize_espn_abbr((comp.get("team") or {}).get("abbreviation", ""))
        if tid and abbr:
            ids[tid] = abbr
    return ids


def espn_action_rows(summary: Dict[str, Any], home_abbr: str, away_abbr: str,
                     player_lookup: Dict[str, int]) -> pd.DataFrame:
    """ESPN plays as PlayByPlayV3-style rows (see ``payload_from_actions`` for the columns)."""
    athletes = _athletes(summary, player_lookup)
    team_of = _team_ids(summary)
    other = {home_abbr: away_abbr, away_abbr: home_abbr}
    rows: List[Dict[str, Any]] = []

    def name(espn_id: Optional[str]) -> Optional[str]:
        return athletes.get(espn_id, {}).get("name") if espn_id else None

    def row(play, action, sub, team, espn_id, description, assist=None):
        info = athletes.get(espn_id or "", {})
        rows.append({
            "period": _to_int((play.get("period") or {}).get("number"), default=1),
            "clock": _iso_clock((play.get("clock") or {}).get("displayValue")),
            "actionType": action,
            "subType": sub,
            "teamTricode": info.get("team") or team,
            "playerName": info.get("name"),
            "personId": info.get("id"),
            "description": description,
            "scoreHome": _to_int(play.get("homeScore"), default=0),
            "scoreAway": _to_int(play.get("awayScore"), default=0),
            "assistName": assist,
        })

    # ESPN lists plays in game order; sequenceNumber is not chronological in every game.
    for play in summary.get("plays") or []:
        kind = " ".join(str((play.get("type") or {}).get("text") or "").split())
        low = kind.lower()
        text = str(play.get("text") or "").lower()
        ids = [str((p.get("athlete") or {}).get("id") or "") or None for p in play.get("participants") or []]
        first, second = (ids + [None, None])[:2]
        team = team_of.get(str((play.get("team") or {}).get("id") or ""))
        actor = name(first) or (team or "")
        scoring = bool(play.get("scoringPlay"))

        if low in ("jumpball", "jump ball"):
            tip = name(ids[2]) if len(ids) > 2 else None
            row(play, "Jump Ball", "", team, first, f"Jump Ball {actor} vs. {name(second) or ''}: Tip to {tip or ''}")
        elif play.get("shootingPlay") and "free throw" in low:
            sub = kind.replace(" - ", " ")
            row(play, "Free Throw", sub, team, first, f"{'' if scoring else 'MISS '}{actor} {sub}")
        elif play.get("shootingPlay"):
            three = _to_int(play.get("pointsAttempted"), default=0) == 3
            shot = f"3PT {kind}" if three else kind
            if scoring:
                assist = name(second) if second else None
                row(play, "Made Shot", kind, team, first, f"{actor} {shot}" + (f" ({assist} AST)" if assist else ""), assist)
            else:
                row(play, "Missed Shot", kind, team, first, f"MISS {actor} {shot}")
                if second and "block" in text:
                    row(play, "", "", other.get(team), second, f"{name(second)} BLOCK")
        elif "rebound" in low:
            row(play, "Rebound", kind, team, first, f"{actor} REBOUND")
        elif "turnover" in low or low in TURNOVER_TYPES:
            row(play, "Turnover", kind, team, first, f"{actor} {kind}")
            if second and "steal" in text:
                row(play, "", "", other.get(team), second, f"{name(second)} STEAL")
        elif "foul" in low:
            row(play, "Foul", kind, team, first, f"{actor} {kind}")
        elif low == "substitution":
            # stats.nba.com books the player leaving and names the one entering in the text.
            row(play, "Substitution", "", team, second, f"SUB: {name(first) or ''} FOR {name(second) or ''}")
        elif "timeout" in low:
            row(play, "Timeout", kind, team, None, f"{team or ''} {kind}")
        elif low in ("end period", "end game"):
            row(play, "period", "end", None, None, kind)
        else:
            row(play, kind, "", team, first, f"{actor} {kind}")
    return pd.DataFrame(rows)


def espn_pbp_payload(summary: Dict[str, Any], game_id: str, home_abbr: str, away_abbr: str,
                     player_lookup: Dict[str, int]) -> Optional[Dict[str, Any]]:
    """The cached play-by-play payload for one game, or None when ESPN has no plays."""
    actions = espn_action_rows(summary, home_abbr, away_abbr, player_lookup)
    if actions.empty:
        return None
    return payload_from_actions(actions, str(game_id).zfill(10), home_abbr, away_abbr)


def espn_summary_cache(summary: Dict[str, Any], game_id: str) -> Dict[str, Any]:
    """Arena and officials in the shape of the stats.nba.com game summary cache (raw/game_summaries)."""
    info = summary.get("gameInfo") or {}
    venue = info.get("venue") or {}
    address = venue.get("address") or {}
    officials = [o.get("displayName") for o in info.get("officials") or [] if o.get("displayName")]
    return {
        "game_id": str(game_id).zfill(10),
        "arena": {"name": venue.get("fullName"), "city": address.get("city"), "state": address.get("state")},
        "officials": [{"name": name, "raw_name": name} for name in officials],
    }


def fetch_espn_extras(games: pd.DataFrame, season: str, root, sleep_seconds: float = 0.25) -> Dict[str, int]:
    """Write raw/play_by_play and raw/game_summaries files from ESPN for the given finished games.

    ``games`` needs GAME_ID, GAME_DATE, HOME_TEAM_ABBREVIATION and AWAY_TEAM_ABBREVIATION. A game
    ESPN has no final event or no plays for is skipped and counted.
    """
    import json
    import time
    from pathlib import Path

    from src.ingestion.atomic_io import write_text_atomic
    from src.ingestion.espn_games_fetcher import (
        fetch_espn_final_events_for_date,
        fetch_espn_game_summary,
        load_player_id_lookup,
    )

    base = Path(root) / "data" / f"season={season}" / "raw"
    lookup = load_player_id_lookup(season)
    counts = {"pbp": 0, "summaries": 0, "skipped": 0}
    for game_date, group in games.groupby(games["GAME_DATE"].astype(str).str[:10], sort=True):
        try:
            events = fetch_espn_final_events_for_date(game_date)
        except Exception:
            counts["skipped"] += len(group)
            continue
        for row in group.itertuples():
            gid = str(row.GAME_ID).split(".")[0].zfill(10)
            home, away = str(row.HOME_TEAM_ABBREVIATION), str(row.AWAY_TEAM_ABBREVIATION)
            event_id = events.get((home, away))
            if not event_id:
                counts["skipped"] += 1
                continue
            time.sleep(sleep_seconds)
            try:
                summary = fetch_espn_game_summary(event_id)
                payload = espn_pbp_payload(summary, gid, home, away, lookup)
            except Exception:
                counts["skipped"] += 1
                continue
            if payload is None:
                counts["skipped"] += 1
                continue
            write_text_atomic(json.dumps(payload, indent=2), base / "play_by_play" / f"{gid}.json")
            write_text_atomic(json.dumps(espn_summary_cache(summary, gid), indent=2), base / "game_summaries" / f"{gid}.json")
            counts["pbp"] += 1
            counts["summaries"] += 1
    return counts
