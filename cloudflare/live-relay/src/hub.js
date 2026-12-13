// Live push hub: one Durable Object that keeps the WebSocket of every open live game page and sends it
// each change, so the number of viewers no longer sets the number of Worker requests.
//
// - One object for all games (not one per game): it is awake only while someone watches, and the free
//   plan's daily duration allowance (13,000 GB-s) covers one object for a whole night, not a dozen.
// - Each socket is tagged with its ESPN event id. An alarm every POLL_MS fetches the summary of each
//   game that has a socket, trims it to what the site reads and, when it changed, sends it on.
// - First message is the whole game ("full", with its sequence number). Later ones are a "patch" that
//   carries only the fields that changed since the previous sequence number (`diff`): a new play and a
//   few box score cells are 1-3 KB instead of the whole box score. A client that sees a gap in the
//   numbers reconnects and gets "full" again, so a page cannot drift.
// - Clients that connect without `v=2` (pages still running the code from before patches) get the
//   older "delta" message instead (`legacyMessage`); drop it once no such page can be open.
// - Each game is checked as often as it can change (`delayFor`): every 2 s in play, every 10 s in the
//   short breaks, not at all for the first 13 minutes of halftime (it lasts 15), every 30 s before
//   tip-off and after the final. The alarm sleeps until the next game is due or a heartbeat is.
// - The fixture list subscribes to a day's scoreboard the same way (`?board=YYYYMMDD&v=2`, tag
//   `sb:YYYYMMDD`): fetched once for every viewer, trimmed to what the list reads, every 5 s while a
//   game is on, 30 s once a tip-off time has passed and that game has not started yet (NBA games tip a
//   few minutes late), 60 s otherwise.
// - Draft, StatPick and the profile day windows subscribe to a day's box scores (`?box=YYYYMMDD&v=2`,
//   tag `bx:YYYYMMDD`): every game of the day that has tipped off, cut to header and player stat rows,
//   refetched every 15 s while a game is on (a finished game is not fetched again), 60 s otherwise.
// - Cloudflare evicts the object from memory when it idles for a few seconds (sockets stay open).
//   Before a wait of SNAPSHOT_MIN_MS or more the latest copy and its sequence number go to storage, so
//   the next check still sends a small patch instead of the whole feed to every page.
// - With no socket left the alarm is not set again, snapshots are dropped and the object sleeps.

const POLL_MS = 2_000;
/** Quarter breaks (about 2 minutes) and the last minutes of halftime. */
const BREAK_POLL_MS = 10_000;
/** Halftime is 15 minutes: nothing happens in the first 13, the last 2 are polled every 10 s. */
const HALFTIME_QUIET_MS = 13 * 60_000;
/** Pre-game and finished games change rarely. */
const IDLE_POLL_MS = 30_000;
/**
 * Scoreboard while a game is on, while a game is past its tip-off time but not started (same pace as
 * the heartbeat, so it adds no alarms), and otherwise. The list only subscribes once a tip-off time
 * has passed, so nothing earlier is needed.
 */
const BOARD_LIVE_MS = 5_000;
const BOARD_DUE_MS = 30_000;
const BOARD_IDLE_MS = 60_000;
const BOARD_PREFIX = "sb:";
const BOX_PREFIX = "bx:";
/** Waits at least this long may outlast the object's memory: keep a snapshot in storage. */
const SNAPSHOT_MIN_MS = 8_000;
const SNAP_PREFIX = "snap:";
/** Day box scores while a game is on. */
const BOX_LIVE_MS = 15_000;
/** Keeps idle sockets (halftime) from being closed by proxies; clients ignore it. */
const HEARTBEAT_MS = 30_000;
const FULL_EVERY = 20;
/** Tag on sockets that understand "patch" messages. */
const PATCH_TAG = "p2";
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";

/** The parts of ESPN's summary the site reads (frontend/src/api/liveGame.ts parseLiveGame). */
function trim(body) {
  return {
    header: body.header ?? null,
    boxscore: body.boxscore ?? null,
    plays: body.plays ?? [],
    winprobability: body.winprobability ?? [],
  };
}

