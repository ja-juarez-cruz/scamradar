-- ai daily quota
-- One row per day with the number of AI analyses made. Only server code reaches it, as
-- service_role: anon and authenticated get no grant and no policy, so they can neither
-- read the count nor change it.
create table public.ai_usage (
  day date primary key,
  calls integer not null default 0
);

alter table public.ai_usage enable row level security;
grant select, insert, update on public.ai_usage to service_role;

-- Counts one analysis and answers whether it is allowed, in one statement, so two
-- servers at the same moment cannot both take the last one. Null means the limit was hit.
create function public.take_ai_call(daily_limit integer)
returns boolean
language sql
set search_path = ''
as $$
  insert into public.ai_usage as usage (day, calls)
  values ((now() at time zone 'utc')::date, 1)
  on conflict (day) do update set calls = usage.calls + 1
  where usage.calls < daily_limit
  returning true;
$$;

-- Functions are callable by everyone unless revoked.
revoke execute on function public.take_ai_call(integer) from public, anon, authenticated;
grant execute on function public.take_ai_call(integer) to service_role;
