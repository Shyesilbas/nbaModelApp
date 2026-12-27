# Cloud Services: Cloudflare (Pages, DNS, Worker) & Supabase

How the serverless site runs on free tiers: **Cloudflare Pages & DNS** for hosting and domain, **Cloudflare Worker** for live scores, play-by-play, game settlement, share links, live docs, and GitHub workflow scheduling, and **Supabase** for auth and the free virtual-coin games. **GitHub Actions** builds and deploys the site. Every section covers three things: what's configured in the dashboard, how the code uses it, and where to look if it breaks.

> [!IMPORTANT]
> This is the single record of dashboard settings. Whenever a workflow, secret, DNS record, domain, Worker route/binding, Supabase table, or redirect URL changes, update this file in the same commit.

> [!NOTE]
> For overall data flow see [`pipeline_overview.md`](pipeline_overview.md); for frontend rules see [`frontend/src/api/README.md`](../frontend/src/api/README.md) and [`frontend/src/components/README.md`](../frontend/src/components/README.md); for database schema see [`supabase/README.md`](../supabase/README.md).

## Architecture Overview

```text
                 browser (nbamodel.app or localhost)
                 |                 |                    |
   static JSON   |      live score |         auth, odds, picks, coins
   (site/api)    |                 v                    v
                 |   Cloudflare Worker "nba-live"   Supabase (Postgres + Auth)
                 |        |        |                    ^            ^
                 |        |        v                    |            |
                 |        |  ESPN JSON API      pages.yml sync       Worker cron settle
                 |        |                     (games, odds)        (finals, 5 min)
                 |        v
                 |   GitHub Actions: snapshot.yml, morning-sync.yml (dispatched by Worker)
                 |        |
                 +--------+-- pages.yml (builds static site, uploads to Cloudflare Pages)
```

Endpoints:

