-- =============================================================================
-- 38: Dokumenter-fanen.
--  - Dokumenter knyttes til et bygg eller til en kunde (gjelder da alle kundens bygg).
--  - Kategori (Plantegning, Orienteringsplan, Brannkonsept …) og opprinnelig filnavn.
--  - Admin og tekniker laster opp, bare admin sletter. Forvalter ser og laster opp innenfor tilgangen.
--  - Plantegninger (kind = plantegning) vises under kategorien Plantegning – samme filer.
-- =============================================================================

alter table public.attachments add column if not exists customer_id uuid references public.customers(id);
alter table public.attachments add column if not exists category text;
alter table public.attachments add column if not exists file_name text;

alter table public.attachments drop constraint if exists attachments_one_owner;
alter table public.attachments add constraint attachments_one_owner check (
  num_nonnulls(inspection_id, inspection_result_id, deviation_id, deviation_action_id,
               installation_id, asset_item_id, building_id, inspection_form_id, customer_id) = 1
);
create index if not exists attachments_customer_idx on public.attachments (customer_id) where customer_id is not null;

-- Tilgang: som før, og i tillegg dokumenter på en kunde man har tilgang til (hele kunden eller ett av byggene)
create or replace function public.ik_attachment_in_scope(
  p_building uuid, p_installation uuid, p_inspection uuid, p_result uuid,
  p_deviation uuid, p_action uuid, p_form uuid, p_customer uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ik_attachment_in_scope(p_building, p_installation, p_inspection, p_result, p_deviation, p_action, p_form)
      or coalesce(p_customer in (select public.ik_scope_customer_ids())
                  or exists (select 1 from public.buildings b where b.customer_id = p_customer
                               and b.id in (select public.ik_scope_building_ids())), false)
$$;

drop policy if exists attachments_scope on public.attachments;
create policy attachments_scope on public.attachments as restrictive for all to authenticated
  using (public.ik_unscoped() or public.ik_attachment_in_scope(building_id, installation_id, inspection_id,
           inspection_result_id, deviation_id, deviation_action_id, inspection_form_id, customer_id))
  with check (public.ik_unscoped() or public.ik_attachment_in_scope(building_id, installation_id, inspection_id,
           inspection_result_id, deviation_id, deviation_action_id, inspection_form_id, customer_id));

drop policy if exists attachments_select_scoped on public.attachments;
create policy attachments_select_scoped on public.attachments for select to authenticated
  using (org_id = public.auth_org_id() and public.auth_role() in ('utbedrer', 'forvalter')
         and public.ik_attachment_in_scope(building_id, installation_id, inspection_id,
               inspection_result_id, deviation_id, deviation_action_id, inspection_form_id, customer_id));

-- Forvalter: kommentarbilder (som før) og dokumenter på bygg/kunde
drop policy if exists attachments_insert_forvalter on public.attachments;
create policy attachments_insert_forvalter on public.attachments for insert to authenticated
  with check (org_id = public.auth_org_id() and public.is_forvalter()
              and (deviation_action_id is not null
                   or (kind = 'dokument' and (building_id is not null or customer_id is not null))));

create or replace function public.ik_storage_path_in_scope(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ik_unscoped() or (storage.foldername(p_name))[2] = 'logos' or exists (
    select 1 from public.attachments a
     where a.storage_path = p_name and a.deleted_at is null
       and public.ik_attachment_in_scope(a.building_id, a.installation_id, a.inspection_id,
             a.inspection_result_id, a.deviation_id, a.deviation_action_id, a.inspection_form_id, a.customer_id))
$$;

drop policy if exists attachments_storage_select_scoped on storage.objects;
create policy attachments_storage_select_scoped on storage.objects
  for select to authenticated
  using (bucket_id = 'attachments'
         and (storage.foldername(name))[1] = public.auth_org_id()::text
         and public.auth_role() in ('utbedrer', 'forvalter')
         and ((storage.foldername(name))[2] = 'logos' or exists (select 1 from public.attachments a
                      where a.storage_path = name and a.deleted_at is null
                        and public.ik_attachment_in_scope(a.building_id, a.installation_id, a.inspection_id,
                              a.inspection_result_id, a.deviation_id, a.deviation_action_id, a.inspection_form_id, a.customer_id))));

-- Bare admin kan slette dokumenter og plantegninger på bygg/kunde
create or replace function public.ik_documents_admin_delete()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if new.deleted_at is not null and old.deleted_at is null
     and old.kind in ('dokument', 'plantegning') and (old.building_id is not null or old.customer_id is not null)
     and auth.uid() is not null and coalesce(public.auth_role(), '') <> 'admin' then
    raise exception 'Bare admin kan slette dokumenter' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists ik_documents_admin_delete on public.attachments;
create trigger ik_documents_admin_delete before update on public.attachments
  for each row execute function public.ik_documents_admin_delete();

-- Filtyper for dokumenter: i tillegg til bilder og PDF også Office, tekst/logg, XML/JSON, ZIP og konfigurasjonsfiler
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf',
         'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
         'text/plain', 'text/csv', 'application/xml', 'text/xml', 'application/json', 'application/zip',
         'application/x-bzip2', 'application/octet-stream'],
       file_size_limit = 52428800
 where id = 'attachments';
