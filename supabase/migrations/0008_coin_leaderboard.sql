-- Coin leaderboard. Applied by the Supabase GitHub integration on push to main.
--
-- Coins won per user and week (weeks start on Monday, by the US game date), from the three games:
--   picks : settled winner picks, net (a win adds floor(stake * odds) - stake, a loss takes the stake)
--   draft : daily draft prizes (draft_prizes)
--   stat  : stat pick prizes (stat_pick_results)
-- The start coins and the daily bonus are not counted, and neither are open picks. Every row it reads
-- is already public (settled picks belong to started games), so the view runs as the caller.

create view public.coin_leaderboard_weekly with (security_invoker = on) as
with events as (
  select p.user_id, g.game_date,
         case when p.pick = g.winner then floor(p.stake * p.odds)::integer - p.stake else -p.stake end as picks,
         0 as draft,
         0 as stat,
         1 as settled_picks
  from public.picks p
  join public.games g on g.game_id = p.game_id and g.winner is not null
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
