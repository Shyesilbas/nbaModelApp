# Prediction API Frontend Module

Typed client and response normalizer for live matchup ML predictions served by the FastAPI backend.

> [!NOTE]
> **Backend Counterpart & Architecture:**
> - **Backend Module:** [`src/api/README.md`](../../../src/api/README.md)
> - **Integration Guide:** [`docs/nba_prediction_integration.md`](../../../docs/nba_prediction_integration.md)
> - **Key Entry Points:** [`predictions.ts`](predictions.ts)

## Business Rules & Invariants
- **Unified Matchup Endpoint:** `predictGameFull` sends `GameFullRequest` (`home_team_id`, `away_team_id`, `prediction_date`, optional `player_status_overrides`) to `POST /predict/game_full`; in the static site build it reads the exported prediction file instead (`lib/staticData.ts`).
- **Single Normalization Contract:** `normalizeGameFullPrediction` converts raw `GameFullResponse` payloads into the UI prediction shape (`predicted_winner`, `confidence_bucket` at `>= 0.7`, score ranges, `PlayerStatusOverride` statuses, and player arrays) so presentation components never parse raw API keys directly.
- **Fail-Fast HTTP Errors:** `parseJsonResponse` extracts `body.error` or `body.detail` and throws `Error` on non-2xx status codes for `InlineError` rendering.
- **Live Feed (`liveGame.ts`):** `fetchLiveScoreboard` (one US day) and `fetchLiveGame` read ESPN through the Cloudflare relay (`cloudflare/live-relay/`; ESPN refuses browsers) and normalize into `LiveGame` / `LiveGameDetail`; `liveOverlay` decides when the live score replaces the stored row (in progress, or final but not yet synced). `parseLiveGame` and `parseScoreboard` are shared with the push sockets (`livePush.ts`: `pushUrl` gives the hub's WebSocket address when push is on; `applyPatch` applies the hub's field-level patches). `liveBase()` picks the address: the relay, `VITE_LIVE_BASE_URL` if set at build time, or on localhost the replay mock `scripts/ops/mock_live_espn.py` when the Mock Live page switched this tab to it (`setFixtureMock`).
- **Pick'em (`pickem.ts`):** reads odds (the model's probability and handicap line per game), the signed-in user's coin picks and balance, and places a winner pick (`picks`) or handicap pick (`spread_picks`), in Supabase directly (not through `/frontend-data-api`, so the static export needs nothing); the database sets the odds and enforces the rules, and a refused pick throws a short code. Sign-in state and balance live in `lib/auth.ts` (`useAuth`, Google or e-mail link).
- **Daily draft (`draft.ts`):** the day's pool and games, the signed-in user's lineup (add, remove), fantasy points and the day's table, in Supabase directly; the database freezes the multiplier and refuses full lineups and started games with short codes.
- **Coin leaderboard (`pickem.ts`, `fetchCoinLeaderboard`):** coins won per user from `coin_leaderboard_weekly`, summed from a given week.
- **Stat picks (`statPick.ts`):** the day's pool with per-target averages and quadratic rarity multipliers (`statPickMultiplier`, 1.0x–4.0x), the user's four picks (set, replace, remove), stored stat lines and past results; targets and prizes match `supabase/migrations/0012_stat_pick_rarity_multiplier.sql`.
- **Notifications (`notifications.ts`):** merges settled picks (`picks`, `spread_picks`), `draft_prizes`, and `stat_pick_results` into a chronological feed with per-user `localStorage` seen-ID tracking.
- **Change rule:** Any field change on FastAPI `GameFullRequest` or `GameFullResponse` in [`src/api/schemas.py`](../../../src/api/schemas.py) must be mirrored in [`predictions.ts`](predictions.ts) and verified with `python3 scripts/check_api_endpoints.py`.
