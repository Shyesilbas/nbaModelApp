-- Multi-game prediction slips (parlays) and one-market-per-game rule.
-- Applied by the Supabase GitHub integration on push to main.
--
-- Rules enforced in the database:
--   1. One market per game for single picks: a user cannot hold both a winner pick (`picks`) and a
--      handicap pick (`spread_picks`) on the same game (checked on new inserts; older rows stay valid).
--   2. Slips (`slips` + `slip_legs`): 2 to 20 games per slip, at most one leg per game (either winner
--      `ml` or handicap `spread`), stake 5 to 20,000 coins from the same derived balance, placed
--      atomically via `place_slip(p_stake, p_legs)`. Every leg freezes its server-side odds (and line
--      for handicap) before tip-off.
--   3. Settlement: a slip wins when every non-voided leg wins, paying floor(stake * total_odds) capped
--      at 100,000,000 coins. If any non-voided leg loses, the slip loses its stake. Postponed or
--      cancelled games mark matching legs `voided = true` (effective odds 1.000); if all legs are
--      voided, the stake is refunded (net 0).

create table public.slips (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  stake      integer not null check (stake between 5 and 20000),
  created_at timestamptz not null default now()
);
create index slips_user_created_idx on public.slips (user_id, created_at desc);

create table public.slip_legs (
  slip_id    uuid not null references public.slips (id) on delete cascade,
  game_id    text not null references public.games (game_id) on delete cascade,
  market     text not null check (market in ('ml', 'spread')),
  pick       text not null,
  line       numeric(5, 1),
  odds       numeric(10, 3) not null check (odds >= 1),
  voided     boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (slip_id, game_id),
  check ((market = 'ml' and line is null) or (market = 'spread' and line is not null))
);
create index slip_legs_game_idx on public.slip_legs (game_id);

-- Exact numeric product aggregate for slip combined odds.
create function public.mul_numeric(a numeric, b numeric) returns numeric
language sql immutable strict set search_path = '' as $$
  select a * b;
$$;

create aggregate public.product_numeric(numeric) (
  sfunc = public.mul_numeric,
  stype = numeric,
  initcond = '1'
);

-- Outcome of one non-voided slip leg: true (won), false (lost), or null (not settled yet).
create function public.slip_leg_won(market text, pick text, line numeric, g public.games) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when market = 'spread' then public.spread_won(pick, line, g)
    when g.winner is null then null
    else pick = g.winner
  end;
$$;

-- RLS on slips and slip_legs: your own always; others' only after every leg has tipped off.
alter table public.slips enable row level security;
create policy "slips visible" on public.slips for select to anon, authenticated using (
  user_id = (select auth.uid())
  or not exists (
    select 1
    from public.slip_legs l
    join public.games g on g.game_id = l.game_id
    where l.slip_id = slips.id and g.start_utc > now()
  )
);

alter table public.slip_legs enable row level security;
create policy "slip legs visible" on public.slip_legs for select to anon, authenticated using (
  exists (select 1 from public.slips s where s.id = slip_legs.slip_id and s.user_id = (select auth.uid()))
  or exists (select 1 from public.games g where g.game_id = slip_legs.game_id and g.start_utc <= now())
);

grant select on public.slips, public.slip_legs to anon, authenticated;
grant select, delete on public.slips to service_role;
grant select, update (voided), delete on public.slip_legs to service_role;

-- Balance: as in 0010_handicap_picks.sql, plus slips (open and lost slips hold/lose their stake;
-- won slips add floor(stake * total_odds) - stake; fully voided slips refund 0 net).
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
    + coalesce((
        select sum(case
                     when agg.active = 0 then 0
                     when agg.pending = 0 and agg.lost = 0 then
                       least(floor(sl.stake * round(agg.total_odds, 3)), 100000000)::integer - sl.stake
                     else -sl.stake
                   end)
        from public.slips sl
        join lateral (
          select
            count(*) filter (where not l.voided) as active,
            count(*) filter (where not l.voided and public.slip_leg_won(l.market, l.pick, l.line, g) = false) as lost,
            count(*) filter (where not l.voided and public.slip_leg_won(l.market, l.pick, l.line, g) is null) as pending,
            coalesce(public.product_numeric(l.odds) filter (where not l.voided), 1::numeric) as total_odds
          from public.slip_legs l
          join public.games g on g.game_id = l.game_id
          where l.slip_id = sl.id
        ) agg on true
        where sl.user_id = uid), 0)
    + coalesce((select sum(d.coins) from public.draft_prizes d where d.user_id = uid), 0)
    + coalesce((select sum(r.coins) from public.stat_pick_results r where r.user_id = uid), 0)
  )::integer;
$$;
revoke execute on function public.coin_balance(uuid) from public, anon, authenticated;

