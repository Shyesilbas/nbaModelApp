-- Daily draft: each day a user picks 5 players (any position) from that day's games. A player's
-- points are his ESPN fantasy points times his multiplier, frozen when he is added. Each player locks
-- at his own game's tip-off: until then he can be removed and replaced, after that he stays.
-- No prizes yet. Applied by the Supabase GitHub integration on push to main.
--
-- draft_pool    : who can be picked on a US game date and at what multiplier (cloud sync, secret key)
-- draft_entries : one row per user, date and picked player (at most 5 per user and date)
-- draft_scores  : ESPN fantasy points per game and player, written while games run and when final
-- draft_leaderboard : points per user and date, computed

create table public.draft_pool (
  game_date  date not null,
  player_id  integer not null,
  name       text not null,
  team       text not null,
  game_id    text not null references public.games (game_id) on delete cascade,
  avg_fp     real not null,
  games      integer not null,
  multiplier numeric(3, 1) not null check (multiplier between 1 and 3),
  updated_at timestamptz not null default now(),
  primary key (game_date, player_id)
);
create index draft_pool_game_idx on public.draft_pool (game_id);
alter table public.draft_pool enable row level security;
create policy "pool is public" on public.draft_pool for select to anon, authenticated using (true);
grant select on public.draft_pool to anon, authenticated;
grant select, insert, update, delete on public.draft_pool to service_role;

create table public.draft_scores (
  game_id    text not null references public.games (game_id) on delete cascade,
  player_id  integer not null,
  fp         real not null,
  final      boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (game_id, player_id)
);
alter table public.draft_scores enable row level security;
create policy "scores are public" on public.draft_scores for select to anon, authenticated using (true);
grant select on public.draft_scores to anon, authenticated;
grant select, insert, update on public.draft_scores to service_role;

create table public.draft_entries (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  game_date  date not null,
  player_id  integer not null,
  game_id    text not null references public.games (game_id),
  multiplier numeric(3, 1) not null,
  created_at timestamptz not null default now(),
  primary key (user_id, game_date, player_id),
  foreign key (game_date, player_id) references public.draft_pool (game_date, player_id)
);
create index draft_entries_date_idx on public.draft_entries (game_date);

-- Insert check: player in that day's pool, his game not started, at most 5 per day. The game and
-- multiplier come from the pool; whatever the browser sent is overwritten.
create function public.check_draft_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.draft_pool;
  tip timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text || new.game_date::text));
  select * into p from public.draft_pool where game_date = new.game_date and player_id = new.player_id;
  if not found then
    raise exception 'player not in the pool for this day';
  end if;
  select start_utc into tip from public.games where game_id = p.game_id;
  if tip is null or now() >= tip then
    raise exception 'this player''s game has started';
  end if;
  if (select count(*) from public.draft_entries where user_id = new.user_id and game_date = new.game_date) >= 5 then
    raise exception 'lineup is full';
  end if;
  new.game_id := p.game_id;
  new.multiplier := p.multiplier;
  new.created_at := now();
  return new;
end;
$$;
create trigger draft_entries_check before insert on public.draft_entries
  for each row execute function public.check_draft_entry();

alter table public.draft_entries enable row level security;
-- Your own lineup always; other people's players once their game has started (no copying).
create policy "entries visible" on public.draft_entries for select to anon, authenticated using (
  user_id = (select auth.uid())
  or exists (select 1 from public.games g where g.game_id = draft_entries.game_id and g.start_utc <= now())
);
create policy "own entry insert" on public.draft_entries for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own entry delete before tip-off" on public.draft_entries for delete to authenticated using (
  user_id = (select auth.uid())
  and exists (select 1 from public.games g where g.game_id = draft_entries.game_id and g.start_utc > now())
);
grant select on public.draft_entries to anon, authenticated;
grant insert, delete on public.draft_entries to authenticated;

-- Points per user and day: players whose games have scores so far (live, then final).
create view public.draft_leaderboard with (security_invoker = on) as
select
  e.user_id,
  pr.display_name,
  e.game_date,
  count(*)                                                       as players,
  count(s.player_id)                                             as scored,
  round(coalesce(sum(s.fp * e.multiplier), 0)::numeric, 1)       as points
from public.draft_entries e
join public.profiles pr on pr.id = e.user_id
left join public.draft_scores s on s.game_id = e.game_id and s.player_id = e.player_id
group by e.user_id, pr.display_name, e.game_date;
grant select on public.draft_leaderboard to anon, authenticated;
