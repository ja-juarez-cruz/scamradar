-- history links
-- A saved message or screenshot now keeps the link that was checked in it, so the person can
-- tell entries apart. It is still never the message's text: only a web address fits.
alter table public.checks drop constraint only_links_are_kept;
alter table public.checks add constraint only_links_are_kept
  check (subject is null or subject ~ '^https?://[^\s]+$');

-- Finding whether this result is already saved for a link.
create index checks_owner_subject_idx on public.checks (owner_id, subject, created_at desc);
