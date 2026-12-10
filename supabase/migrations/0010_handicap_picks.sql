-- Handicap picks. Applied by the Supabase GitHub integration on push to main.
--
-- The line comes from the model's own score margin, never from a market: the side behind in the score
-- projection gets the margin's whole part + 0.5, the side ahead the same line negative (model 113-111
-- gives the away side +2.5 and the home side -2.5). Lines end in .5, so there is no push.
-- The cloud sync (scripts/ops/sync_supabase.py) writes the home line and the model's probability that
-- the home side covers it on every run, so lines and odds move with the model like the winner odds.
-- A pick freezes the line and the odds (1 / the probability of the picked side) when it is placed,
-- carries a stake from the same coin balance, is final, and closes at tip-off. It wins when the picked
-- side's score plus its line is above the other side's score; the payout is floor(stake * odds).

alter table public.games
  add column spread_home_line numeric(5, 1) check (spread_home_line is null or spread_home_line % 1 <> 0),
  add column spread_home_prob real check (spread_home_prob is null or (spread_home_prob > 0 and spread_home_prob < 1));

create table public.spread_picks (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_id    text not null references public.games (game_id) on delete cascade,
  pick       text not null,
  line       numeric(5, 1) not null,
  stake      integer not null check (stake between 1 and 10000),
  odds       numeric(10, 3) not null check (odds >= 1),
  created_at timestamptz not null default now(),
  primary key (user_id, game_id)
);
create index spread_picks_game_idx on public.spread_picks (game_id);

-- Won (true), lost (false) or not settled (null) for a picked side, its line and the game's scores.
create function public.spread_won(pick text, line numeric, g public.games) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when g.winner is null or g.home_score is null or g.away_score is null then null
    when pick = g.home then g.home_score + line > g.away_score
    else g.away_score + line > g.home_score
  end;
$$;

-- Insert check: one of the two teams, before tip-off, a line known, stake affordable. Line and odds
-- are set here from the games table; whatever the browser sent is overwritten.
create function public.check_spread_pick() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  p real;
begin
  -- Same lock as winner picks, so a winner pick and a handicap pick cannot spend the same coins.
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));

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
  if g.spread_home_line is null or g.spread_home_prob is null then
    raise exception 'no odds for this game yet';
  end if;
  p := case when new.pick = g.home then g.spread_home_prob else 1 - g.spread_home_prob end;
  if p <= 0 or p >= 1 then
    raise exception 'no odds for this game yet';
  end if;
  if new.stake > public.coin_balance(new.user_id) then
    raise exception 'not enough coins';
  end if;

  new.line := case when new.pick = g.home then g.spread_home_line else -g.spread_home_line end;
  new.odds := round((1 / p)::numeric, 3);
  new.created_at := now();
  return new;
end;
$$;
create trigger spread_picks_check before insert on public.spread_picks
  for each row execute function public.check_spread_pick();

alter table public.spread_picks enable row level security;
-- Your own picks always; everyone's once the game has started (no copying before tip-off).
create policy "spread picks visible" on public.spread_picks for select to anon, authenticated using (
  user_id = (select auth.uid())
  or exists (select 1 from public.games g where g.game_id = spread_picks.game_id and g.start_utc <= now())
);
create policy "own spread pick insert" on public.spread_picks for insert to authenticated
  with check (user_id = (select auth.uid()));
grant select on public.spread_picks to anon, authenticated;
grant insert (user_id, game_id, pick, line, stake, odds) on public.spread_picks to authenticated;
-- The settle job deletes a postponed game's handicap picks (the stakes come back).
grant select, delete on public.spread_picks to service_role;

-- Balance: as in 0007_stat_picks.sql, plus handicap picks (open ones hold their stake).
create or replace function public.coin_balance(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select (
    100
    + 10 * greatest(0,
        (now() at time zone 'Europe/Istanbul')::date
        - (select (u.created_at at time zone 'Europe/Istanbul')::date from auth.users u where u.id = uid))
    + coalesce((
        select sum(case
                     when g.winner is null then -p.stake
                     when p.pick = g.winner then floor(p.stake * p.odds)::integer - p.stake
                     else -p.stake
                   end)
        from public.picks p join public.games g on g.game_id = p.game_id
        where p.user_id = uid), 0)
    + coalesce((
        select sum(case public.spread_won(s.pick, s.line, g)
                     when true then floor(s.stake * s.odds)::integer - s.stake
                     else -s.stake
                   end)
        from public.spread_picks s join public.games g on g.game_id = s.game_id
        where s.user_id = uid), 0)
    + coalesce((select sum(d.coins) from public.draft_prizes d where d.user_id = uid), 0)
    + coalesce((select sum(r.coins) from public.stat_pick_results r where r.user_id = uid), 0)
  )::integer;
$$;
revoke execute on function public.coin_balance(uuid) from public, anon, authenticated;

-- Coin leaderboard: settled handicap picks count in the picks column, like winner picks.
create or replace view public.coin_leaderboard_weekly with (security_invoker = on) as
with events as (
  select p.user_id, g.game_date,
         case when p.pick = g.winner then floor(p.stake * p.odds)::integer - p.stake else -p.stake end as picks,
         0 as draft,
         0 as stat,
         1 as settled_picks
  from public.picks p
  join public.games g on g.game_id = p.game_id and g.winner is not null
  union all
  select s.user_id, g.game_date,
         case when public.spread_won(s.pick, s.line, g) then floor(s.stake * s.odds)::integer - s.stake else -s.stake end,
         0, 0, 1
  from public.spread_picks s
  join public.games g on g.game_id = s.game_id and g.winner is not null
  where g.home_score is not null and g.away_score is not null
  union all
  select d.user_id, d.game_date, 0, d.coins, 0, 0 from public.draft_prizes d
  union all
  select r.user_id, r.game_date, 0, 0, r.coins, 0 from public.stat_pick_results r where r.coins > 0
)
select
  e.user_id,
  pr.display_name,
  date_trunc('week', e.game_date)::date                     as week_start,
  sum(e.picks)::integer                                     as picks,
  sum(e.draft)::integer                                     as draft,
  sum(e.stat)::integer                                      as stat,
  (sum(e.picks) + sum(e.draft) + sum(e.stat))::integer      as total,
  sum(e.settled_picks)::integer                             as settled_picks
from events e
join public.profiles pr on pr.id = e.user_id
group by e.user_id, pr.display_name, date_trunc('week', e.game_date);

grant select on public.coin_leaderboard_weekly to anon, authenticated;