/** A scoreboard event cut to what the list reads (frontend/src/api/liveGame.ts parseScoreboard). */
function trimEvent(e) {
  const c = e.competitions?.[0] ?? {};
  return {
    id: e.id,
    status: e.status ?? null,
    competitions: [
      {
        date: c.date ?? null,
        status: c.status ?? null,
        competitors: (c.competitors ?? []).map((t) => ({
          id: t.id,
          homeAway: t.homeAway,
          score: t.score,
          linescores: (t.linescores ?? []).map((l) => ({ value: l.value, displayValue: l.displayValue })),
          records: (t.records ?? t.record ?? []).filter((r) => r.type === "total").map((r) => ({ type: r.type, summary: r.summary })),
          team: { id: t.team?.id, abbreviation: t.team?.abbreviation, displayName: t.team?.displayName },
        })),
      },
    ],
  };
}

/** A game summary cut to what Draft and StatPick read (frontend parseLiveGame: header, player rows). */
function trimBox(body, event) {
  return {
    header: { competitions: [trimEvent(event).competitions[0]] },
    boxscore: {
      players: (body.boxscore?.players ?? []).map((group) => ({
        team: { id: group.team?.id },
        statistics: (group.statistics ?? []).map((st) => ({
          names: st.names ?? st.labels ?? [],
          athletes: (st.athletes ?? []).map((row) => ({
            athlete: { id: row.athlete?.id, displayName: row.athlete?.displayName, shortName: row.athlete?.shortName },
            stats: row.stats ?? [],
            starter: row.starter,
            active: row.active,
          })),
        })),
      })),
    },
  };
}

const isBoard = (key) => key.startsWith(BOARD_PREFIX);
const isBox = (key) => key.startsWith(BOX_PREFIX);
const boxState = (g) => g.header?.competitions?.[0]?.status?.type?.state;
const statusOf = (game) => game.header?.competitions?.[0]?.status?.type ?? {};

const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

/**
 * Smallest description of how `a` became `b`, or undefined when equal. Forms:
 * `{"=": value}` replace; `{"o": {key: patch}, "x": [removed keys]}` object; `{"a": {index: patch},
 * "l": length}` array (new items are replacements past the old end). An array patch larger than the
 * array itself is sent as a replacement. Applied by frontend/src/api/livePush.ts applyPatch.
 */
export function diff(a, b) {
  if (a === b) return undefined;
  if (Array.isArray(a) && Array.isArray(b)) {
    const changes = {};
    let any = a.length !== b.length;
    for (let i = 0; i < b.length; i += 1) {
      const d = i < a.length ? diff(a[i], b[i]) : { "=": b[i] };
      if (d !== undefined) {
        changes[i] = d;
        any = true;
      }
    }
    if (!any) return undefined;
    const patch = { a: changes, l: b.length };
    return JSON.stringify(patch).length < JSON.stringify(b).length ? patch : { "=": b };
  }
  if (isObject(a) && isObject(b)) {
    const changes = {};
    const removed = [];
    let any = false;
    for (const k of Object.keys(b)) {
      const d = k in a ? diff(a[k], b[k]) : { "=": b[k] };
      if (d !== undefined) {
        changes[k] = d;
        any = true;
      }
    }
    for (const k of Object.keys(a)) {
      if (!(k in b)) {
        removed.push(k);
        any = true;
      }
    }
    if (!any) return undefined;
    return removed.length ? { o: changes, x: removed } : { o: changes };
  }
  return { "=": b };
}

/** Milliseconds until a game is worth fetching again, from its status (and when halftime began). */
function delayFor(entry, now) {
  if (entry.box) {
    return Object.values(entry.game.games ?? {}).some((g) => boxState(g) === "in") ? BOX_LIVE_MS : BOARD_IDLE_MS;
  }
  if (entry.board) {
    const events = entry.game.events ?? [];
    if (events.some((e) => e.status?.type?.state === "in")) return BOARD_LIVE_MS;
    const due = events.some(
      (e) => e.status?.type?.state === "pre" && Date.parse(e.competitions?.[0]?.date ?? "") <= now,
    );
    return due ? BOARD_DUE_MS : BOARD_IDLE_MS;
  }
  const { state, name } = statusOf(entry.game);
  if (state !== "in") return IDLE_POLL_MS;
  if (name === "STATUS_HALFTIME") return Math.max(BREAK_POLL_MS, entry.breakSince + HALFTIME_QUIET_MS - now);
  if (name === "STATUS_END_PERIOD") return BREAK_POLL_MS;
  return POLL_MS;
}

