-- Draft prizes and postponed games. Applied by the GitHub integration on push.
--
-- Postponed or cancelled games: the settle job (scripts/ops/settle_supabase.py, secret key) deletes
-- the picks and draft lineup rows of a game ESPN marks postponed or cancelled. A deleted pick no
-- longer holds its stake, so the coins come back at once; a freed lineup slot can take another
-- player whose game has not started. If the game is rescheduled, it can be picked again.
--
-- Draft prizes: once every game of a draft day that has a drafted player is over, the day is ranked
-- (equal points share a rank) and coins are paid by percentile of the lineups that day:
--   top 1%  -> 100, top 5% -> 50, top 10% -> 30, top 20% -> 20, top 50% -> 10, below -> nothing.
-- A tier holds ranks up to ceil(entrants * share), so the day's winner is always in the top tier.
-- Prizes are written once per day and user into draft_prizes and count in coin_balance.

grant delete on public.picks to service_role;
grant select, delete on public.draft_entries to service_role;
grant select on public.picks to service_role;

create table public.draft_prizes (
  user_id    uuid not null references auth.users (id) on delete cascade,
  game_date  date not null,
  rank       integer not null check (rank >= 1),
  entrants   integer not null check (entrants >= 1),
  points     numeric(7, 1) not null,
  tier       text not null check (tier in ('1', '5', '10', '20', '50')),
  coins      integer not null check (coins > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, game_date)
);
create index draft_prizes_date_idx on public.draft_prizes (game_date);

alter table public.draft_prizes enable row level security;
create policy "prizes are public" on public.draft_prizes for select to anon, authenticated using (true);
grant select on public.draft_prizes to anon, authenticated;
grant select, insert on public.draft_prizes to service_role;

-- Coins of one user: start + daily bonus + settled picks - open stakes + draft prizes.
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
  )::integer;
$$;
revoke execute on function public.coin_balance(uuid) from public, anon, authenticated;

-- Pays the prizes of every finished draft day of the last week that has none yet. A day is finished
-- when each of its games with a drafted player has a winner and its final points are in, or tipped
-- off more than four hours ago (a game where no drafted player got on the floor has no points).
-- Returns the number of prize rows written. Called by the settle job only.
create function public.settle_draft_prizes() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  d date;
  written integer := 0;
  n integer;
begin
  for d in
    select e.game_date
    from public.draft_entries e
    where e.game_date >= (now() at time zone 'America/New_York')::date - 7
      and not exists (select 1 from public.draft_prizes p where p.game_date = e.game_date)
    group by e.game_date
    having bool_and(exists (
      select 1 from public.games g
      where g.game_id = e.game_id
        and g.winner is not null
        and (exists (select 1 from public.draft_scores s where s.game_id = g.game_id and s.final)
             or g.start_utc < now() - interval '4 hours')
    ))
  loop
    perform pg_advisory_xact_lock(hashtext('draft_prizes' || d::text));
    if exists (select 1 from public.draft_prizes p where p.game_date = d) then
      continue;
    end if;
    with totals as (
      select e.user_id, round(coalesce(sum(s.fp * e.multiplier), 0)::numeric, 1) as points
      from public.draft_entries e
      left join public.draft_scores s on s.game_id = e.game_id and s.player_id = e.player_id
      where e.game_date = d
      group by e.user_id
    ),
    ranked as (
      select user_id, points, rank() over (order by points desc) as rk, count(*) over () as total
      from totals
    ),
    tiered as (
      select user_id, points, rk, total,
        case
          when rk <= ceil(total * 0.01) then '1'
          when rk <= ceil(total * 0.05) then '5'
          when rk <= ceil(total * 0.10) then '10'
          when rk <= ceil(total * 0.20) then '20'
          when rk <= ceil(total * 0.50) then '50'
        end as tier
      from ranked
    )
    insert into public.draft_prizes (user_id, game_date, rank, entrants, points, tier, coins)
    select user_id, d, rk, total, points, tier,
      case tier when '1' then 100 when '5' then 50 when '10' then 30 when '20' then 20 else 10 end
    from tiered
    where tier is not null
    on conflict do nothing;
    get diagnostics n = row_count;
    written := written + n;
  end loop;
  return written;
end;
$$;
revoke execute on function public.settle_draft_prizes() from public, anon, authenticated;
grant execute on function public.settle_draft_prizes() to service_role;
