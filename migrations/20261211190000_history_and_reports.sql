-- history and reports
-- checks: what a signed-in person chose to keep. Only its owner reads or deletes it.
-- subject is the link that was checked. A pasted message is never stored, only its result.
create table public.checks (
  id bigint generated always as identity primary key,
  owner_id text not null default auth.uid(),
  input_type text not null check (input_type in ('url', 'phone', 'text', 'image', 'rfc', 'app')),
  subject text check (char_length(subject) <= 2048),
  level text not null check (level in ('low', 'caution', 'high', 'inconclusive')),
  score integer not null check (score between 0 and 100),
  packs text[] not null default '{}' check (cardinality(packs) <= 20),
  created_at timestamptz not null default now(),
  constraint only_links_are_kept check (subject is null or input_type = 'url')
);
create index checks_owner_created_idx on public.checks (owner_id, created_at desc);

alter table public.checks enable row level security;
create policy "own_select" on public.checks for select to authenticated using ((select auth.uid()) = owner_id);
create policy "own_insert" on public.checks for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "own_delete" on public.checks for delete to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, delete on public.checks to authenticated;

-- reports: one row per person and domain, so each account counts once. Nobody reads
-- another person's rows: the public only gets how many people reported a domain,
-- through report_count, which only server code may call.
create table public.reports (
  id bigint generated always as identity primary key,
  owner_id text not null default auth.uid(),
  domain text not null check (
    char_length(domain) <= 253
    and domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
  ),
  created_at timestamptz not null default now(),
  constraint one_report_per_person unique (owner_id, domain)
);
create index reports_domain_created_idx on public.reports (domain, created_at);

alter table public.reports enable row level security;
create policy "own_select" on public.reports for select to authenticated using ((select auth.uid()) = owner_id);
create policy "own_insert" on public.reports for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "own_delete" on public.reports for delete to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, delete on public.reports to authenticated;
grant select on public.reports to service_role;

-- At most 10 reports per person in 24 hours, so one account cannot flood the counts.
-- It runs as the caller, so it counts only that person's rows.
create function public.limit_reports()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (
    select count(*) from public.reports
    where owner_id = new.owner_id and created_at > now() - interval '24 hours'
  ) >= 10 then
    raise exception 'report_limit' using hint = 'At most 10 reports in 24 hours.';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_reports() from public, anon, authenticated;
create trigger reports_daily_limit before insert on public.reports
  for each row execute function public.limit_reports();

-- How many people reported a domain in the last 180 days.
create function public.report_count(target text)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer from public.reports
  where domain = target and created_at > now() - interval '180 days';
$$;
revoke execute on function public.report_count(text) from public, anon, authenticated;
grant execute on function public.report_count(text) to service_role;