| URL | What | Hosted on |
| :--- | :--- | :--- |
| `https://nbamodel.app` | Main site | Cloudflare Pages project `nbamodel` |
| `https://www.nbamodel.app` | 301 redirect to `https://nbamodel.app` (preserves path & query) | Cloudflare Redirect Rule |
| `https://nbamodel.app/s/<code`> | Share link preview (prediction, draft, stat pick, pick'em, trade cards) | Pages Function (`frontend/functions/s/`), proxies to Worker `nba-live` |
| `https://nba-live.shyesilbas.workers.dev` | Live score relay, push hub, share API, live site docs (`/docs`) | Worker `nba-live` |
| `https://nbamodel.pages.dev` | Default Pages domain; unused | Cloudflare Pages |
| `https://ajxbgonnqdthlfuvaecq.supabase.co` | Auth & game database | Supabase |

- The site is fully static: games, players, and predictions are static JSON built by GitHub Actions and served by Cloudflare Pages (moved off GitHub Pages on 2026-12-13).
- Live scores and play-by-play stream through the Worker during games — no commits or rebuilds needed.
- A few files that change between builds (paper ledger, today's injury report, today/tomorrow predictions, injury changes, data-sync timestamps) also live in the Worker (`DocStore`, below). The browser checks the Worker first so updates show up in seconds without waiting for a Pages build.
- Two Worker cron triggers run every 5 minutes: one dispatches GitHub workflows around tip-offs, and the other (2 minutes later) settles finished games in Supabase. No external cron service is used.
- Everything user-owned lives in Supabase (account, display name, picks, coins). The browser talks to Supabase directly.
- Everything stays on free tiers (Supabase custom domain is not used).

## Hosting & Domain (Cloudflare Pages, DNS)

### Domain & DNS

- **Registrar:** `nbamodel.app` is registered at name.com (free first year via GitHub Student Pack on 2026-12-10; renews late 2027). New domains have a 60-day transfer lock; before renewal, compare name.com's `.app` renewal price with Cloudflare Registrar (at-cost; transferring adds 1 year).
- **DNS on Cloudflare (since 2026-12-12):** Nameservers at name.com set to `donovan.ns.cloudflare.com` and `sofia.ns.cloudflare.com`. DNSSEC off (no DS record at name.com). Free plan; "Share site and page insights" disabled.
- **Records** (Cloudflare -> `nbamodel.app` -> DNS -> Records), both proxied (orange cloud):

| Name | Type | Target | Origin |
| :--- | :--- | :--- | :--- |
| `nbamodel.app` | CNAME | `nbamodel.pages.dev` | Added automatically via Pages -> Custom domains (replaced 4 GitHub A records) |
| `www` | CNAME | `nbamodel.pages.dev` | Same (replaced `shyesilbas.github.io` CNAME) |

- **Redirect rule:** Rules -> Redirect Rules -> "Redirect from WWW to root [Template]": `https://www.*` -> `https://${1}`, 301, preserve query string (so `?gameId=...` links stay intact). Uses 1 of 10 free rules.
- **SSL:** Managed automatically by Cloudflare.
- **Web Analytics:** One site `nbamodel.app` in "Enable with JS Snippet installation" mode (no auto-injection); the cookieless snippet in `frontend/index.html` carries the public site token (visible under Web Analytics -> `nbamodel.app` -> Manage site). If the token mismatches, `cloudflareinsights.com/cdn-cgi/rum` returns a CORS error and stats stay zero (fixed 2026-12-13). Only `nbamodel.app` is accepted; localhost and `nbamodel.pages.dev` log CORS errors as expected. Ad blockers may block it.
- **Email:** No MX records for `@nbamodel.app`. Free forwarding can be added later via Cloudflare Email Routing.
- **Rollback to GitHub Pages:** Remove `nbamodel.app` and `www` from Pages -> Custom domains, restore 4 A records (`185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`) and `www` CNAME (`shyesilbas.github.io`), both DNS-only. Restore `actions/upload-pages-artifact`, `actions/deploy-pages`, `pages: write`, `id-token: write`, `environment: github-pages`, and `frontend/public/CNAME` (see git `9948c7d`).

### Cloudflare Pages

- **Project:** `nbamodel`, Direct Upload mode (GitHub Actions builds and uploads, so Cloudflare's 500 builds/month limit doesn't apply). Custom domains: `nbamodel.app` and `www.nbamodel.app`.
- **Deploy:** `pages.yml` runs `wrangler pages deploy dist --project-name nbamodel --branch main`. `wrangler` is pinned in `frontend/package.json` devDependencies (cached in `node_modules`, Node 22; deploy step takes ~9s). Update with `cd frontend && npm install --save-dev --save-exact wrangler@4`. Project created 2026-12-12; recreate with `cd frontend && npx wrangler pages project create nbamodel --production-branch main`. Only changed files upload (initial deploy: 2,926 files / 15s; incremental: a few dozen files / 1-2s).
- **GitHub credentials:**
  - `CLOUDFLARE_API_TOKEN` (repo **secret**): Cloudflare -> My Profile -> API Tokens -> Create Custom Token (`Account -> Cloudflare Pages -> Edit`, this account, no IP filter, no expiration). Raw token only (no `Bearer`); bad tokens fail with `Authentication failed [code: 9106]`. Set via `gh secret set CLOUDFLARE_API_TOKEN`.
  - `CLOUDFLARE_ACCOUNT_ID` (repo **variable**, non-secret): `84c5cc367a5ffe4c2ebca4d08887ba41`.
  - If either is missing, the deploy step skips cleanly.
- **File limits:** Free tier allows 20,000 files/deploy and 25 MB/file. Closed-season per-game JSONs are bundled before deploy (below), keeping deploys around ~2,900 files (~6,500 by season end, then bundled again).
- **Caching:** [`frontend/public/_headers`](../frontend/public/_headers) caches hashed `/assets/*` for 1 year. Everything else (HTML, JSON) serves `max-age=0, must-revalidate` and the frontend uses `cache: "no-cache"` with ETag revalidation so fresh predictions appear immediately.
- **404s:** [`frontend/public/404.html`](../frontend/public/404.html) prevents Pages from returning `index.html` with 200 on missing API JSONs (which would cause JSON parse errors instead of clean 404s).
- **`*.pages.dev` access:** Some ISPs in Turkey block `*.pages.dev` (TLS timeout). Users hit `nbamodel.app` so they're unaffected; to test a preview, temporarily bind a subdomain (e.g. `preview.nbamodel.app`) under Custom domains.

### Pages Functions (Share Links)

- Two files in `frontend/functions/` deploy automatically with `wrangler pages deploy`: `s/[id].js` proxies `nbamodel.app/s/<code>` and `share/[file].js` proxies `nbamodel.app/share/<code>.jpg|.json` to `https://nba-live.shyesilbas.workers.dev`. Everything else stays static.
- Invocations share the 100,000/day Workers free quota.
- Local test: `cd frontend && npx wrangler pages dev dist` (proxies to live Worker).

### Closed-Season Bundles

- Static export writes three small files per finished game (`detail`, `pbp`, `quarters`: `frontend-data-api/<type>/<GAME_ID>/season_<season>.json`, ~10 KB). Closed seasons (`2020-21`..`2025-26`) totaled 10,356 files.
- [`scripts/ops/bundle_static_site.py`](../scripts/ops/bundle_static_site.py) groups closed-season files in `frontend/dist/api` into 100-game bundles by dropping the last two digits of `GAME_ID`: `frontend-data-api/bundles/<type>/<season>/<GAME_ID[:-2]>.json` (`{"<GAME_ID>": ...}`), totaling 170 bundles (~1 MB raw / ~130 KB gzipped each) plus `bundles/index.json`.
- `static-api.tar.gz` in the `demo-data` release stays unbundled so incremental exports keep working.
- Frontend ([`staticData.ts`](../frontend/src/lib/staticData.ts), `bundleFor`) downloads each bundle once per tab session. [`tests/test_static_site.py`](../tests/test_static_site.py) verifies filename parity.
- When `get_default_season()` advances to a new season, the finished season bundles automatically on the next deploy.

### Retired GitHub Pages

- Removed from `pages.yml` on 2026-12-13 (along with `frontend/public/CNAME` and `shyesilbas.github.io` CORS origins). Site deploys solely to Cloudflare Pages and failures alert Telegram. GitHub Pages can be switched off under repo Settings -> Pages once old DNS caches expire.

### Hosting Troubleshooting

| Symptom | Where to check |
| :--- | :--- |
| Site didn't update | Latest `pages demo` run in GitHub Actions ("Deploy to Cloudflare Pages" step) and Cloudflare -> Workers & Pages -> `nbamodel` -> Deployments. |
| `Authentication failed [code: 9106]` or `[code: 10000]` | Bad or under-scoped `CLOUDFLARE_API_TOKEN`; regenerate and run `gh secret set CLOUDFLARE_API_TOKEN`. |
| "No Cloudflare token or account id: skipped" | Check `gh secret list` and `gh variable list`. |
| Old game says missing in demo | Check `bundles/index.json` and the "Bundled ... into ... bundles" line in the deploy log. |
| New subdomain won't open locally | Check `dig +short <host> @1.1.1.1`. If present, it's local ISP/router negative DNS caching (up to 30m); test with `curl --resolve <host>:443:<ip>`. |
| `www` doesn't redirect | Verify Rules -> Redirect Rules is active and `www` CNAME is proxied. |

## Cloudflare Worker (Live Scores, Settlement, Scheduler)

### Why It Exists

ESPN's public JSON API (`site.api.espn.com`) blocks browser requests via Akamai ("Access Denied") but allows server requests. The Worker relays those calls with proper CORS headers, runs the WebSocket push hub, settles games, serves live docs, and schedules GitHub Actions.

### Dashboard Setup

- Worker name: `nba-live`, URL `https://nba-live.shyesilbas.workers.dev`.
- Connected to GitHub via Workers Builds (root dir `cloudflare/live-relay`, Build watch paths Include: `cloudflare/live-relay/*` since 2026-12-13 so non-Worker pushes don't redeploy and drop live WebSockets; previously 52 deploys in 24h on 2026-12-12/13). No manual `wrangler deploy` needed.
- Config: [`cloudflare/live-relay/wrangler.toml`](../cloudflare/live-relay/wrangler.toml) (`workers_dev = true`). Free tier: 100,000 requests/day.
- **Secrets:** `SUPABASE_SECRET_KEY`, `GITHUB_DISPATCH_TOKEN`, `DOCS_WRITE_KEY`. Add under Worker -> Settings -> **Variables and secrets** as type **Secret** (NOT under Settings -> Build, which runtime code cannot see — `/settle/status` will say `missing`).
- **Cron triggers (`[triggers]` in `wrangler.toml`):** Split into two independent invocations (each gets its own 10 ms free-tier CPU budget):
  - `*/5 * * * *`: GitHub workflow dispatcher ([`dispatch.js`](../cloudflare/live-relay/src/dispatch.js)), ~0-1 ms CPU.
  - `2-59/5 * * * *`: Supabase settler ([`settle.js`](../cloudflare/live-relay/src/settle.js); must match `SETTLE_CRON` in `src/index.js`), ~6 ms CPU after moving Draft/Stat Pick DB writes to post-final only (2026-12-13). Skips games started less than 2h15m ago so ESPN's ~150 KB scoreboard isn't parsed unnecessarily (postponed-game refunds also wait at least 2h15m). Check `/settle/status` (`ok`, `missing`, `rejected <code>`) and Observability -> Logs (`cpuTimeMs`).
- **GitHub dispatcher (`dispatch.js`):** Reads `games.start_utc` from Supabase. Triggers `snapshot.yml` 25-30 min pre-tip (primary freeze), 10-15 min pre-tip (second-chance window, skipped since 2026-12-13 if the game already appears in recent `data/predictions/` ledger commits over the last 45 min — logs `second window: N game(s), M already frozen`), and every 15 min on game days (:05/:20/:35/:50, after each official report republish) from 15:00 UTC until last tip (injury updates; hourly until 2026-12-19). Triggers `morning-sync.yml` 30-35 min after the last game of the night goes final (all games started in last 16h settled and no games in next 8h), plus a 07:45 UTC fallback. Uses fine-grained GitHub token `cfworker` (`GITHUB_DISPATCH_TOKEN`, no expiration, permissions: `Actions: Read and write` + `Contents: Read-only`). Check `/dispatch/status`.
- **CPU budget:** Free tier allows ~10 ms CPU/invocation. Because an ESPN summary is ~460 KB, the settler parses only the leading box-score slice (~26 KB, 0.4 ms) and caps at 6 games per tick.

### Code: [`cloudflare/live-relay/src/index.js`](../cloudflare/live-relay/src/index.js)

- **Routes:**
  - `/espn/scoreboard?dates=YYYYMMDD` and `/espn/summary?event=<id>`.
  - `/live/ws`: WebSocket push hub (`LiveHub`, see [live_data_flow.md](live_data_flow.md)).
  - `/img?url=`: CORS image proxy for canvas share cards (allowlisted to `a.espncdn.com`, `cdn.nba.com`, `ak-static.cms.nba.com`, 7-day cache).
  - `POST /share`, `/share/<code>.jpg|json`, `/s/<code>`: share links (`ShareStore`).
  - `PUT /docs`, `GET /docs`, `GET /docs/<file>`: live site docs (`DocStore`).
  - `/settle/status`, `/dispatch/status`: cached 5 min so probing can't burn GitHub's hourly rate limit. Everything else returns 404.
- **Caching:** 3s edge cache (`CACHE_SECONDS`) for live ESPN, 7 days (`FINAL_CACHE_SECONDS`) for `&final=1` finished games on a separate cache key.
- **CORS:** Allowlisted to `https://nbamodel.app`, `https://www.nbamodel.app`, `nbamodel.pages.dev` / `<hash>.nbamodel.pages.dev`, and `localhost` / `127.0.0.1`. Other origins get 403 before touching ESPN. Requests without `Origin` (curl) are allowed for testing. Responses include `X-Upstream-Status`.
- **Share links ([`share.js`](../cloudflare/live-relay/src/share.js)):** `ShareModal` uploads horizontal JPEGs via `POST /share` for `SHORT_LINK_KINDS` (prediction, draft, stat pick, pick'em, trade). `https://nbamodel.app/s/<code>` serves Open Graph preview HTML (WhatsApp/X/Telegram/Reddit) and redirects browsers to `?share=<code>` (`SharedCardModal`). Stored 30 days in SQLite DO `ShareStore` (max 600 KB, 30/hr per hashed IP, 2,000/day global). Old `s.nbamodel.app` was retired 2026-12-13.
- **Live docs ([`docs.js`](../cloudflare/live-relay/src/docs.js), since 2026-12-13):** Files that change between Pages builds live in SQLite DO `DocStore`. Prefixes (`LIVE_PREFIXES`, kept identical in `build_static_site.py` and `frontend/src/lib/staticData.ts`): `paper-trading`, `injuries`, `injury-changes`, `data-sync`, `predict/game_full`, and `site.json`.
  - **Writer:** [`scripts/ops/live_docs.py`](../scripts/ops/live_docs.py). `pages.yml` uploads after deploy (`upload`). `snapshot.yml` compares checkout against Worker `site.json` (`refresh`): refreshes only the ledger if new rows were frozen, or injuries + predictions + changes if the injury report changed or the day rolled over; exits in ~2s (`current`) if unchanged.
  - **Wire format:** `PUT /docs` multipart form (`manifest` + pre-gzipped JSONs, max 12 files/request to stay at 4-5 ms CPU under the 10 ms limit). Auth: `Authorization: Bearer <DOCS_WRITE_KEY>` (401 on mismatch, 503 if unset). Worker stores raw gzip bytes without parsing and serves `Content-Encoding: gzip`, ETag, `Cache-Control: no-cache` (15s edge cache, purged on write).
  - **Pulling back into Pages (2026-12-14):** After restoring prior static export, `pages.yml` runs `live_docs.py pull` (read-only, no key needed) so yesterday's final pre-tip predictions from snapshots carry into the static archive. `export_past_injury_days` re-exports any past day stuck with an afternoon `live: true` report using `raw/injury_history.csv` (tracked in git since 2026-12-14 and updated by morning sync).
  - **Ordering:** Uploads carry export start timestamps; older uploads are ignored so a slow Pages build can't overwrite a newer snapshot.
  - **Reader:** Frontend tries `https://nba-live.shyesilbas.workers.dev/docs/<file>` first; falls back to static Pages copy on 404, error, or 4s timeout. Rows older than 7 days are pruned.
  - **Key rotation:** `DOCS_WRITE_KEY` lives in both Worker secrets and GitHub repo secrets. Rotate with `openssl rand -hex 32 | pbcopy`; on 401, snapshot falls back to triggering `pages.yml`.
  - **Inspect:** `curl https://nba-live.shyesilbas.workers.dev/docs` and `curl --compressed https://nba-live.shyesilbas.workers.dev/docs/site.json`.

### Frontend Integration

- [`frontend/src/api/liveGame.ts`](../frontend/src/api/liveGame.ts): `RELAY_BASE` (overridable via `VITE_LIVE_BASE_URL`), `fetchLiveScoreboard`, `fetchLiveGame`, `liveOverlay`.
- [`frontend/src/components/live/`](../frontend/src/components/live/): all polling intervals live in [`lib/refresh.ts`](../frontend/src/lib/refresh.ts) and only act as fallback when push is disconnected; hidden tabs pause both sockets and polling. `LiveGameCardDetail` reuses the finished-game layout.

### Worker Troubleshooting

| Symptom | Where to check |
| :--- | :--- |
| No live scores | Open `/espn/scoreboard` on Worker URL (expect 200 JSON). `X-Upstream-Status: 403` means ESPN blocked Cloudflare. |
| CORS error in console | Verify origin is in `ALLOWED_ORIGINS`. |
| Share link missing preview | `curl` the `/s/<code>` URL (check `og:image`) and `/share/<code>.jpg` (expect 200; 429 = IP cap, 503 = daily cap). Social networks cache previews. |
| Worker code didn't deploy | Check Workers Builds history; commits outside `cloudflare/live-relay/` won't trigger builds (Build watch paths). |
| Coins / draft scores not settling | Check `/settle/status` (`ok`? Make sure secret is in Variables and secrets, not Build), then Observability -> Logs. Manual fallback: `scripts/ops/settle_supabase.py`. |
| Snapshot or morning sync missed | Check `/dispatch/status` (`cfworker` token). You can also trigger workflows manually in GitHub Actions (Run workflow). |

## Supabase (Auth & Coin Games)

### Why It Exists

Because the site is static, Supabase provides free Postgres + Auth directly to the browser with all game rules enforced inside the database. Only small game tables live in Supabase; box scores and play-by-play stay static.

### Dashboard Setup

- **Project:** `nbaModelApp` (Frankfurt, free tier), `https://ajxbgonnqdthlfuvaecq.supabase.co`.
- **API settings:** Data API on, "Enable RLS automatically" on, "Grant API access automatically" off (every grant is explicit in SQL).
- **Auth -> URL Configuration:** Site URL `https://nbamodel.app/`; Redirect URLs `https://nbamodel.app/**`, `http://localhost:5173/**`. Auth only works on `https://nbamodel.app` (not `*.pages.dev`).
- **Auth -> Providers:** Email on, Google on (Client ID + Secret from Google Cloud OAuth client). "Skip nonce checks" and "Allow users without an email" off.
- **Google Cloud Console:** OAuth Web client with JS origins `https://nbamodel.app` + localhost, Redirect URI = Supabase `/auth/v1/callback`.
- **Migrations & GitHub integration:** `0001`-`0003` were run manually in SQL Editor and recorded in `supabase_migrations.schema_migrations`; newer migrations auto-run on push to `main` (shown as "Supabase Preview" check).
- **Keys:** Publishable key is public in frontend code; `SUPABASE_SECRET_KEY` bypasses RLS and lives only in GitHub and Worker secrets.

### Migrations: [`supabase/migrations/`](../supabase/migrations/)

| File | What it adds |
| :--- | :--- |
| `0001_pickem.sql` | `games`, `profiles`, `picks`, RLS policies, `leaderboard`, `leaderboard_weekly`, `model_record` views. |
| `0002_coins.sql` | Adds `stake` and `odds` to picks, revokes update/delete, adds `coin_balance`, `my_balance`, and `check_pick` trigger. |
| `0003_service_role_grants.sql` | Grants `service_role` read/write on `games` for cloud sync. |
| `0004_daily_draft.sql` | `draft_pool` (15-game ESPN fantasy avg, multiplier), `draft_entries` (max 5/day, locked at each player's tip), `draft_scores`, `draft_leaderboard`. |
| `0005_favorites.sql` | `favorites` (owner-only read/insert/delete, max 50 per type). |
| `0006_draft_prizes_and_postponed.sql` | `draft_prizes`, updated `coin_balance`, `settle_draft_prizes()`, `service_role` delete for postponed games. |
| `0007_stat_picks.sql` | Adds 15-game stat averages to `draft_pool` and PTS/REB/AST/3PM to `draft_scores`; adds `stat_picks`, `stat_pick_results`, `settle_stat_picks()`, updated `coin_balance`. |
| `0008_coin_leaderboard.sql` | `coin_leaderboard_weekly` view (net pick profit + draft prizes + stat pick prizes). |
| `0009_my_balance_signed_in_only.sql` | Restricts `my_balance()` to authenticated users (visitors previously saw 100). |
| `0010_handicap_picks.sql` | Adds `spread_home_line`, `spread_home_prob` (from model's own margin: underdog gets `floor(margin) + 0.5`, no market odds), `spread_picks`, `spread_won()`, wired into balance and leaderboard. |
| `0011_stat_pick_cooldown_and_stake_cap.sql` | Capped pick'em and handicap stake at 200 coins (replaced by 0013). |
| `0012_stat_pick_rarity_multiplier.sql` | Replaces 3-day cooldown with rarity multiplier (1.0x-4.0x from player's 15-game avg, `stat_pick_multiplier`); prize multiplies by avg multiplier of hit picks. |
| `0013_stake_limits_5_to_20000.sql` | Pick'em and handicap stake 5 to 20,000 coins (`check_pick`, `check_spread_pick`); column checks widened to 1..20,000 so older 1-4 coin picks stay valid. |
| `0014_slips.sql` | Multi-game prediction slips (`slips`, `slip_legs`, `place_slip()` RPC for 2..20 legs, one market per game, combined odds, voided postponed legs at 1.00x); one-market-per-game guard on single picks; wired into `coin_balance` and `coin_leaderboard_weekly`. |

**Database-enforced rules (`check_pick` trigger):**
- Picked team must be in the game and game must not have tipped (`start_utc`).
- Game must have a model probability.
- Stake must be 5..20,000 coins and <= current balance (per-user lock prevents concurrent double-spend).
- Odds are computed server-side as `1 / prob` and frozen on insert; picks cannot be edited or deleted.

**Row-level security (RLS):**
- Public read on games, display names, and leaderboards.
- Users insert only their own picks; others' picks stay hidden until tip-off so they can't be copied.

**Derived coin balance (never stored as a mutable column):**

```text
balance = 100
        + 10 * (today - signup_day)                  in Istanbul calendar
        + sum(floor(stake * odds) - stake)           on won picks
        - sum(stake)                                 on lost picks
        - sum(stake)                                 on open picks (locked)
        + draft_prizes + stat_pick_results
```

As soon as `games.winner` is written, every user's balance updates automatically. `my_balance()` only returns the caller's own balance.

### Two Jobs Writing to Supabase

| Job | Where & when | What it writes |
| :--- | :--- | :--- |
| [`scripts/ops/sync_supabase.py`](../scripts/ops/sync_supabase.py) | `pages.yml` (after static export) and `snapshot.yml` (`--odds-only` when live docs refresh) | Rolling window (yesterday through +7 days): `start_utc`, final scores/winners (never overwrites already-settled games so `updated_at` doesn't falsely re-trigger morning sync — fixed 2026-12-13/14), model probabilities (from paper ledger first, else exported `predict/game_full`), and draft/stat-pick pools. `--odds-only` reads open games straight from Supabase and updates only model columns. |
| [`cloudflare/live-relay/src/settle.js`](../cloudflare/live-relay/src/settle.js) (manual Python twin: [`scripts/ops/settle_supabase.py`](../scripts/ops/settle_supabase.py)) | Worker second cron (every 5 min at `:02`) | Queries unsettled games tipped >= 2h15m ago, writes final scores/winners from ESPN scoreboard, then writes final box-score stats once to `draft_scores` for games with draft/stat picks, and calls `settle_draft_prizes()` / `settle_stat_picks()`. Zero ESPN calls when nothing is pending. |

- Both jobs exit cleanly if `SUPABASE_SECRET_KEY` is missing (`pages.yml` uses `continue-on-error`), so Supabase downtime never breaks the static site.

### Frontend Integration & Game Rules

- **Client & auth:** [`frontend/src/lib/supabase.ts`](../frontend/src/lib/supabase.ts) (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), [`frontend/src/lib/auth.ts`](../frontend/src/lib/auth.ts) (`useAuth`, `signInWithGoogleIdToken`, `signInWithGoogle`, `sendSignInLink`), [`GoogleSignInButton.tsx`](../frontend/src/components/pickem/GoogleSignInButton.tsx) (`VITE_GOOGLE_CLIENT_ID`, Google Identity Services with redirect fallback).
- **Pick'em & Leaderboard:** [`frontend/src/api/pickem.ts`](../frontend/src/api/pickem.ts) (maps DB errors to `closed`, `no-odds`, `coins`, `exists`, `unknown`), [`AccountButton.tsx`](../frontend/src/components/pickem/AccountButton.tsx), `GamePickCard` / `usePicks` (2-min refresh), [`PickemTab.tsx`](../frontend/src/components/PickemTab.tsx), [`LeaderboardTab.tsx`](../frontend/src/components/LeaderboardTab.tsx) (weekly/season net coin earnings; excludes signup/daily bonus).
- **Daily Draft:** Pick 5 players (any position). Score = ESPN fantasy points (`PTS +1, FGM +2, FGA -1, 3PM +1, FTM +1, FTA -1, REB +1, AST +2, STL +4, BLK +4, TOV -2`) x multiplier (`45 / 15-game ESPN avg`, clamped `1.0x..3.0x`, frozen on add). Pool requires >= 5 games and >= 10 MPG over last 15 games. Each player locks at their own tip-off. Live scores compute client-side from the push hub ([`liveLines.ts`](../frontend/src/components/live/liveLines.ts), [`useLiveDay.ts`](../frontend/src/components/profile/useLiveDay.ts)); final scores write once post-game. Prizes (`settle_draft_prizes()`): top 1% = 100, top 5% = 50, top 10% = 30, top 20% = 20, top 50% = 10 coins (`ceil(entries * share)` so 1st always gets 100).
- **Stat Picks:** Free daily game with 4 targets (`25+ PTS`, `7+ REB`, `7+ AST`, `3+ 3PM`), 4 distinct players from the draft pool, locked at tip-off (DNP = miss). Rarity multiplier: `1.0x` if 15-game avg >= 80% of target (`20 PTS`, `5.6 REB/AST`, `2.4 3PM`), else `(0.8 * target / avg)^2` capped at `4.0x`. Prizes (`settle_stat_picks()`): 4/4 = `50 * avg_hit_mult` (50-200 coins), 3/4 = `15 * avg_hit_mult` (15-60 coins), <= 2/4 = 0.

### Supabase Troubleshooting

| Symptom | Where to check |
| :--- | :--- |
| "Odds open two days before tip" | Check `games.model_home_prob` in Supabase and the "Sync games to Supabase" step in `pages.yml`. |
| Sync 403 `permission denied` | Verify `0003_service_role_grants.sql` is applied. |
| "Supabase Preview" check fails | Inspect failing SQL line; manually applied files must be marked in `schema_migrations`. |
| Google login `provider is not enabled` | Enable and save Google provider in Supabase Auth. |
| Google popup `origin not allowed` | Add `https://nbamodel.app`, `http://localhost`, `http://localhost:5173` to Google Cloud JS origins. |
| Magic-link email doesn't arrive | Supabase free-tier email is rate-limited per hour; Google sign-in has no such limit. |
| Balance lags settled game | Check Worker `nba-live` Logs tab for the 5-min settle cron. |

## GitHub Actions Usage & Workflows

Before the 2026-12-10..13 optimizations, a 24h day burned 236 runs / 684 billed minutes (public repos are free; private repos have a 2,000 min/month free tier). Key reductions:
- Moved settlement to Worker (`settle.js`) and scheduling to Worker (`dispatch.js`), cutting snapshots from 143/day to ~23/day and removing `ensure-morning-sync`.
- Added Python venv caching (`~/.venv-site`, keyed on Python version + `requirements-snapshot.txt`), cutting `pages.yml` from 123s to 76s and no-op snapshots from ~40s to 13s.
- Bundled closed seasons, switched to Cloudflare Pages Direct Upload, and moved between-build updates to Worker live docs (`DocStore`) so snapshots no longer trigger Pages builds. First measured post-live-docs night (2026-12-13/14, 6 games): 11 snapshots (14m) + 3 morning syncs (3m) + 1 Pages (2m) = **19 min total** (down from ~50m).
- Skipped `pages.yml` on `.md` and unrelated script pushes. (Injury checks, every 15 min since 2026-12-19 because the repository is public and minutes are free, stay in Actions because NBA's 15-min PDF bytes change every time with embedded timestamps, requiring PDF parsing beyond the Worker's 10 ms CPU limit.)

Workflows and secrets:

| Workflow | Trigger | What it does | Secrets / Vars |
| :--- | :--- | :--- | :--- |
| `pages.yml` ("pages demo") | After morning sync, snapshot live-doc fallback, code pushes (`frontend/`, `src/`, `scripts/ops/`, `config/`), manual | Downloads `demo-data` release, builds current-season store, pulls ESPN PBP, exports static API, pulls newer Worker live docs, syncs Supabase, updates release, builds frontend, bundles closed seasons, deploys to Cloudflare Pages, uploads live docs, alerts Telegram on failure | `SUPABASE_SECRET_KEY`, `DOCS_WRITE_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (var), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` |
| `snapshot.yml` | Worker: two pre-tip windows + every 15 min on game days | Freezes pre-tip ledger calls, commits, refreshes Worker live docs (`live_docs.py refresh`) and Supabase odds (`sync_supabase.py --odds-only`); falls back to triggering `pages.yml` if Worker upload fails | `DOCS_WRITE_KEY`, `SUPABASE_SECRET_KEY`, `TELEGRAM_*` |
| `morning-sync.yml` | Worker: 30-35m after last final + 07:45 UTC fallback | Updates data, appends final injury reports to `raw/injury_history.csv`, commits, grades paper ledger, triggers `pages.yml` if needed | `TELEGRAM_*` |

Failure recovery:
- Worker -> GitHub dispatch 5xx retries once after 3s (plus 10-15m second window for snapshots).
- Failed snapshot retries on the second window (already-frozen games skipped) and alerts Telegram.
- Failed Worker settlement retries every 5 minutes.
- Failed Pages deploy keeps the morning site live while live docs keep updating via snapshots; alerts Telegram.
- Failed live-doc upload in snapshot falls back to triggering `pages.yml`.

## Measured Free-Tier Usage (2026-12-13 11:25 UTC, 24h)

- **Cloudflare Worker `nba-live`:** 1.52k invocations (576 crons) / 100k limit; 0 errors; CPU P50 2.3 ms / P99 7.4 ms (10 ms limit; settler 6 ms post-final); RAM P99 1.9 MB / 128 MB; 2.84k subrequests (~2k Supabase + ESPN); 336 Observability events/hr / 200k/day. (~2,000 Supabase API calls/day from 288 crons is normal; Supabase has no API request cap.)
- **Durable Objects:** `LiveHub` ~2k requests (~1.8k alarms, 210 connects) / 100k, 11.51 GB-s / 13,000 GB-s, CPU P50 1.7 ms / P99 6.5 ms, RAM P99 10 MB, 16 KB storage, 38 writes / 66 reads; `ShareStore` 5 requests, 168 KB storage. (Cloudflare's 210 "Errors" on `LiveHub` are normal WebSocket closes; real exceptions = 0.)
- **Cloudflare Pages `nbamodel`:** 2,926 files / 20,000 limit; ~40 Direct Upload deploys/day; keeps last 100 deploys (30-day max).
- **Supabase:** 27 MB DB / 500 MB; 0.019 GB egress / 5 GB/mo; 0.015 GB logs / 1 GB/mo; 1 MAU / 50,000; never auto-pauses (7-day idle rule) because Worker queries every 5 min. Advisors (2026-12-13): 0 security errors, 14 benign warnings (trigger functions, `my_balance` auth check, no passwords used); 0 perf errors, 3 minor warnings (`favorites` RLS `auth.uid()`).
- **GitHub Actions (7 days, 2026-12-06..13):** `pages.yml` 275 runs (~590m), `snapshot.yml` 665 runs (~430m), `morning-sync.yml` 30 runs (~21m); cache 385 MB / 10 GB; `demo-data` release 59 MB (`static-api.tar.gz` 31 MB, `stores-closed.tar.gz` 29 MB).

## Known Limits

- **Postponed / canceled games:** Once ESPN marks a game postponed/canceled (checked starting 2h15m after scheduled tip), `settle.js` deletes its single picks, draft entries, and stat picks, and marks matching `slip_legs` as `voided = true` (effective odds 1.00x; full refund if all legs void).
- **Odds window:** Open for the next 2 days of scheduled games (whenever the site generates predictions).
- **Not built yet:** Model's own Daily Draft lineup and exact-score guessing game.
- **Virtual coins only:** Cannot be bought, sold, or redeemed for cash or prizes.
