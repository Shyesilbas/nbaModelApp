// Live push hub: one Durable Object that keeps the WebSocket of every open live game page and sends it
// each change, so the number of viewers no longer sets the number of Worker requests.
//
// - One object for all games (not one per game): it is awake only while someone watches, and the free
//   plan's daily duration allowance (13,000 GB-s) covers one object for a whole night, not a dozen.
// - Each socket is tagged with its ESPN event id. An alarm every POLL_MS fetches the summary of each
//   game that has a socket, trims it to what the site reads and, when it changed, sends it on.
// - First message is the whole game ("full"); later ones carry the header, box score, win probability
//   tail and only the plays that are new ("delta"). Any change to an earlier play, and every
//   FULL_EVERY-th update, sends "full" again so a page cannot drift.
// - Each game is checked as often as it can change (`delayFor`): every 2 s in play, every 10 s in the
//   short breaks, not at all for the first 10 minutes of halftime (it lasts 15), every 30 s before
//   tip-off and after the final. The alarm sleeps until the next game is due or a heartbeat is.
// - With no socket left the alarm is not set again and the object goes to sleep.

const POLL_MS = 2_000;
/** Quarter breaks (about 2 minutes) and the last minutes of halftime. */
const BREAK_POLL_MS = 10_000;
/** Halftime is 15 minutes: nothing happens in the first 10. */
const HALFTIME_QUIET_MS = 10 * 60_000;
/** Pre-game and finished games change rarely. */
const IDLE_POLL_MS = 30_000;
/** Keeps idle sockets (halftime) from being closed by proxies; clients ignore it. */
const HEARTBEAT_MS = 30_000;
const FULL_EVERY = 20;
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

const statusOf = (game) => game.header?.competitions?.[0]?.status?.type ?? {};

/** Milliseconds until a game is worth fetching again, from its status (and when halftime began). */
function delayFor(entry, now) {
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
    const eventId = new URL(request.url).searchParams.get("event") ?? "";
    if (!/^\d{1,12}$/.test(eventId)) return new Response("Bad event id", { status: 400 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [eventId]);

    // Answer at once: from memory when another page already follows this game, else fetched now.
    let entry = this.games.get(eventId);
    if (!entry) {
      try {
        entry = await this.refresh(eventId);
      } catch (err) {
        server.send(JSON.stringify({ type: "error", message: String(err.message ?? err) }));
      }
    }
    if (entry) server.send(JSON.stringify({ type: "full", game: entry.game }));
    // A new game must not wait for an alarm set far ahead (another game at halftime).
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null || alarm > Date.now() + POLL_MS) await this.ctx.storage.setAlarm(Date.now() + POLL_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Fetch one game, remember it, and return what changed (null when nothing did). */
  async refresh(eventId) {
    const base = this.env.ESPN_BASE || ESPN;
    const res = await fetch(`${base}/summary?event=${eventId}`, {
      cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 1, "400-599": 0 } },
    });
    if (!res.ok) throw new Error(`ESPN answered ${res.status}`);
    const game = trim(await res.json());
    const text = JSON.stringify(game);
    const before = this.games.get(eventId);
    const now = Date.now();
    const halftime = statusOf(game).name === "STATUS_HALFTIME";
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
      playIds: game.plays.map((p) => String(p.id)),
      updates: before ? before.updates : 0,
      checkedAt: now,
      // When halftime was first seen, so its quiet stretch is measured from the buzzer.
      breakSince,
    };
    entry.nextAt = now + delayFor(entry, now);
    this.games.set(eventId, entry);
    if (before && before.text === text) return null;
    if (before) delete before.changedFrom; // keep one step of history, not a chain
    entry.changedFrom = before ?? null;
    return entry;
  }

  messageFor(entry) {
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
    const watched = new Set(sockets.flatMap((ws) => this.ctx.getTags(ws)));
    for (const id of this.games.keys()) if (!watched.has(id)) this.games.delete(id);
    if (watched.size === 0) return; // nobody watching: no next alarm, the object can sleep

    const now = Date.now();
    await Promise.all(
      [...watched].map(async (eventId) => {
        const known = this.games.get(eventId);
        if (known && now < known.nextAt) return;
        try {
          const changed = await this.refresh(eventId);
          if (!changed) return;
          const text = JSON.stringify(this.messageFor(changed));
          for (const ws of this.ctx.getWebSockets(eventId)) {
            try {
              ws.send(text);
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
