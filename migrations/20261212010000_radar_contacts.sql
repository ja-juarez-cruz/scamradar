-- radar proposal contacts
-- Places to report often give a phone number or an email instead of, or besides, a site:
-- "Guardia Nacional 088". A proposal keeps up to 10 of them.

-- A list of {name, kind, value}: kind 'phone' (digits, spaces, dashes, parentheses, an
-- optional "ext. N") or 'email'.
create function public.valid_contacts(contacts jsonb, most integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(contacts) is distinct from 'array' then false
    when jsonb_array_length(contacts) > most then false
    else not exists (
      select 1 from jsonb_array_elements(contacts) as contact
      where case
        when jsonb_typeof(contact) is distinct from 'object' then true
        when jsonb_typeof(contact -> 'name') is distinct from 'string' then true
        when jsonb_typeof(contact -> 'value') is distinct from 'string' then true
        when char_length(btrim(contact ->> 'name')) not between 1 and 80 then true
        when contact ->> 'kind' = 'phone' then (contact ->> 'value') !~ '^\+?[0-9][0-9 ().-]{1,24}( ext\. [0-9]{1,6})?$'
        when contact ->> 'kind' = 'email' then char_length(contact ->> 'value') > 120 or (contact ->> 'value') !~ '^[^\s@]+@[^\s@]+\.[a-z]{2,}$'
        else true
      end
    )
  end;
$$;

alter table public.radar_proposals add column contacts jsonb not null default '[]'
  constraint radar_proposals_contacts_check check (public.valid_contacts(contacts, 10) and octet_length(contacts::text) <= 4000);
