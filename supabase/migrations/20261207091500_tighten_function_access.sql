-- The membership helpers are only needed by signed-in people (row-level security calls them).
revoke all on function public.is_farm_member(uuid) from public, anon;
revoke all on function public.is_farm_manager(uuid) from public, anon;
grant execute on function public.is_farm_member(uuid) to authenticated;
grant execute on function public.is_farm_manager(uuid) to authenticated;
