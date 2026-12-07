-- =============================================================================
-- Send rapporter på e-post (utkast i Outlook med PDF-ene vedlagt) og saksnummer.
--  * inspections.case_number: vårt saksnr./ordrenr. (brukes i emnet og i søk).
--  * buildings.report_email: egen e-post for servicerapporter (tom = kontaktpersonen på bygget).
--  * buildings.report_cc: ekstra kopimottakere (f.eks. eier), kommaseparert.
--  * organizations.service_manager_ids: ansvarlig(e) for serviceavtaler – alltid kopi.
--  * organizations.report_mail_intro / report_mail_outro: standardtekst før og etter listen over rapporter.
--  * organizations.luminaire_dismissed: armaturforslag som admin har avvist (punkt 13).
-- =============================================================================

alter table public.inspections   add column if not exists case_number text;
alter table public.buildings     add column if not exists report_email text;
alter table public.buildings     add column if not exists report_cc text;
alter table public.organizations add column if not exists service_manager_ids uuid[] not null default '{}';
alter table public.organizations add column if not exists report_mail_intro text;
alter table public.organizations add column if not exists report_mail_outro text;
alter table public.organizations add column if not exists luminaire_dismissed text[] not null default '{}';

create index if not exists inspections_case_number_idx on public.inspections (org_id, case_number) where case_number is not null;
