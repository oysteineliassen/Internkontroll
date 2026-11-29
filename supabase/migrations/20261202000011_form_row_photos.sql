-- =============================================================================
-- Trinn C: bilder per rad i tabellvedlegg (f.eks. IR-bilde + foto per termografipunkt)
-- attachments.inspection_form_id + form_row_id. kind = 'ir' for IR-bilder.
-- =============================================================================
alter table public.attachments
  add column if not exists inspection_form_id uuid references public.inspection_forms(id),
  add column if not exists form_row_id text;

alter table public.attachments drop constraint if exists attachments_one_owner;
alter table public.attachments add constraint attachments_one_owner check (
  num_nonnulls(inspection_id, inspection_result_id, deviation_id, deviation_action_id,
               installation_id, asset_item_id, building_id, inspection_form_id) = 1
);
create index if not exists attachments_form_idx on public.attachments (inspection_form_id) where inspection_form_id is not null;
