-- no email aliases
-- Reports, suggestions, radar proposals and store claims each count once per account, so an
-- address with a "+alias" (name+1@mail.com, name+2@mail.com) would let one person count many
-- times. Accounts with such an address can still check links and keep their history, but cannot
-- add to those counts. Server code asks the same question before spending a screenshot.

-- True when the signed-in person's email has a "+alias" before the @.
create function public.uses_email_alias()
returns boolean
language sql
stable
set search_path = ''
as $$ select coalesce(auth.email() ~ '\+[^@]*@', false) $$;
revoke execute on function public.uses_email_alias() from public, anon;
grant execute on function public.uses_email_alias() to authenticated;

drop policy "own_insert" on public.reports;
create policy "own_insert" on public.reports for insert to authenticated
  with check ((select auth.uid()) = owner_id and not (select public.uses_email_alias()));

drop policy "own_insert" on public.suggestions;
create policy "own_insert" on public.suggestions for insert to authenticated
  with check ((select auth.uid()) = owner_id and not (select public.uses_email_alias()));

drop policy "own_insert" on public.radar_proposals;
create policy "own_insert" on public.radar_proposals for insert to authenticated
  with check ((select auth.uid()) = owner_id and not (select public.uses_email_alias()));

drop policy "own_insert" on public.store_claims;
create policy "own_insert" on public.store_claims for insert to authenticated
  with check ((select auth.uid()) = owner_id and not (select public.uses_email_alias()));