-- Coin leaderboard: fully settled slips count in the picks column alongside single picks.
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
  select sl.user_id, agg.settle_date,
         case
           when agg.lost = 0 then least(floor(sl.stake * round(agg.total_odds, 3)), 100000000)::integer - sl.stake
           else -sl.stake
         end,
         0, 0, 1
  from public.slips sl
  join lateral (
    select
      count(*) filter (where not l.voided) as active,
      count(*) filter (where not l.voided and public.slip_leg_won(l.market, l.pick, l.line, g) = false) as lost,
      count(*) filter (where not l.voided and public.slip_leg_won(l.market, l.pick, l.line, g) is null) as pending,
      coalesce(public.product_numeric(l.odds) filter (where not l.voided), 1::numeric) as total_odds,
      max(g.game_date) filter (where not l.voided) as settle_date
    from public.slip_legs l
    join public.games g on g.game_id = l.game_id
    where l.slip_id = sl.id
  ) agg on true
  where agg.active > 0 and agg.pending = 0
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

-- Atomic multi-game slip placement: 2..20 legs, one market per game, server-side odds and line.
create function public.place_slip(p_stake integer, p_legs jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_slip_id uuid;
  v_count integer;
  leg jsonb;
  v_game_id text;
  v_market text;
  v_pick text;
  v_line numeric(5, 1);
  v_odds numeric(10, 3);
  g public.games;
  p real;
begin
  if uid is null then
    raise exception 'sign in required';
  end if;

  -- Same advisory lock as single picks so parallel requests cannot double-spend coins.
  perform pg_advisory_xact_lock(hashtext(uid::text));

  if p_stake is null or p_stake < 5 then
    raise exception 'minimum stake is 5 coins';
  end if;
  if p_stake > 20000 then
    raise exception 'maximum stake is 20000 coins';
  end if;
  if p_legs is null or jsonb_typeof(p_legs) <> 'array' then
    raise exception 'invalid slip legs';
  end if;

  v_count := jsonb_array_length(p_legs);
  if v_count < 2 then
    raise exception 'slip requires at least 2 games';
  end if;
  if v_count > 20 then
    raise exception 'maximum 20 games per slip';
  end if;

  if p_stake > public.coin_balance(uid) then
    raise exception 'not enough coins';
  end if;

  insert into public.slips (user_id, stake)
  values (uid, p_stake)
  returning id into v_slip_id;

  for leg in select * from jsonb_array_elements(p_legs)
  loop
    v_game_id := leg->>'game_id';
    v_market := leg->>'market';
    v_pick := leg->>'pick';

    if v_game_id is null or v_market not in ('ml', 'spread') or v_pick is null then
      raise exception 'invalid slip leg';
    end if;

    if exists (select 1 from public.slip_legs where slip_id = v_slip_id and game_id = v_game_id) then
      raise exception 'one pick per game in a slip';
    end if;

    select * into g from public.games where game_id = v_game_id;
    if not found then
      raise exception 'unknown game %', v_game_id;
    end if;
    if v_pick not in (g.home, g.away) then
      raise exception 'pick must be % or %', g.home, g.away;
    end if;
    if now() >= g.start_utc then
      raise exception 'picks for this game closed at tip-off';
    end if;

    if v_market = 'ml' then
      p := case when v_pick = g.home then g.model_home_prob else 1 - g.model_home_prob end;
      if p is null or p <= 0 or p >= 1 then
        raise exception 'no odds for this game yet';
      end if;
      v_line := null;
    else
      if g.spread_home_line is null or g.spread_home_prob is null then
        raise exception 'no odds for this game yet';
      end if;
      p := case when v_pick = g.home then g.spread_home_prob else 1 - g.spread_home_prob end;
      if p <= 0 or p >= 1 then
        raise exception 'no odds for this game yet';
      end if;
      v_line := case when v_pick = g.home then g.spread_home_line else -g.spread_home_line end;
    end if;

    v_odds := round((1 / p)::numeric, 3);

    insert into public.slip_legs (slip_id, game_id, market, pick, line, odds)
    values (v_slip_id, v_game_id, v_market, v_pick, v_line, v_odds);
  end loop;

  return v_slip_id;
end;
$$;
revoke execute on function public.place_slip(integer, jsonb) from public, anon;
grant execute on function public.place_slip(integer, jsonb) to authenticated;

-- Single-pick triggers: enforce one market per game (cannot hold both winner and handicap single pick).
create or replace function public.check_pick() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  p real;
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));

  if new.stake < 5 then
    raise exception 'minimum stake is 5 coins';
  end if;
  if new.stake > 20000 then
    raise exception 'maximum stake is 20000 coins';
  end if;
  if exists (select 1 from public.spread_picks where user_id = new.user_id and game_id = new.game_id) then
    raise exception 'already picked other market for this game';
  end if;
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
  p := case when new.pick = g.home then g.model_home_prob else 1 - g.model_home_prob end;
  if p is null or p <= 0 or p >= 1 then
    raise exception 'no odds for this game yet';
  end if;
  if new.stake > public.coin_balance(new.user_id) then
    raise exception 'not enough coins';
  end if;

  new.odds := round((1 / p)::numeric, 3);
  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.check_spread_pick() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  p real;
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));

  if new.stake < 5 then
    raise exception 'minimum stake is 5 coins';
  end if;
  if new.stake > 20000 then
    raise exception 'maximum stake is 20000 coins';
  end if;
  if exists (select 1 from public.picks where user_id = new.user_id and game_id = new.game_id) then
    raise exception 'already picked other market for this game';
  end if;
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
