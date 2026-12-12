-- store claims
-- An online store's owner asks for the "Verified" mark from inside the app. The database gives
-- each claim its own code, which the owner publishes in the domain's DNS or in a file on the
-- site; server code checks it and marks the claim proved, and the maintainer approves it. Only
-- the owner reads or deletes a claim, and they only choose its country, domain, name and contact:
-- never its code or its status.
create table public.store_claims (
  id bigint generated always as identity primary key,
  owner_id text not null default auth.uid(),
  country text not null check (country ~ '^[A-Z]{2}$'),
  domain text not null check (
    char_length(domain) <= 253
    and domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
  ),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  contact text not null check (char_length(btrim(contact)) between 3 and 120),
  code text not null unique default ('scamradar-verify=' || replace(gen_random_uuid()::text, '-', '')),
  status text not null default 'waiting' check (status in ('waiting', 'proved', 'verified', 'rejected')),
  proof text check (proof in ('dns', 'file')),
  note text check (char_length(note) <= 300),
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint one_claim_per_domain unique (owner_id, domain)
);
create index store_claims_status_idx on public.store_claims (status, created_at);

alter table public.store_claims enable row level security;
create policy "own_select" on public.store_claims for select to authenticated using ((select auth.uid()) = owner_id);
create policy "own_insert" on public.store_claims for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "own_delete" on public.store_claims for delete to authenticated using ((select auth.uid()) = owner_id);
grant select, delete on public.store_claims to authenticated;
grant insert (country, domain, name, contact) on public.store_claims to authenticated;
grant select, update (status, proof, checked_at) on public.store_claims to service_role;

-- At most 3 claims per person in 24 hours. It runs as the caller, so it counts only that person's rows.
create function public.limit_store_claims()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (
    select count(*) from public.store_claims
    where owner_id = new.owner_id and created_at > now() - interval '24 hours'
  ) >= 3 then
    raise exception 'claim_limit' using hint = 'At most 3 store claims in 24 hours.';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_store_claims() from public, anon, authenticated;
create trigger store_claims_daily_limit before insert on public.store_claims
  for each row execute function public.limit_store_claims();

-- Server code calls this after it found the claim's code on the site: the claim waits for the
-- maintainer. A claim already approved or rejected stays as it is. True when it was marked.
create function public.mark_store_proved(claim bigint, owner text, method text)
returns boolean
language sql
set search_path = ''
as $$
  with marked as (
    update public.store_claims set status = 'proved', proof = method, checked_at = now()
    where id = claim and owner_id = owner and status in ('waiting', 'proved')
    returning 1
  )
  select exists (select 1 from marked);
$$;
revoke execute on function public.mark_store_proved(bigint, text, text) from public, anon, authenticated;
grant execute on function public.mark_store_proved(bigint, text, text) to service_role;
