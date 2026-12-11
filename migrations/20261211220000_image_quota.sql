-- image quota
-- Screenshots cost a Bedrock call each, so a signed-in person gets a few per UTC day.
-- Only server code reaches the table, as service_role: nobody can read or reset a count.
create table public.image_usage (
  owner_id text not null,
  day date not null,
  calls integer not null default 0,
  primary key (owner_id, day)
);

alter table public.image_usage enable row level security;
grant select, insert, update on public.image_usage to service_role;

-- Counts one screenshot for a person and answers how many they have used today, in one
-- statement, so two requests at once cannot both take the last one. Null means the limit was hit.
create function public.take_image_call(owner text, daily_limit integer)
returns integer
language sql
set search_path = ''
as $$
  insert into public.image_usage as usage (owner_id, day, calls)
  values (owner, (now() at time zone 'utc')::date, 1)
  on conflict (owner_id, day) do update set calls = usage.calls + 1
  where usage.calls < daily_limit
  returning calls;
$$;
revoke execute on function public.take_image_call(text, integer) from public, anon, authenticated;
grant execute on function public.take_image_call(text, integer) to service_role;

-- Lets server code learn who sent a request: the backend checks the person's token, then
-- this answers its user id. It reveals nothing but the caller's own id.
create function public.whoami()
returns text
language sql
stable
set search_path = ''
as $$ select auth.uid() $$;
revoke execute on function public.whoami() from public, anon;
grant execute on function public.whoami() to authenticated;
