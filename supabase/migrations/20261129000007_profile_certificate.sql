-- Sertifikat/godkjenning for kontrollør (vises i kontrollrapporten),
-- f.eks. «NEMKO-sertifikat nr 804.15-6564».
alter table public.profiles add column if not exists certificate_no text;
