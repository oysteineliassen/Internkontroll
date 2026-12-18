-- =============================================================================
-- 47: Ekstra tekst i e-posten med rapporter, per kunde.
--   F.eks. en barnehagekjede der hver barnehage har egen daglig leder, men en
--   vaktmester følger opp kontrollene. Teksten kommer med i e-postutkastet til
--   alle bygg hos kunden, mellom rapportlisten og avslutningen.
-- Trygg å kjøre flere ganger.
-- =============================================================================
alter table public.customers add column if not exists mail_note text;

comment on column public.customers.mail_note is 'Ekstra tekst i e-post med rapporter til denne kunden (null = ingen).';
