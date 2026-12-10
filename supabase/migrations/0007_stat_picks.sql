-- Player stat picks. Applied by the Supabase GitHub integration on push to main.
--
-- Each US game day a user picks one player per target from that day's draft pool:
--   pts  -> 25 or more points      reb  -> 7 or more rebounds
--   ast  -> 7 or more assists      fg3m -> 3 or more threes made
-- Free to enter. The targets are separate picks and take four different players. Each pick locks at
-- its player's tip-off; until then it can be removed and replaced. A player who does not play misses.
-- A postponed or cancelled game's picks are deleted by the settle job (the slot frees up).
-- Once every game holding a pick of the day is over, each user's hits are counted and paid once:
--   4 of 4 -> 30 coins, 3 of 4 -> 10 coins, fewer -> nothing.
--
-- draft_pool   : + last-15 averages per target (written by scripts/ops/sync_supabase.py)
-- draft_scores : + points, rebounds, assists and threes per game and player (scripts/ops/settle_supabase.py)
-- stat_picks        : one row per user, day and target
-- stat_pick_results : hits and coins per user and day, written by settle_stat_picks()

alter table public.draft_pool
  add column avg_pts real,
  add column avg_reb real,
  add column avg_ast real,
  add column avg_fg3m real;

alter table public.draft_scores
  add column pts integer,
  add column reb integer,
  add column ast integer,
  add column fg3m integer;

create table public.stat_picks (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_date  date not null,
  stat       text not null check (stat in ('pts', 'reb', 'ast', 'fg3m')),
  player_id  integer not null,
  game_id    text not null references public.games (game_id),
  created_at timestamptz not null default now(),
  primary key (user_id, game_date, stat),
  unique (user_id, game_date, player_id),
  foreign key (game_date, player_id) references public.draft_pool (game_date, player_id)
);
create index stat_picks_date_idx on public.stat_picks (game_date);
create index stat_picks_game_idx on public.stat_picks (game_id);

-- Insert check: player in that day's pool and his game not started. The game comes from the pool;
-- whatever the browser sent is overwritten. One player per target and day is the table's own keys.
create function public.check_stat_pick() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.draft_pool;
  tip timestamptz;
begin
  select * into p from public.draft_pool where game_date = new.game_date and player_id = new.player_id;
  if not found then
    raise exception 'player not in the pool for this day';
  end if;
  select start_utc into tip from public.games where game_id = p.game_id;
  if tip is null or now() >= tip then
    raise exception 'this player''s game has started';
  end if;
  new.game_id := p.game_id;
  new.created_at := now();
  return new;
end;
$$;
create trigger stat_picks_check before insert on public.stat_picks
  for each row execute function public.check_stat_pick();

alter table public.stat_picks enable row level security;
-- Your own picks always; other people's once that player's game has started (no copying).
create policy "stat picks visible" on public.stat_picks for select to anon, authenticated using (
  user_id = (select auth.uid())
  or exists (select 1 from public.games g where g.game_id = stat_picks.game_id and g.start_utc <= now())
);
create policy "own stat pick insert" on public.stat_picks for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own stat pick delete before tip-off" on public.stat_picks for delete to authenticated using (
  user_id = (select auth.uid())
  and exists (select 1 from public.games g where g.game_id = stat_picks.game_id and g.start_utc > now())
);
grant select on public.stat_picks to anon, authenticated;
grant insert, delete on public.stat_picks to authenticated;
grant select, delete on public.stat_picks to service_role;

create table public.stat_pick_results (
  user_id    uuid not null references auth.users (id) on delete cascade,
  game_date  date not null,
  picks      integer not null check (picks between 1 and 4),
  hits       integer not null check (hits between 0 and 4),
  coins      integer not null check (coins >= 0),
  created_at timestamptz not null default now(),
  primary key (user_id, game_date)
);
create index stat_pick_results_date_idx on public.stat_pick_results (game_date);

alter table public.stat_pick_results enable row level security;
create policy "stat results are public" on public.stat_pick_results for select to anon, authenticated using (true);
grant select on public.stat_pick_results to anon, authenticated;
grant select, insert on public.stat_pick_results to service_role;

-- Coins of one user: start + daily bonus + settled picks - open stakes + draft prizes + stat pick prizes.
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
    + coalesce((select sum(d.coins) from public.draft_prizes d where d.user_id = uid), 0)
    + coalesce((select sum(r.coins) from public.stat_pick_results r where r.user_id = uid), 0)
  )::integer;
$$;
revoke execute on function public.coin_balance(uuid) from public, anon, authenticated;

-- Counts and pays every finished stat pick day of the last week that has no results yet. A day is
-- finished when each of its games holding a pick has a winner and its final stat lines are in, or
-- tipped off more than four hours ago (a game where no picked player got on the floor has no lines).
-- Returns the number of result rows written. Called by the settle job only.
create function public.settle_stat_picks() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  d date;
  written integer := 0;
  n integer;
begin
  for d in
    select sp.game_date
    from public.stat_picks sp
    where sp.game_date >= (now() at time zone 'America/New_York')::date - 7
      and not exists (select 1 from public.stat_pick_results r where r.game_date = sp.game_date)
    group by sp.game_date
    having bool_and(exists (
      select 1 from public.games g
      where g.game_id = sp.game_id
        and g.winner is not null
        and (exists (select 1 from public.draft_scores s where s.game_id = g.game_id and s.final and s.pts is not null)
             or g.start_utc < now() - interval '4 hours')
    ))
  loop
    perform pg_advisory_xact_lock(hashtext('stat_picks' || d::text));
    if exists (select 1 from public.stat_pick_results r where r.game_date = d) then
      continue;
    end if;
    with counted as (
      select sp.user_id,
        count(*)::integer as picks,
        count(*) filter (where case sp.stat
                                 when 'pts' then s.pts >= 25
                                 when 'reb' then s.reb >= 7
                                 when 'ast' then s.ast >= 7
                                 when 'fg3m' then s.fg3m >= 3
                               end)::integer as hits
      from public.stat_picks sp
      left join public.draft_scores s on s.game_id = sp.game_id and s.player_id = sp.player_id
      where sp.game_date = d
      group by sp.user_id
    )
    insert into public.stat_pick_results (user_id, game_date, picks, hits, coins)
    select user_id, d, picks, hits, case when hits = 4 then 30 when hits = 3 then 10 else 0 end
    from counted
    on conflict do nothing;
    get diagnostics n = row_count;
    written := written + n;
  end loop;
  return written;
end;
$$;
revoke execute on function public.settle_stat_picks() from public, anon, authenticated;
grant execute on function public.settle_stat_picks() to service_role;
