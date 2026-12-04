"""Disk-backed player history: the API reads the rows a game needs instead of holding the league.

The in-memory player frame (all game lines of every season) took about 120 MB of the API's RAM and
grows with each season. A projection only needs the full history of the players on the two rosters
plus the teams' recent games, so the frame is written once to SQLite (by a child process, so the
API never holds it) and each request reads those rows back, a few thousand of them.

Rows keep their original order (``ORDER BY rowid``) and values, so form features computed from the
scoped frame equal the ones computed from the whole frame (tests/test_player_history_db.py).
"""
from __future__ import annotations

import json
import logging
import os
import sqlite3
import subprocess
import sys
import threading
from pathlib import Path

import pandas as pd

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parents[3]
CACHE_DIR = ROOT / "data" / "cache"
TABLE = "history"
_DATETIME = "%Y-%m-%d %H:%M:%S"
# Same window as _filter_recent_active: a team's last 15 game dates decide who counts as active.
RECENT_TEAM_DATES = 15
BUILD_TIMEOUT_S = 300

_build_lock = threading.Lock()


def enabled() -> bool:
    return os.environ.get("NBA_PLAYER_HISTORY_DB", "1") != "0"


def db_path(season: str) -> Path:
    return CACHE_DIR / f"player_history_{season}.sqlite"


def _key_text(cache_key: tuple) -> str:
    return json.dumps(cache_key)


def _stored_key(path: Path) -> str | None:
    if not path.exists():
        return None
    try:
        conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
        try:
            row = conn.execute("SELECT value FROM meta WHERE name = 'key'").fetchone()
        finally:
            conn.close()
    except sqlite3.Error:
        return None
    return row[0] if row else None


