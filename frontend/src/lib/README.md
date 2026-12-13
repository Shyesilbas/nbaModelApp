# Client Lib Module

Centralizes frontend configuration constants, private SQLite data-API caching, URL-scoped tab routing, team metadata, injury clock formatting, and PDF report export.

> [!NOTE]
> **Backend Counterparts & Architecture:**
> - **Backend API & Store:** [`src/api/README.md`](../../../src/api/README.md) · [`src/frontend_store/README.md`](../../../src/frontend_store/README.md)
> - **Key Entry Points:** [`constants.ts`](constants.ts) · [`dataCache.ts`](dataCache.ts) · [`archiveData.ts`](archiveData.ts) · [`router.ts`](router.ts) · [`nbaTeams.ts`](nbaTeams.ts) · [`teamRecords.ts`](teamRecords.ts) · [`injuryTime.ts`](injuryTime.ts) · [`injuryReason.ts`](injuryReason.ts) · [`predictionReport.ts`](predictionReport.ts) · [`fill.ts`](fill.ts) · [`staticData.ts`](staticData.ts) · [`leagueRanks.ts`](leagueRanks.ts) · [`dates.ts`](dates.ts) (US game day and week, Istanbul tip times, day labels, vs/@ text) · [`names.ts`](names.ts) (search folding, settle-parity name matching) · [`refresh.ts`](refresh.ts) (every polling interval) · [`fantasyPoints.ts`](fantasyPoints.ts) · [`shareCard/draw.ts`](shareCard/draw.ts) (share images: `canvas.ts` primitives, one file per card group) · [`shareCard/shareLink.ts`](shareCard/shareLink.ts) (short share links through the relay Worker, `?share=` reader)

## Business Rules & Invariants
- **Single Data Gateway (`dataCache.ts`, `archiveData.ts`):** All `/frontend-data-api/*` requests attach `X-Data-Token` (`API_DATA_TOKEN`) via `loadPrivateApi` (in-memory deduplicated promise cache that evicts on error), `loadPrivateApiFresh` (`no-store` for live-updating fixtures/box scores), or `postPrivateApi`.
- **Static Demo Mode (`staticData.ts`):** with `VITE_STATIC_DATA=1` (public site build, Cloudflare Pages) `dataCache.ts` and `api/predictions.ts` read JSON files exported by `scripts/ops/build_static_site.py` instead of the API (`staticPath` must match `static_file` there); writes throw, and `STATIC_DATA` hides the refresh and publish buttons.
- **Revalidated Fresh Loads:** `loadPrivateApiFresh` sends `cache: "no-cache"`, so the browser revalidates with the server ETag and an unchanged document returns 304 instead of a new download.
- **League Ranks (`leagueRanks.ts`):** `loadTeamRanks` / `loadPlayerRanks` read `/frontend-data-api/{team,player}-ranks?season=` (closed seasons cached once, the current season revalidated); `formatRank` renders 1st / 1. and a dash for unqualified rows.
- **Game ID Normalization:** `archiveData.ts` normalizes `GAME_ID` strings to 10-digit zero-padded form and caches play-by-play promises by `${season}:${gameId}` with `invalidateGameIndexCache` on manual refresh.
- **URL-Scoped Navigation (`router.ts`):** `parseUrlRoute` and `navigateTo` / `updateUrlRoute` maintain clean query parameters per active tab (e.g., `gameId`, `playerId`, `team`, `predictHome`/`predictAway`/`predictDate`, `p1`/`p2`).
- **Time & Locale Formatting:** `injuryTime.ts` (`reportLocalClock`, `reportStampText`) converts official Eastern Time league injury stamps into Europe/Istanbul clock display. `fill.ts` performs safe template token substitution for i18n strings. `injuryReason.ts` (`formatInjuryReason`, `statusLabel`) turns official report reasons and statuses into TR/EN labels, falling back to the report text without its category prefix.
- **One home per helper:** game dates, clocks and matchup text come from `dates.ts`; player name matching (injuries, ESPN ids, live lines) from `names.ts`, which must keep the settle job's rule; refresh intervals from `refresh.ts`. Do not add local copies.
- **Change rule:** Any new `/frontend-data-api/*` path referenced in `lib/` must match [`src/api/routes.py`](../../../src/api/routes.py) and pass `python3 scripts/check_api_endpoints.py`.
