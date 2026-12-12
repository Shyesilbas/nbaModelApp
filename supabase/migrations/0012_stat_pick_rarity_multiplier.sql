-- Stat Picks rarity multiplier (replaces the 3-day player cooldown from 0011).
-- Applied by the Supabase GitHub integration on push to main.
--
-- Players can be picked again on any day. Instead of blocking repeat picks, each pick carries a
-- frozen rarity multiplier based on the player's last-15 average for that target:
--   - avg >= 0.80 * target (or unknown): 1.0x (standard contenders get no bonus)
--   - avg <  0.80 * target: round(min(4.0, ((0.80 * target) / avg)^2), 1)
-- At settlement, only hitting picks contribute to the average multiplier:
--   - 3 of 4 hits -> round(15 * avg_hit_mult) coins (15 to 60)
--   - 4 of 4 hits -> round(50 * avg_hit_mult) coins (50 to 200)
--   - fewer hits  -> 0 coins

create or replace function public.stat_pick_multiplier(stat text, avg_val real) returns numeric(3, 1)
language sql immutable set search_path = '' as $$
  select case
    when avg_val is null then 1.0::numeric(3, 1)
    when avg_val >= (case stat when 'pts' then 20.0 when 'reb' then 5.6 when 'ast' then 5.6 when 'fg3m' then 2.4 else 0.0 end)
      then 1.0::numeric(3, 1)
    when avg_val <= 0 then 4.0::numeric(3, 1)
    else round(
      least(
        4.0,
        greatest(
          1.0,
          power(((case stat when 'pts' then 20.0 when 'reb' then 5.6 when 'ast' then 5.6 when 'fg3m' then 2.4 else 1.0 end) / avg_val)::numeric, 2)
        )
      ),
      1
    )::numeric(3, 1)
  end;
$$;

alter table public.stat_picks
  add column if not exists multiplier numeric(3, 1) not null default 1.0
  check (multiplier between 1.0 and 4.0);

-- Removes the 3-day cooldown check and freezes the rarity multiplier from draft_pool on insert.
create or replace function public.check_stat_pick() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.draft_pool;
  tip timestamptz;
  avg_val real;
begin
  select * into p from public.draft_pool where game_date = new.game_date and player_id = new.player_id;
  if not found then
    raise exception 'player not in the pool for this day';
  end if;
  select start_utc into tip from public.games where game_id = p.game_id;
  if tip is null or now() >= tip then
    raise exception 'this player''s game has started';
  end if;

  avg_val := case new.stat
    when 'pts' then p.avg_pts
    when 'reb' then p.avg_reb
    when 'ast' then p.avg_ast
    when 'fg3m' then p.avg_fg3m
  end;

  new.game_id := p.game_id;
  new.multiplier := public.stat_pick_multiplier(new.stat, avg_val);
  new.created_at := now();
  return new;
end;
$$;

-- Pays settled stat pick days using the average rarity multiplier of the user's hitting picks.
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
    with scored as (
      select
        sp.user_id,
        sp.multiplier,
        coalesce(case sp.stat
          when 'pts' then s.pts >= 25
          when 'reb' then s.reb >= 7
          when 'ast' then s.ast >= 7
          when 'fg3m' then s.fg3m >= 3
        end, false) as is_hit
      from public.stat_picks sp
      left join public.draft_scores s on s.game_id = sp.game_id and s.player_id = sp.player_id
      where sp.game_date = d
    ),
    counted as (
      select
        user_id,
        count(*)::integer as picks,
        count(*) filter (where is_hit)::integer as hits,
        coalesce(avg(multiplier) filter (where is_hit), 1.0)::numeric as avg_hit_mult
      from scored
      group by user_id
    )
    insert into public.stat_pick_results (user_id, game_date, picks, hits, coins)
    select
      user_id,
      d,
      picks,
      hits,
      case
        when hits = 4 then round(50 * avg_hit_mult)::integer
        when hits = 3 then round(15 * avg_hit_mult)::integer
        else 0
      end
    from counted
    on conflict do nothing;
    get diagnostics n = row_count;
    written := written + n;
  end loop;
  return written;
end;
$$;
