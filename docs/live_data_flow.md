# Live Data Flow (Push Hub)

How live data (game pages, fixture list, Daily Draft, Stat Picks) and finished-game ESPN details (play-by-play, shot chart, win probability) reach the browser: why we switched to a push hub, how each piece works, what it costs on Cloudflare's free tier, and where to look when something breaks. For the Worker's other jobs (game settlement, GitHub workflow scheduler) and Supabase, see [cloud_services.md](cloud_services.md).

Code: [`cloudflare/live-relay/src/hub.js`](../cloudflare/live-relay/src/hub.js) (server), [`frontend/src/components/live/useLive.ts`](../frontend/src/components/live/useLive.ts) (browser hooks), [`frontend/src/api/livePush.ts`](../frontend/src/api/livePush.ts) (toggle and patcher), [`frontend/src/lib/finishedEspn.ts`](../frontend/src/lib/finishedEspn.ts) and [`cloudflare/live-relay/src/index.js`](../cloudflare/live-relay/src/index.js) (finished-game cache).

---

## 1. Why We Switched

Until 2026-12-10, every open browser tab polled ESPN through the Worker on its own:

| Page | Poll interval | Payload per request |
| :--- | :--- | :--- |
| Open game | 5s, later 3s | full game summary, 150-430 KB |
| Fixture list | 5s | day's scoreboard, ~160 KB |
| Background list while a game is open | 30s | scoreboard |
| Draft, Stat Picks | 30s | scoreboard + every live game's summary (9 requests on an 8-game night) |

Every request counts as one Worker invocation, and the free tier gives 100,000/day. Load scaled linearly with users: on a 2,000-user night, the list alone burned ~240,000 requests and Draft/Stat Picks ~540,000 — blowing past the quota and killing live scores, push, and settlement for the rest of the night (quota resets at 00:00 UTC / 03:00 Istanbul time, right when games run from 03:00 to 09:00).

## 2. Architecture

```text
ESPN --(every 2-60s, only while watched)--> LiveHub (single Durable Object)
                                               |  WebSocket: full payload once,
                                               |  then patches only
                                               v
                   game page · fixture list · Draft · Stat Picks
                                               |
                   if disconnected ------------+--> fallback: Worker /espn/* polling
```

- **Single object:** All WebSocket connections land on one Durable Object named `LiveHub` (`idFromName("hub")`). It fetches each feed from ESPN once on behalf of everyone watching and fans out updates.
- **Cost is independent of viewers:** Server work scales with watched feeds, not viewer count. Each viewer spends just one Worker request to connect.
- **Idle = zero work:** The hub never wakes on its own. The first connection starts the loop; when the last viewer disconnects, the loop stops. No external schedule timer is needed.
- **Fallback:** If the socket fails or drops, pages fall back to `/espn/*` polling and retry the WebSocket with backoff from 2s up to 30s.
- **Why one object instead of one per game:** The free tier allows 13,000 GB-s/day of duration. One object easily covers a full slate; one object per game multiplies alarms and duration on busy nights.
- **SQLite-backed:** Free-tier Durable Objects must use SQLite storage (`wrangler.toml`: `new_sqlite_classes = ["LiveHub"]`).

## 3. Feeds

Browsers connect to `wss://nba-live.shyesilbas.workers.dev/live/ws?...`. Without `Upgrade: websocket` the Worker returns 426; otherwise it forwards to the hub, which tags each socket with the feed it watches.

| Feed | Query | Tag | Payload | Used by |
| :--- | :--- | :--- | :--- | :--- |
| Game | `?event=<ESPN id>&v=2` | `<id>` | Four fields of summary: `header`, `boxscore`, `plays`, `winprobability` | Game page |
| Scoreboard | `?board=YYYYMMDD&v=2` | `sb:YYYYMMDD` | Each game's status, teams, score, quarter scores, season record | Fixture list |
| Day box scores | `?box=YYYYMMDD&v=2` | `bx:YYYYMMDD` | Header and player stat rows for every started game that day | Draft, Stat Picks, Profile day modals |

