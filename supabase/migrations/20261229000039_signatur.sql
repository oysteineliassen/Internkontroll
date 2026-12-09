-- =============================================================================
-- 39: E-postsignatur for «Send rapport på e-post».
--  * profiles.job_title: stilling (vises i signaturen sammen med navn, e-post og telefon).
--  * organizations.mail_signature: signaturmal med plassholdere {navn} {stilling} {epost} {telefon} {firma}.
--  * organizations.mail_footer: liten grå tekst under logoen.
--  * organizations.mail_logo: ta med firmalogoen i signaturen.
--  * organizations.mail_banner_path: valgfritt bilde nederst (storage, mappe {org}/organizations/{org}/).
-- =============================================================================

alter table public.profiles add column if not exists job_title text;
alter table public.organizations add column if not exists mail_signature text;
alter table public.organizations add column if not exists mail_footer text;
alter table public.organizations add column if not exists mail_logo boolean not null default true;
alter table public.organizations add column if not exists mail_banner_path text;
