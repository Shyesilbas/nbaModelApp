/**
 * Every refresh interval of the app, in one place. Live data comes over the push hub's sockets
 * (`components/live/useLive.ts`); the polls below are its fallback while a socket is down, plus the
 * slower Supabase and store refreshes. Every poll pauses while the tab is hidden.
 */

/** Fixture list from the relay while it is on screen; ESPN itself refreshes about every 9 seconds. */
export const SCOREBOARD_MS = 5_000;
/** Fixture list while a game detail is open: only needed to notice that the game has ended. */
export const SCOREBOARD_BACKGROUND_MS = 30_000;
/**
 * Open game from the relay. ESPN caches its answer for 7 seconds and the relay adds nothing
 * measurable, so this is the only delay the app adds: 3 s keeps it small without doubling requests.
 */
export const GAME_MS = 3_000;
/** Box scores of Draft, StatPick and profile games on now, from the relay. */
export const DAY_BOXES_MS = 30_000;
/** Longest wait before reconnecting a dropped push socket (doubles from 2 s). */
export const PUSH_RETRY_MAX_MS = 30_000;

/** Draft and StatPick day data from Supabase (pool, stored points, standings). */
export const GAME_DAY_MS = 120_000;
/** Pick'em odds and open games from Supabase. */
export const ODDS_MS = 120_000;
/** Notification list: re-read on open at most this often. */
export const NOTIFICATIONS_THROTTLE_MS = 60_000;

/** Static store sync status while a data update runs, and while idle. */
export const STORE_SYNC_RUNNING_MS = 4_000;
export const STORE_SYNC_IDLE_MS = 60_000;
