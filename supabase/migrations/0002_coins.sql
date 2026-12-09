-- Coins on the winner pick. Run once in the Supabase SQL editor, after 0001_pickem.sql.
--
-- Every user starts with 100 coins and gets 10 more every day (Istanbul midnight), counted from the
-- day the account was created, so no scheduled job is needed. A pick now carries a stake (1 to 10,000
-- and at most the free balance) and the odds of the moment it was placed: 1 / the model's probability
-- for that team, uncapped. A pick is final: no change, no cancel. Picks close at tip-off; a game with
-- no model probability yet takes no picks. A winning pick pays floor(stake * odds) back.

-- Picks: stake and frozen odds; no update or delete from the browser any more.
-- (The table is empty at this point: no game was in the games table while picks existed.)
alter table public.picks
  add column stake integer not null check (stake between 1 and 10000),
  add column odds numeric(10, 3) not null check (odds >= 1);

drop policy "own pick update" on public.picks;
drop policy "own pick delete before tip-off" on public.picks;
revoke update, delete on public.picks from authenticated;

drop trigger picks_check on public.picks;
drop function public.check_pick();

-- Coins of one user: start + daily bonus + settled results - open stakes.
create function public.coin_balance(uid uuid) returns integer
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
  )::integer;
$$;

-- The signed-in user's own balance (the browser cannot ask for anyone else's).
create function public.my_balance() returns integer
language sql stable security definer set search_path = '' as $$
  select public.coin_balance(auth.uid());
$$;
revoke execute on function public.coin_balance(uuid) from public, anon, authenticated;
grant execute on function public.my_balance() to authenticated;

-- Insert check: one of the two teams, before tip-off, model probability known, stake affordable.
-- Odds are set here from the games table; whatever the browser sent is overwritten.
create function public.check_pick() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  p real;
begin
  -- One pick at a time per user, so two parallel picks cannot both spend the same coins.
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
create trigger picks_check before insert on public.picks
  for each row execute function public.check_pick();
