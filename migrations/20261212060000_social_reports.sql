-- social reports
-- A report can also be about one page, profile or listing on a social network, where most
-- fake sellers live. The server writes them one way, whatever link was shared:
--   facebook.com/<name>, facebook.com/id/<number>, facebook.com/marketplace/item/<number>,
--   instagram.com/<name>, tiktok.com/@<name>
-- A whole network (facebook.com alone) can still never be reported. The rest stays as it was:
-- one report per person and target, 10 a day, no "+alias" emails, and only server code reads
-- how many people reported something (report_count, which compares the text as it is).

alter table public.reports drop constraint reports_domain_check;
alter table public.reports add constraint reports_target_check check (
  char_length(domain) <= 253
  and (
    domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
    or domain ~ '^facebook\.com/([a-z0-9.-]{3,80}|id/[0-9]{5,20}|marketplace/item/[0-9]{5,20})$'
    or domain ~ '^instagram\.com/[a-z0-9._]{1,30}$'
    or domain ~ '^tiktok\.com/@[a-z0-9._]{2,24}$'
  )
);

comment on column public.reports.domain is
  'What was reported: a domain, or one social network account such as instagram.com/name.';
