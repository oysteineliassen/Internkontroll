-- =============================================================================
-- Kontaktperson per bygg (f.eks. forvalteren for bygget hos et større forvaltningsselskap).
-- Vises før kundens kontaktperson på bygget, i appen og i rapporten; tomt = kundens kontakt brukes.
-- =============================================================================
alter table public.buildings add column if not exists contact_name  text;
alter table public.buildings add column if not exists contact_phone text;
alter table public.buildings add column if not exists contact_email text;
