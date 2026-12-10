# Supabase (pick'em)

Sign-in and the "Modeli Yen" pick'em game. Only `games`, `profiles` and `picks` live here; full game data stays in the SQLite stores and the static site. Flow and secrets: [`docs/pipeline_overview.md`](../docs/pipeline_overview.md).

- `migrations/0001_pickem.sql`: tables, row-level security, the pick trigger (one of the two teams, before tip-off) and the score views. Run each file once, in order, in the Supabase SQL editor; later changes go in a new numbered file.
- `migrations/0002_coins.sql`: coins. Stake and frozen odds on each pick, no change or cancel, balance (100 at sign-up plus 10 a day, Istanbul days) computed by `coin_balance`, the caller's own via `my_balance()`.
- `migrations/0004_daily_draft.sql`: daily draft. `draft_pool` (players of a day with ESPN fantasy average and multiplier), `draft_entries` (up to 5 per user and day, multiplier frozen, each locked at his own tip-off), `draft_scores` (fantasy points per game and player) and the `draft_leaderboard` view.
- `migrations/0005_favorites.sql`: `favorites` (a user's players and teams, read and changed only by their owner, at most 50 of each kind).
- `migrations/0006_draft_prizes_and_postponed.sql`: `draft_prizes` (coins per user and draft day by percentile: top 1% 100, 5% 50, 10% 30, 20% 20, 50% 10), `settle_draft_prizes()` (service role only) and the balance that counts them; delete rights for the service role so a postponed game's picks (refund) and lineup rows can be removed.
- Writers: `scripts/ops/sync_supabase.py` (in `pages.yml`: games from yesterday to a week ahead, model odds, draft pool for today and tomorrow) and `scripts/ops/settle_supabase.py` (in `snapshot.yml` every 10 minutes: final scores, which pay out the coins, draft fantasy points while games run, refunds for postponed games and draft prizes); both use the secret `SUPABASE_SECRET_KEY`.
- The Supabase GitHub integration applies new files in `migrations/` on push to main; 0001 and 0002 were run by hand and must be marked as applied in `supabase_migrations.schema_migrations`. The browser uses only the publishable key.