def write_history(frame: pd.DataFrame, season: str, cache_key: tuple) -> Path:
    """Write ``frame`` (the normalized player frame) next to its source-file key; atomic replace."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = db_path(season)
    tmp = path.with_suffix(".sqlite.tmp")
    tmp.unlink(missing_ok=True)

    dtypes = {c: ("object" if isinstance(t, pd.CategoricalDtype) else str(t)) for c, t in frame.dtypes.items()}
    out = frame.copy()
    for col, dtype in dtypes.items():
        if isinstance(frame[col].dtype, pd.CategoricalDtype):
            out[col] = out[col].astype(object)
        elif dtype.startswith("datetime64"):
            out[col] = out[col].dt.strftime(_DATETIME)
        elif dtype == "bool":
            out[col] = out[col].astype(int)

    conn = sqlite3.connect(tmp)
    try:
        out.to_sql(TABLE, conn, index=False)
        conn.execute(f"CREATE INDEX idx_player ON {TABLE}(PLAYER_ID, GAME_DATE)")
        conn.execute(f"CREATE INDEX idx_team ON {TABLE}(TEAM_ABBREVIATION, GAME_DATE)")
        conn.execute("CREATE TABLE meta (name TEXT PRIMARY KEY, value TEXT)")
        conn.execute("INSERT INTO meta VALUES ('key', ?)", (_key_text(cache_key),))
        conn.execute("INSERT INTO meta VALUES ('dtypes', ?)", (json.dumps(dtypes),))
        conn.commit()
    finally:
        conn.close()
    os.replace(tmp, path)
    return path


class PlayerHistoryDB:
    """Read side: ``scoped`` returns the rows a game's projection can touch."""

    def __init__(self, path: Path, key_text: str):
        self.path = path
        self.token = f"{path.name}:{key_text}"
        conn = self._connect()
        try:
            self.dtypes = json.loads(conn.execute("SELECT value FROM meta WHERE name = 'dtypes'").fetchone()[0])
        finally:
            conn.close()

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(f"file:{self.path}?mode=ro", uri=True)

    def scoped(self, pred_dt, teams: dict) -> pd.DataFrame:
        """Rows before ``pred_dt`` for the players of each team in ``teams`` ({team: active ids or None}).

        A team's players are those whose latest game was for it, plus its listed roster; each comes
        with the whole history (form is rolled over all of it). The team's rows from its last
        ``RECENT_TEAM_DATES`` game dates come too, for the recently-active filter.
        """
        cutoff = pd.Timestamp(pred_dt).strftime(_DATETIME)
        conn = self._connect()
        try:
            wanted: set[int] = set()
            recent_from: list[tuple[str, str]] = []
            for team, active in teams.items():
                latest = conn.execute(
                    f"SELECT PLAYER_ID FROM (SELECT PLAYER_ID, TEAM_ABBREVIATION, MAX(GAME_DATE) FROM {TABLE} "
                    "WHERE GAME_DATE < ? GROUP BY PLAYER_ID) WHERE TEAM_ABBREVIATION = ?",
                    (cutoff, team),
                ).fetchall()
                wanted.update(int(r[0]) for r in latest)
                # The lowest id ever on the team is the template row a roster without history is built
                # from (first row of the id-sorted form rows), so its row has to be there too.
                lowest = conn.execute(
                    f"SELECT MIN(PLAYER_ID) FROM {TABLE} WHERE TEAM_ABBREVIATION = ? AND GAME_DATE < ?",
                    (team, cutoff),
                ).fetchone()[0]
                if lowest is not None:
                    wanted.add(int(lowest))
                wanted.update(int(p) for p in (active or ()))
                dates = conn.execute(
                    f"SELECT DISTINCT GAME_DATE FROM {TABLE} WHERE TEAM_ABBREVIATION = ? AND GAME_DATE < ? "
                    "ORDER BY GAME_DATE DESC LIMIT ?",
                    (team, cutoff, RECENT_TEAM_DATES),
                ).fetchall()
                if dates:
                    recent_from.append((team, dates[-1][0]))
            ids = ",".join(str(p) for p in sorted(wanted)) or "NULL"
            clauses = " OR (TEAM_ABBREVIATION = ? AND GAME_DATE >= ?)" * len(recent_from)
            params: list = [cutoff]
            for team, first in recent_from:
                params += [team, first]
            frame = pd.read_sql_query(
                f"SELECT * FROM {TABLE} WHERE GAME_DATE < ? AND (PLAYER_ID IN ({ids}){clauses}) ORDER BY rowid",
                conn,
                params=params,
            )
        finally:
            conn.close()
        frame = self._restore_dtypes(frame)
        frame.attrs["history_token"] = self.token
        return frame

    def _restore_dtypes(self, frame: pd.DataFrame) -> pd.DataFrame:
        for col, dtype in self.dtypes.items():
            if col not in frame.columns:
                continue
            if dtype.startswith("datetime64"):
                frame[col] = pd.to_datetime(frame[col]).astype(dtype)
            elif dtype in ("object", "str", "string") or dtype.startswith("category"):
                continue
            else:
                try:
                    frame[col] = frame[col].astype(dtype)
                except (TypeError, ValueError):
                    pass  # a column with gaps stays as SQLite returned it
        return frame


def open_history(season: str, cache_key: tuple) -> PlayerHistoryDB:
    """The history for these source files, building it in a child process when missing or stale."""
    path = db_path(season)
    key = _key_text(cache_key)
    if _stored_key(path) != key:
        with _build_lock:
            if _stored_key(path) != key:
                logger.info("Building player history store for %s", season)
                env = {**os.environ, "PYTHONPATH": str(ROOT), "NBA_PLAYER_HISTORY_DB": "0"}
                result = subprocess.run(
                    [sys.executable, "-m", "src.api.services.player_history_db", season],
                    cwd=ROOT, env=env, capture_output=True, text=True, timeout=BUILD_TIMEOUT_S,
                )
                if result.returncode != 0:
                    raise RuntimeError(f"player history build failed: {result.stderr.strip()[-300:]}")
                if _stored_key(path) != key:
                    raise RuntimeError("player history store does not match the current source files")
    return PlayerHistoryDB(path, key)


def _main(season: str) -> None:
    from . import player_projection as pp

    frame = pp._load_player_dataset(season)
    key = pp._player_sources(season)[-1]
    write_history(frame, season, key)


if __name__ == "__main__":
    _main(sys.argv[1])