- `YYYYMMDD` is the US (New York) game day used by ESPN and the schedule.
- The hub strips each payload down to only what the UI reads. Measured sizes: an 8-game scoreboard drops from 160 KB (ESPN) to 7 KB; a game's box score drops from 433 KB (full summary) to 6 KB.
- `v=2` declares patch support. Connections without `v=2` get 400 and fall back to polling.

## 4. Wire Messages & Patching

| Type | When | Payload |
| :--- | :--- | :--- |
| `full` | On connect, or if hub lost memory + snapshot | Full feed payload + sequence number (`seq`) |
| `patch` | Whenever data changes | `from` (previous `seq`), `seq` (new), `patch` (changed fields only) |
| `beat` | Every 30s | Empty keep-alive so intermediate proxies don't close quiet sockets |
| `error` | If ESPN fails on initial connect | Error message; client falls back to polling |

**Patch format** (`hub.js` `diff`, `livePush.ts` `applyPatch`):
- `{"=": value}` replaces a field completely.
- `{"o": {key: patch}, "x": [deleted keys]}` updates only changed object keys.
- `{"a": {index: patch}, "l": length}` updates changed array slots and new length; appended items arrive as replacements.
- If an array's patch is larger than the array itself, the whole array is sent instead.

**No silent drift:** On every patch, the browser checks that `from` matches its current `seq`. If a message was missed, it closes, reconnects, and resets from `full`. Reconstructed payloads were diffed against raw ESPN responses in replay and live games: byte-for-byte identical.

**Measured patch sizes:** ~0.9 KB typical on a game feed (1.3 KB live average, 2.3 KB max); ~0.8 KB on a box-score feed.

## 5. Polling Cadence Inside the Hub

The hub polls each feed only as fast as it can actually change (`delayFor`):

| Feed | State | Interval |
| :--- | :--- | :--- |
| Game | Live play | 2s |
| Game | End of quarter (`STATUS_END_PERIOD`) | 10s |
| Game | First 13 min of halftime (`STATUS_HALFTIME`) | paused |
| Game | Last 2 min of halftime | 10s |
| Game | Pre-game and final | 30s |
| Scoreboard | Any game live | 5s |
| Scoreboard | Scheduled tip passed, not yet live on ESPN | 30s |
| Scoreboard | Everything else | 60s |
| Day box scores | Any game live | 15s (final games are never re-fetched) |
| Day box scores | Everything else | 60s |

- **Alarms:** At the end of each tick, the hub sets one Durable Object alarm for whichever comes first: the next due feed or the 30s `beat`. Each alarm wakeup counts as one DO request.
- **Shared loop:** All feeds share one alarm. While a game is live, the alarm fires every 2s, and scoreboard/box-score ticks hitchhike on the same wakeup when due. So halftime throttling saves alarms only when that's the only watched game; on busy nights it still cuts outbound ESPN requests.
- **Tip-off window:** NBA games typically tip 5-15 min after scheduled time. The fixture list only connects once a scheduled tip passes, and the scoreboard polls every 30s (matching `beat`, so zero extra alarms; "Live" transition lags by at most 30s). Individual game pages watch their own feed and aren't affected. (Before 2026-12-13, the scoreboard polled every 10s starting 15 min pre-tip, which wasted 3x ESPN requests.)
- **Timeouts & challenges:** No special throttle — ESPN still reports live status, and slowing down would delay the first basket out of a timeout by 20-30s.
- **Immediate first fetch:** When someone connects to an unwatched feed, the hub fetches it immediately and pulls the next alarm to <= 2s.

## 6. Memory & Hibernation Storage

