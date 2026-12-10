-- my_balance() was still executable by visitors (functions get EXECUTE for PUBLIC by default); for
-- them it only returned the starting 100. Signed-in users keep their grant from 0002_coins.sql.
revoke execute on function public.my_balance() from public, anon;
grant execute on function public.my_balance() to authenticated;