export class LiveHub {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    /** eventId -> { game, text, playIds, updates, checkedAt } */
    this.games = new Map();
    this.lastBeat = 0;
  }

  async fetch(request) {
    const params = new URL(request.url).searchParams;
    const board = params.get("board");
    const box = params.get("box");
    const patches = params.get("v") === "2";
    // Key of what this socket follows: an ESPN event id, "sb:" + a scoreboard day or "bx:" + a box
    // score day (the day feeds need patches).
    let eventId;
    if (board !== null || box !== null) {
      const day = board ?? box;
      if (!/^\d{8}$/.test(day) || !patches) return new Response("Bad day", { status: 400 });
      eventId = (board !== null ? BOARD_PREFIX : BOX_PREFIX) + day;
    } else {
      eventId = params.get("event") ?? "";
      if (!/^\d{1,12}$/.test(eventId)) return new Response("Bad event id", { status: 400 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, patches ? [eventId, PATCH_TAG] : [eventId]);

    // Answer at once: from memory when another page already follows this game, else fetched now.
    if (!this.games.has(eventId)) {
      try {
        await this.refresh(eventId);
      } catch (err) {
        server.send(JSON.stringify({ type: "error", message: String(err.message ?? err) }));
      }
    }
    // Read the stored copy, not refresh's answer: refresh returns null when nothing changed, which is
    // what a second page opening the same game at the same moment gets.
    const entry = this.games.get(eventId);
    if (entry) server.send(JSON.stringify({ type: "full", seq: entry.seq, game: entry.game }));
    // A new game must not wait for an alarm set far ahead (another game at halftime).
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null || alarm > Date.now() + POLL_MS) await this.ctx.storage.setAlarm(Date.now() + POLL_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Fetch one game, remember it, and return what changed (null when nothing did). */
  async refresh(eventId) {
    const base = this.env.ESPN_BASE || ESPN;
    const board = isBoard(eventId);
    const box = isBox(eventId);
    let before = this.games.get(eventId);
    if (!before) {
      // Memory lost since the last check: start from the stored snapshot when there is one.
      const snap = await this.ctx.storage.get(SNAP_PREFIX + eventId);
      if (snap) {
        const old = JSON.parse(snap.text);
        before = {
          game: old,
          text: snap.text,
          seq: snap.seq,
          updates: 0,
          saved: true,
          playIds: board || box ? [] : (old.plays ?? []).map((p) => String(p.id)),
        };
      }
    }
    const get = async (url) => {
      const res = await fetch(url, {
        cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 1, "400-599": 0 } },
      });
      if (!res.ok) throw new Error(`ESPN answered ${res.status}`);
      return res.json();
    };
    let game;
    if (board || box) {
      const body = await get(`${base}/scoreboard?dates=${eventId.slice(BOARD_PREFIX.length)}`);
      if (board) {
        game = { events: (body.events ?? []).map(trimEvent) };
      } else {
        const games = {};
        await Promise.all(
          (body.events ?? [])
            .filter((e) => e.status?.type?.state !== "pre")
            .map(async (e) => {
              const id = String(e.id);
              const known = before?.game.games?.[id];
              // A finished game's box score no longer changes: keep the copy already fetched as final.
              if (known && boxState(known) === "post") {
                games[id] = known;
                return;
              }
              try {
                games[id] = trimBox(await get(`${base}/summary?event=${id}`), e);
              } catch (err) {
                console.log(`hub: box ${id} ${err.message ?? err}`);
                if (known) games[id] = known; // keep the last copy over a failed fetch
              }
            }),
        );
        game = { games };
      }
    } else {
      game = trim(await get(`${base}/summary?event=${eventId}`));
    }
    const text = JSON.stringify(game);
    const now = Date.now();
    const halftime = !board && !box && statusOf(game).name === "STATUS_HALFTIME";
    // Halftime start is kept in storage too: the object may sleep between checks and lose memory,
    // and restarting the quiet stretch would miss the start of the second half.
    const halfKey = `half:${eventId}`;
    let breakSince = null;
    if (halftime) {
      breakSince = before?.breakSince ?? (await this.ctx.storage.get(halfKey)) ?? now;
      if (!before?.breakSince) await this.ctx.storage.put(halfKey, breakSince);
    } else if (before?.breakSince) {
      await this.ctx.storage.delete(halfKey);
    }
    const entry = {
      game,
      text,
      board,
      box,
      playIds: board || box ? [] : game.plays.map((p) => String(p.id)),
      updates: before ? before.updates : 0,
      seq: before ? before.seq + (before.text === text ? 0 : 1) : 1,
      checkedAt: now,
      // When halftime was first seen, so its quiet stretch is measured from the buzzer.
      breakSince,
    };
    entry.nextAt = now + delayFor(entry, now);
    entry.saved = Boolean(before?.saved) && before.text === text;
    if (!entry.saved && entry.nextAt - now >= SNAPSHOT_MIN_MS) {
      try {
        await this.ctx.storage.put(SNAP_PREFIX + eventId, { text, seq: entry.seq });
        entry.saved = true;
      } catch (err) {
        console.log(`hub: snapshot ${eventId} ${err.message ?? err}`); // too large: memory only
      }
    }
    this.games.set(eventId, entry);
    if (before && before.text === text) return null;
    if (before) delete before.changedFrom; // keep one step of history, not a chain
    entry.changedFrom = before ?? null;
    return entry;
  }

  /** Patch from the previous version to this one, for sockets tagged PATCH_TAG. */
  patchFor(entry) {
    const before = entry.changedFrom;
    if (!before) return { type: "full", seq: entry.seq, game: entry.game };
    return { type: "patch", from: before.seq, seq: entry.seq, patch: diff(before.game, entry.game) ?? {} };
  }

  /** Older "delta" message for pages from before patches. */
  legacyMessage(entry) {
    const before = entry.changedFrom;
    entry.updates += 1;
    const old = before?.playIds ?? [];
    // Plays only appended since last time: a delta is enough.
    const appended = old.length <= entry.playIds.length && old.every((id, i) => entry.playIds[i] === id);
    if (!before || !appended || entry.updates % FULL_EVERY === 0) return { type: "full", game: entry.game };
    const lastWp = before.game.winprobability.length;
    return {
      type: "delta",
      header: entry.game.header,
      boxscore: entry.game.boxscore,
      plays: entry.game.plays.slice(old.length),
      winprobability: entry.game.winprobability.slice(lastWp),
      winprobabilityFrom: lastWp,
    };
  }

  async alarm() {
    const sockets = this.ctx.getWebSockets();
    const watched = new Set(sockets.flatMap((ws) => this.ctx.getTags(ws)).filter((t) => t !== PATCH_TAG));
    for (const id of this.games.keys()) if (!watched.has(id)) this.games.delete(id);
    if (watched.size === 0) {
      // nobody watching: drop snapshots, set no next alarm, and let the object sleep
      const snaps = await this.ctx.storage.list({ prefix: SNAP_PREFIX });
      if (snaps.size > 0) await this.ctx.storage.delete([...snaps.keys()]);
      return;
    }

    const now = Date.now();
    await Promise.all(
      [...watched].map(async (eventId) => {
        const known = this.games.get(eventId);
        if (known && now < known.nextAt) return;
        try {
          const changed = await this.refresh(eventId);
          if (!changed) return;
          let patchText = null;
          let legacyText = null;
          for (const ws of this.ctx.getWebSockets(eventId)) {
            try {
              if (this.ctx.getTags(ws).includes(PATCH_TAG)) {
                patchText ??= JSON.stringify(this.patchFor(changed));
                ws.send(patchText);
              } else {
                legacyText ??= JSON.stringify(this.legacyMessage(changed));
                ws.send(legacyText);
              }
            } catch {
              // a socket closing right now; its close handler cleans up
            }
          }
        } catch (err) {
          console.log(`hub: ${eventId} ${err.message ?? err}`);
        }
      }),
    );

    if (now - this.lastBeat >= HEARTBEAT_MS) {
      this.lastBeat = now;
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send('{"type":"beat"}');
        } catch {
          // closing
        }
      }
    }
    // Wake for the next game that is due, or the next heartbeat, whichever is first.
    const dueAt = Math.min(
      this.lastBeat + HEARTBEAT_MS,
      ...[...watched].map((id) => this.games.get(id)?.nextAt ?? now + POLL_MS),
    );
    await this.ctx.storage.setAlarm(Math.max(Date.now() + 500, dueAt));
  }

  // Clients send nothing; a closed socket simply drops out of getWebSockets().
  webSocketMessage() {}

  webSocketClose(ws, code) {
    try {
      ws.close(code === 1005 ? 1000 : code, "bye");
    } catch {
      // already closed
    }
  }

  webSocketError() {}
}