- **Hibernation:** Cloudflare evicts idle Durable Objects from memory after a few seconds while keeping WebSockets open. This keeps billable duration tiny, but in-memory state is wiped.
- **Snapshots:** Before any wait >= 8s (quarter break, halftime, box-score tick, quiet scoreboard), the hub writes the latest payload and `seq` to DO SQLite (`snap:<tag>`). If memory was evicted, the next tick resumes from storage and still sends a small patch instead of a `full` payload to everyone.
- **Halftime clock:** The first timestamp halftime is seen is stored under `half:<id>` so hibernation doesn't reset the 13-minute quiet window and miss the start of the 3rd quarter.
- **Cleanup:** When the last socket closes, all snapshots are deleted. `half:<id>` is deleted when halftime ends.
- **Write volume:** Snapshots write only when data changed before a long wait — a few thousand row writes on a full slate (free limit: 100,000 row writes/day).

## 7. Browser Side

- **One hook:** `useHubFeed` manages all feeds (connect, apply `full`/`patch`, reconnect on `seq` gap). When the tab goes to the background, it disconnects and reconnects on focus so background tabs don't keep the hub awake.
- **Game page (`useLiveGame`):** Zero polling while push is connected; falls back to 3s polling if disconnected. To avoid blank flashes or backward scores during transitions, whichever copy has more plays is displayed.
- **Fixture list (`useLiveScoreboardState`):** Connects to the scoreboard feed only when viewing today or yesterday and at least one unfinished game has passed its scheduled tip; never connects before the first tip. Fallback polling is 5s (or 30s while a game detail modal is open).
- **Draft, Stat Picks & Profile day modals (`useDayBoxes`; profile uses `useLiveDay`):** Connects to the day box-score feed only when a game with a drafted/picked player has started and isn't final. Scores are computed with the same rules and name matcher ([`liveLines.ts`](../frontend/src/components/live/liveLines.ts): `liveScoresFrom`, `liveStatLinesFrom`). Fallback is 30s polling. This feed is the sole source of live fantasy/stat scores — the settlement job writes scores to Supabase once, after the game finishes (since 2026-12-13); the browser never writes scores.
- **Intervals:** All client refresh timers (3s game, 5/30s fixture list, 30s box scores, 30s max reconnect backoff) live in one file: [`lib/refresh.ts`](../frontend/src/lib/refresh.ts).
- **Override switch (`livePush.ts`):**
  - `PUSH_DEFAULT = true` (enabled for everyone).
  - `?push=0` disables push for that tab; `?push=1` forces it on.
  - `?push=ws://127.0.0.1:8787` points at a local `wrangler dev` hub.
  - Stored in `sessionStorage` (`nba-live-push`) before the router strips unknown query params.

## 8. Finished Games: 7-Day Cache

The push hub is only for live games. When you open a finished game on the Games page, the browser fetches ESPN's full summary once via the Worker's plain `/espn/*` route to render the win-probability chart, shot chart, full play-by-play tab, and ESPN athlete ID matching for headshots (`matchEspnAthleteId`). Older games missing from ESPN hide those widgets cleanly.

**Flow (`loadFinishedEspnGame`):**
1. Runs when the local store marks the game final and not live (after morning sync).
2. Fetches `/espn/scoreboard?dates=YYYYMMDD&final=1` to resolve the ESPN event ID by team abbreviations.
3. Fetches `/espn/summary?event=<id>&final=1` (150-430 KB) and parses it with the same `parseLiveGame` parser.

**Three-layer cache:**

| Layer | TTL | Effect |
| :--- | :--- | :--- |
| Cloudflare edge cache | 7 days (`FINAL_CACHE_SECONDS = 604800`) | At most 1 ESPN fetch per week per edge PoP |
| Browser HTTP cache | 7 days (`Cache-Control: public, max-age=604800`) | Reloading the page doesn't hit the Worker again |
| In-memory tab cache | Tab lifetime | Re-opening a game or switching tabs shares one in-flight request without aborting it on fast tab switches |

- Error responses (400-599) are never cached.
- **Separate cache key from live:** `final=1` stays on the upstream ESPN query string (ESPN ignores it) so Cloudflare's edge cache keeps 7-day finished-game entries completely separate from the 3-second live cache (fixed right after `5b97d06`).
- **Verified (2026-12-12):** Second `final=1` request returned `cf-cache-status: HIT`.

