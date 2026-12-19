-- Pick'em stake limits: every winner or handicap pick stakes 5 to 20,000 coins (was 1 to 200, cap
-- from 0011). Applied by the Supabase GitHub integration on push to main.
--
-- The column checks allow 1 to 20,000 so older picks of 1 to 4 coins stay valid; the 5-coin minimum
-- and the 20,000 maximum for new picks are enforced in the check_pick and check_spread_pick triggers.
-- A pick still cannot stake more than the user's balance.

-- Drop the old stake checks (1 to 10,000 from 0002 and 0010) whatever name Postgres gave them.
do $$
declare
  r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
    from pg_constraint c
    where c.contype = 'c'
      and c.conrelid in ('public.picks'::regclass, 'public.spread_picks'::regclass)
      and pg_get_constraintdef(c.oid) ilike '%stake%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end;
$$;

alter table public.picks add constraint picks_stake_check check (stake between 1 and 20000);
alter table public.spread_picks add constraint spread_picks_stake_check check (stake between 1 and 20000);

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
