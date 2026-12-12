-- Economy balance and Stat Picks depth. Applied by the Supabase GitHub integration on push to main.
--
-- 1. Stat Picks 3-day player cooldown: a user cannot pick the same player on consecutive days; once
--    picked on day D, that player is locked out for days D+1, D+2 and D+3 (enforced in check_stat_pick).
-- 2. Stat Picks prize calibration: 4 of 4 -> 50 coins (was 30), 3 of 4 -> 15 coins (was 10), so
--    hitting stat targets carries meaningful weight alongside Daily Draft and Pick'em.
-- 3. Pick'em per-pick stake cap: 200 coins max per winner or handicap pick (enforced in check_pick
--    and check_spread_pick triggers so historical rows are untouched), keeping single-game variance
--    balanced against Daily Draft (+100 max) and Stat Picks (+50 max).

create or replace function public.check_stat_pick() returns trigger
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
  if exists (
    select 1 from public.stat_picks prev
    where prev.user_id = new.user_id
      and prev.player_id = new.player_id
      and prev.game_date between new.game_date - 3 and new.game_date - 1
  ) then
    raise exception 'player used in the last 3 days';
  end if;
  new.game_id := p.game_id;
  new.created_at := now();
  return new;
end;
$$;

create or replace function public.settle_stat_picks() returns integer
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
    select user_id, d, picks, hits, case when hits = 4 then 50 when hits = 3 then 15 else 0 end
    from counted
    on conflict do nothing;
    get diagnostics n = row_count;
    written := written + n;
  end loop;
  return written;
end;
$$;

create or replace function public.check_pick() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  p real;
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));

  if new.stake > 200 then
    raise exception 'maximum stake is 200 coins';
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

  if new.stake > 200 then
    raise exception 'maximum stake is 200 coins';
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
