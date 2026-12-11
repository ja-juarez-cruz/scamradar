-- radar suggestions
-- A signed-in person proposes a clean site for a country radar's list. Nothing is added by
-- itself: the radar's maintainer reviews each one, so a scam site cannot list itself.
-- Only its owner reads or deletes a suggestion; the maintainer reads them with `db query`.
create table public.suggestions (
  id bigint generated always as identity primary key,
  owner_id text not null default auth.uid(),
  pack_id text not null check (pack_id ~ '^[a-z]{2,10}$'),
  url text not null check (char_length(url) <= 300 and url ~ '^https://'),
  created_at timestamptz not null default now(),
  constraint one_suggestion_per_person unique (owner_id, pack_id, url)
);
create index suggestions_pack_created_idx on public.suggestions (pack_id, created_at);

alter table public.suggestions enable row level security;
create policy "own_select" on public.suggestions for select to authenticated using ((select auth.uid()) = owner_id);
create policy "own_insert" on public.suggestions for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "own_delete" on public.suggestions for delete to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, delete on public.suggestions to authenticated;

-- At most 10 suggestions per person in 24 hours. It runs as the caller, so it counts only that person's rows.
create function public.limit_suggestions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (
    select count(*) from public.suggestions
    where owner_id = new.owner_id and created_at > now() - interval '24 hours'
  ) >= 10 then
    raise exception 'suggestion_limit' using hint = 'At most 10 suggestions in 24 hours.';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_suggestions() from public, anon, authenticated;
create trigger suggestions_daily_limit before insert on public.suggestions
  for each row execute function public.limit_suggestions();
