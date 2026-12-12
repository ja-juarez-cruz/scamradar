-- grant the proposal checks
-- The table's check constraints call these functions as the person inserting, and functions
-- here are not executable by default: without this, every proposal fails with 42501. They only
-- look at the value they are given.
grant execute on function public.valid_sites(jsonb, integer, integer) to authenticated;
grant execute on function public.valid_contacts(jsonb, integer) to authenticated;
