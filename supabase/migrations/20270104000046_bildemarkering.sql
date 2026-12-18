-- =============================================================================
-- 46: Markering på bilder (pil, ring, tekst, nummer …) i appen og på nettsiden.
--
--   attachments.original_path: sti til det umarkerte originalbildet i lagringen.
--     storage_path peker på den markerte versjonen; originalen blir liggende urørt.
--     null = bildet er ikke markert.
--   attachments.annotations: figurene som data ({v, w, h, shapes: [...]}), så
--     markeringen kan endres senere ut fra originalen.
--
-- Trygg å kjøre flere ganger.
-- =============================================================================
alter table public.attachments add column if not exists original_path text;
alter table public.attachments add column if not exists annotations jsonb;

comment on column public.attachments.original_path is 'Originalbildet (umarkert). storage_path er den markerte versjonen. null = ikke markert.';
comment on column public.attachments.annotations is 'Markeringer som data (lib/markup.ts), for å kunne endre markeringen senere.';
