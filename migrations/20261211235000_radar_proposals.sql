-- radar proposals
-- A signed-in person asks for their country's radar and lists what it should know: brands
-- that scammers copy, where to report, and common scams. Each person counts once per country,
-- so the counts show which radar to build next. Only its owner reads or deletes a proposal;
-- the public only gets how many people asked for each country, through radar_votes, which
-- only server code may call. The maintainer reads the proposals with `db query`.

-- A list of {name, url} pairs: every name 1 to 80 characters, every url an https address.
create function public.valid_sites(sites jsonb, fewest integer, most integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(sites) is distinct from 'array' then false
    when jsonb_array_length(sites) not between fewest and most then false
    else not exists (
      select 1 from jsonb_array_elements(sites) as site
      where case
        when jsonb_typeof(site) is distinct from 'object' then true
        when jsonb_typeof(site -> 'name') is distinct from 'string' then true
        when jsonb_typeof(site -> 'url') is distinct from 'string' then true
        when char_length(btrim(site ->> 'name')) not between 1 and 80 then true
        when char_length(site ->> 'url') > 300 then true
        else (site ->> 'url') !~ '^https://[^\s/?#]+\.[^\s/?#]+(/\S*)?$'
      end
    )
  end;
$$;

create table public.radar_proposals (
  id bigint generated always as identity primary key,
  owner_id text not null default auth.uid(),
  country text not null check (country ~ '^[A-Z]{2}$'),
  brands jsonb not null check (public.valid_sites(brands, 1, 10) and octet_length(brands::text) <= 8000),
  report_to jsonb not null default '[]' check (public.valid_sites(report_to, 0, 5) and octet_length(report_to::text) <= 4000),
  scams text check (char_length(scams) <= 1000),
  created_at timestamptz not null default now(),
  constraint one_proposal_per_country unique (owner_id, country)
);
create index radar_proposals_country_idx on public.radar_proposals (country);

alter table public.radar_proposals enable row level security;
create policy "own_select" on public.radar_proposals for select to authenticated using ((select auth.uid()) = owner_id);
create policy "own_insert" on public.radar_proposals for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "own_delete" on public.radar_proposals for delete to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, delete on public.radar_proposals to authenticated;
grant select on public.radar_proposals to service_role;

-- At most 3 proposals per person in 24 hours. It runs as the caller, so it counts only that person's rows.
create function public.limit_radar_proposals()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (
    select count(*) from public.radar_proposals
    where owner_id = new.owner_id and created_at > now() - interval '24 hours'
  ) >= 3 then
    raise exception 'proposal_limit' using hint = 'At most 3 radar proposals in 24 hours.';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_radar_proposals() from public, anon, authenticated;
create trigger radar_proposals_daily_limit before insert on public.radar_proposals
  for each row execute function public.limit_radar_proposals();

-- How many people asked for each country, most asked first.
create function public.radar_votes()
returns table (country text, people integer)
language sql
stable
set search_path = ''
as $$
  select country, count(*)::integer as people from public.radar_proposals
  group by country order by people desc, country limit 50;
$$;
revoke execute on function public.radar_votes() from public, anon, authenticated;
grant execute on function public.radar_votes() to service_role;