## 9. Cost & Measured Usage

**Free-tier limits** ([Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [limits](https://developers.cloudflare.com/durable-objects/platform/limits/)):

| Quota | What counts | Daily limit |
| :--- | :--- | :--- |
| Worker requests | Each `/espn/*` call, each `/live/ws` upgrade, two cron triggers (576/day) | 100,000 |
| Durable Object requests | Each alarm, each WS connect, inbound WS messages (we send none) | 100,000 |
| Durable Object duration | Active compute time (hibernation idle is free) | 13,000 GB-s |
| Egress | Free on Cloudflare | unlimited |

**Measured (`nba-live_LiveHub` in Cloudflare dashboard):**
- 2026-12-11 morning (first hour, mostly testing): 346 requests (320 alarms, 13 connects), 1.48 GB-s, median 32 ms, peak 13.9 MB RAM.
- 2026-12-11/12 overnight, no viewers: 0 DO requests, 0 duration. Worker had 296 invocations (~288 crons + status/list checks).
- Full 2026-12-12 slate (24h measured 2026-12-13 11:25 UTC): ~2k DO requests (~1.8k alarms, 210 connects), 11.51 GB-s, ~1k outbound WS messages, 38 row writes / 66 reads, CPU P50 1.7 ms / P99 6.5 ms, RAM P99 10 MB, 0 CPU-limit errors. (209 inbound hibernatable WS messages = close frames.) That's ~2% of the daily request quota and ~0.1% of duration.

**Estimated full night** (6 hours, 8 games):

| Viewers | Alarms | Connects | Duration | Quota used |
| :--- | :--- | :--- | :--- | :--- |
| 10 | ~10,800 | ~50-100 | ~45 GB-s | ~11% |
| 2,000 | ~10,800 | ~10,000-20,000 | ~45 GB-s | ~25-30% |
| 20,000 | ~10,800 | ~100,000-200,000 | ~45 GB-s | exceeds (connects) |

Alarms and duration don't scale with viewers; only connects do (~5-10 per person). Under the old polling setup, 2,000 viewers would have burned >700,000 requests.

## 10. Limits & Scaling Path

- **Single-object throughput:** A Durable Object is single-threaded and writes each ~1 KB update to every socket. A few thousand concurrent sockets are comfortable; above 10k, benchmark.
- **Initial `full` payload:** 150-195 KB for a game, ~6 KB/game for box scores, ~7 KB for scoreboard — sent once per tab focus/connect.
- **ESPN upstream lag:** ESPN caches scoreboards ~7s; play-by-play trails score by 10-20s. Outside our control.
- **If traffic outgrows free tier:**
  1. $5/mo Workers paid plan (10M requests/month) eliminates the connection quota bottleneck.
  2. Split the hub: one fetcher DO pulls ESPN, 10-20 fan-out DOs hold sockets.
  3. Trim initial `full` game payload (e.g. send recent plays first, lazy-load older plays).

## 11. Operations & Troubleshooting

**Deploy:** Connected to GitHub via Workers Builds with Build watch paths set to `cloudflare/live-relay/*` (since 2026-12-13). Frontend, data, and doc pushes do not redeploy the Worker, so live WebSocket viewers aren't dropped. Previously every push deployed (52 deploys in 24h on 2026-12-12/13).

**Dashboard metrics:** Cloudflare -> Workers & Pages -> Durable Objects -> `nba-live_LiveHub` -> Metrics (`Requests by type`, `WebSocket messages`, `Billable duration`, `Storage operations`). Note that Cloudflare counts every closed WebSocket as an "Error" (usually "Client disconnected"); real errors show under `Worker threw exception`, `Internal`, CPU, or memory limits (all 0 on 2026-12-13).

**Local testing** (`.claude/launch.json`):
1. `live-hub`: `npx wrangler@4 dev --config cloudflare/live-relay/wrangler.toml --port 8787 --ip 127.0.0.1`
2. Start `api` and `frontend`, then open `http://localhost:5173/?push=ws://127.0.0.1:8787`.

**Troubleshooting:**

| Symptom | Where to check |
| :--- | :--- |
| Live game is polling instead of pushing | DevTools Network tab: look for an open `/live/ws` WebSocket. If you see `/espn/summary` every 3s, check `sessionStorage["nba-live-push"]` and console WS errors; `/live/ws` without `Upgrade` should return 426. |
| Score freezes and doesn't fall back | Socket is open but quiet; refresh tab for a new `full`, and check if Alarm count is rising in Cloudflare Metrics. |
| Every update is a huge payload | Hub is hibernating without reading snapshots; check `Storage operations` (if 0, look for `hub: snapshot` errors in Worker logs). |
| 3rd quarter starts late after halftime | Check `half:<id>` storage key; the 13-min quiet period counts from first halftime observation. |
| Approaching daily quota | Check HTTP (connect) count in Metrics; alarms don't grow with viewers. |
| Finished game missing chart / shot chart / PBP | Game not on ESPN (old archive or team abbr mismatch). Check `/espn/scoreboard?dates=...&final=1`. |
| Emergency kill switch for push | Set `PUSH_DEFAULT = false` in `livePush.ts` and push to `main`; all browsers fall back to polling. |

## 12. Change History

| Commit | Date | Change |
| :--- | :--- | :--- |
| `3a6d60c` | 2026-12-11 | Sped up open-game polling from 5s to 3s |
| `e7aa042` | 2026-12-11 | Added `LiveHub` and game feed behind feature flag |
| `c7742e8` | 2026-12-11 | Fixed crash on shots without shooter; read `?push` before router strips params |
| `42d9500` | 2026-12-11 | Enabled push by default after live game verification |
| `a7a3e02` | 2026-12-11 | Added break throttling, halftime quiet window; paused list polling while game open |
| `311423e` | 2026-12-11 | Switched to minimal field patches with `seq` checks |
| `f732fc2` | 2026-12-11 | Fixed race where a second simultaneous viewer missed the initial message |
| `74241a3` | 2026-12-12 | Moved fixture list onto scoreboard WebSocket feed |
| `63b8c32` | 2026-12-12 | Moved Draft & Stat Picks onto day box-score feed; added pre-hibernation snapshots |
| `5b97d06` | 2026-12-12 | Added 7-day edge/browser cache for finished games (`final=1`) and PBP tab |
| post-`5b97d06` | 2026-12-12 | Kept `final=1` on upstream ESPN URL to isolate finished cache from live cache |
| `c2e7aac` | 2026-12-13 | Split Worker cron into separate dispatcher and settler triggers |
| `6259730`+ | 2026-12-13 | Moved Draft/Stat Pick DB writes to post-final only; live scores come strictly from push feed (settler CPU dropped 10-15 ms -> 6 ms); connected profile day modals |
| halftime 13m | 2026-12-13 | Extended halftime quiet window from 10 to 13 min (`HALFTIME_QUIET_MS`) |
| scoreboard due | 2026-12-13 | Replaced 15m pre-tip 10s rule with 30s post-scheduled-tip rule (`BOARD_DUE_MS`) |
| `42ad1e3`, `515de40` | 2026-12-13 | Consolidated browser hooks (`useDayBoxes`, `liveLines.ts`, `lib/refresh.ts`); stopped aborting shared finished-game fetches on fast tab switch |
| watch paths | 2026-12-13 | Scoped Workers Builds watch path to `cloudflare/live-relay/*` so non-Worker pushes don't drop live viewers |
| live docs | 2026-12-13 | Added `/docs` routes and `DocStore` DO for between-build live files (see [cloud_services.md](cloud_services.md)) |
| drop legacy `delta` | 2026-12-13 | Removed legacy `delta` path; non-`v=2` connections get 400 and fall back to polling |
