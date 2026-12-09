# Supabase (pick'em)

Sign-in and the "Modeli Yen" pick'em game. Only `games`, `profiles` and `picks` live here; full game data stays in the SQLite stores and the static site. Flow and secrets: [`docs/pipeline_overview.md`](../docs/pipeline_overview.md).

- `migrations/0001_pickem.sql`: tables, row-level security, the pick trigger (one of the two teams, before tip-off) and the score views. Run each file once, in order, in the Supabase SQL editor; later changes go in a new numbered file.
- `migrations/0002_coins.sql`: coins. Stake and frozen odds on each pick, no change or cancel, balance (100 at sign-up plus 10 a day, Istanbul days) computed by `coin_balance`, the caller's own via `my_balance()`.
- Writers: `scripts/ops/sync_supabase.py` (in `pages.yml`: games from yesterday to a week ahead, model odds) and `scripts/ops/settle_supabase.py` (in `snapshot.yml` every 10 minutes: final scores, which pay out the coins); both use the secret `SUPABASE_SECRET_KEY`.
- The Supabase GitHub integration applies new files in `migrations/` on push to main; 0001 and 0002 were run by hand and must be marked as applied in `supabase_migrations.schema_migrations`. The browser uses only the publishable key.
