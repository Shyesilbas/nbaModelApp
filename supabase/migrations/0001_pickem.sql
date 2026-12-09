-- Pick'em ("Modeli yen"): signed-in users pick the winner of each game before tip-off and are ranked
-- against each other and against the model. Run once in the Supabase SQL editor.
--
-- games    : one row per game, written only by the cloud sync (scripts/ops/sync_supabase.py, secret key)
-- profiles : display name per user (the login itself lives in auth.users)
-- picks    : one row per user and game; the database refuses it after tip-off or for a third team
-- leaderboard / leaderboard_weekly / model_record : scores computed from picks and results, not stored

-- Games ----------------------------------------------------------------------------------------------
create table public.games (
  game_id         text primary key,
  season          text not null,
  game_date       date not null,
  start_utc       timestamptz not null,
  season_type     text,
  home            text not null,
  away            text not null,
  home_score      integer,
  away_score      integer,
  winner          text,
  status          text,
  model_pick      text,
  model_home_prob real,
  updated_at      timestamptz not null default now()
);
create index games_date_idx on public.games (game_date);

alter table public.games enable row level security;
create policy "games are public" on public.games for select to anon, authenticated using (true);
grant select on public.games to anon, authenticated;

-- Profiles -------------------------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 24),
  created_at   timestamptz not null default now()
);
create unique index profiles_name_key on public.profiles (lower(display_name));

alter table public.profiles enable row level security;
create policy "names are public" on public.profiles for select to anon, authenticated using (true);
create policy "own profile insert" on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant select on public.profiles to anon, authenticated;
grant insert, update (display_name) on public.profiles to authenticated;

-- Picks ----------------------------------------------------------------------------------------------
create table public.picks (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_id    text not null references public.games (game_id) on delete cascade,
  pick       text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id)
);
create index picks_game_idx on public.picks (game_id);

-- A pick must name one of the two teams and arrive before tip-off (checked on insert and update).
create function public.check_pick() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
begin
  select * into g from public.games where game_id = new.game_id;
  if not found then
    raise exception 'unknown game %', new.game_id;
  end if;
  if new.pick not in (g.home, g.away) then
    raise exception 'pick must be % or %', g.home, g.away;
  end if;
  if now() >= g.start_utc then
    raise exception 'picks for this game closed at tip-off';
  end if;
  if tg_op = 'UPDATE' and new.game_id <> old.game_id then
    raise exception 'game of a pick cannot change';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger picks_check before insert or update on public.picks
  for each row execute function public.check_pick();

alter table public.picks enable row level security;
-- Your own picks always; everyone's once the game has started (no copying before tip-off).
create policy "picks visible" on public.picks for select to anon, authenticated using (
  user_id = (select auth.uid())
  or exists (select 1 from public.games g where g.game_id = picks.game_id and g.start_utc <= now())
);
create policy "own pick insert" on public.picks for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own pick update" on public.picks for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own pick delete before tip-off" on public.picks for delete to authenticated using (
  user_id = (select auth.uid())
  and exists (select 1 from public.games g where g.game_id = picks.game_id and g.start_utc > now())
);
grant select on public.picks to anon, authenticated;
grant insert, delete on public.picks to authenticated;
grant update (pick) on public.picks to authenticated;

-- Scores ---------------------------------------------------------------------------------------------
-- Per user and season: graded picks, correct ones, and how the model did on the same games.
create view public.leaderboard with (security_invoker = on) as
select
  p.user_id,
  pr.display_name,
  g.season,
  count(*)                                                    as graded,
  count(*) filter (where p.pick = g.winner)                   as correct,
  count(*) filter (where g.model_pick = g.winner)             as model_correct,
  count(*) filter (where g.model_pick is not null)            as model_graded
from public.picks p
join public.games g on g.game_id = p.game_id and g.winner is not null
join public.profiles pr on pr.id = p.user_id
group by p.user_id, pr.display_name, g.season;

-- The same per week (weeks start on Monday, by the US game date).
create view public.leaderboard_weekly with (security_invoker = on) as
select
  p.user_id,
  pr.display_name,
  g.season,
  date_trunc('week', g.game_date)::date                       as week_start,
  count(*)                                                    as graded,
  count(*) filter (where p.pick = g.winner)                   as correct,
  count(*) filter (where g.model_pick = g.winner)             as model_correct,
  count(*) filter (where g.model_pick is not null)            as model_graded
from public.picks p
join public.games g on g.game_id = p.game_id and g.winner is not null
join public.profiles pr on pr.id = p.user_id
group by p.user_id, pr.display_name, g.season, date_trunc('week', g.game_date);

-- The model on every graded game, for the "model" row of the table.
create view public.model_record with (security_invoker = on) as
select
  season,
  count(*)                                    as graded,
  count(*) filter (where model_pick = winner) as correct
from public.games
where winner is not null and model_pick is not null
group by season;

grant select on public.leaderboard, public.leaderboard_weekly, public.model_record to anon, authenticated;
