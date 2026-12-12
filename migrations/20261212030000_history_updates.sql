-- history updates
-- A signed-in person's checks of a link are kept automatically, one entry per link: checking it
-- again updates that entry's result and time instead of adding another. Only its owner updates it,
-- and only the result columns: never who owns it or which link it is.
grant update (input_type, level, score, packs, created_at) on public.checks to authenticated;
create policy "own_update" on public.checks for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
