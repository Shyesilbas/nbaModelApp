-- The cloud writers (scripts/ops/sync_supabase.py, settle_supabase.py) use the secret key, which acts
-- as service_role. This project does not grant API roles table access automatically, so service_role
-- needs it explicitly. It still never touches picks or profiles.
grant select, insert, update on public.games to service_role;
