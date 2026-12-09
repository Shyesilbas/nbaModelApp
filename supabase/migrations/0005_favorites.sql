-- Favorites: players and teams a user follows, shown on the profile page.
-- `ref` is the NBA player id or the team abbreviation; `name` is a display snapshot.

create table public.favorites (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('player', 'team')),
  ref text not null check (char_length(ref) between 1 and 20),
  name text check (char_length(name) <= 80),
  created_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);

alter table public.favorites enable row level security;

create policy "favorites: read own" on public.favorites
  for select to authenticated using (user_id = auth.uid());
create policy "favorites: add own" on public.favorites
  for insert to authenticated with check (user_id = auth.uid());
create policy "favorites: remove own" on public.favorites
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, delete on public.favorites to authenticated;

-- At most 50 favorites of each kind per user.
create function public.check_favorite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('favorites:' || new.user_id::text));
  if (select count(*) from public.favorites where user_id = new.user_id and kind = new.kind) >= 50 then
    raise exception 'too many favorites';
  end if;
  return new;
end;
$$;

create trigger favorites_check before insert on public.favorites
  for each row execute function public.check_favorite();
