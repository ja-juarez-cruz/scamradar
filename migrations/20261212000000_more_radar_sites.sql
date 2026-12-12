-- more sites per radar proposal
-- People paste whole lists of brands now, so a proposal takes up to 30 brands and 10 places
-- to report, instead of 10 and 5.
alter table public.radar_proposals drop constraint radar_proposals_brands_check;
alter table public.radar_proposals add constraint radar_proposals_brands_check
  check (public.valid_sites(brands, 1, 30) and octet_length(brands::text) <= 24000);
alter table public.radar_proposals drop constraint radar_proposals_report_to_check;
alter table public.radar_proposals add constraint radar_proposals_report_to_check
  check (public.valid_sites(report_to, 0, 10) and octet_length(report_to::text) <= 8000);
