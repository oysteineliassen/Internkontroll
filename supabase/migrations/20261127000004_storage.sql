-- =============================================================================
-- Storage: privat bucket "attachments"
-- Sti: {org_id}/{tabell}/{eier_id}/{attachment_id}.{ext}
-- Første mappenivå må være brukerens org_id.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 26214400,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy attachments_storage_select_staff on storage.objects
  for select to authenticated
  using (bucket_id = 'attachments'
         and (storage.foldername(name))[1] = public.auth_org_id()::text
         and public.is_staff());

create policy attachments_storage_insert_staff on storage.objects
  for insert to authenticated
  with check (bucket_id = 'attachments'
              and (storage.foldername(name))[1] = public.auth_org_id()::text
              and public.is_staff());

-- Nødvendig for upsert (idempotent ny opplasting etter avbrudd)
create policy attachments_storage_update_staff on storage.objects
  for update to authenticated
  using (bucket_id = 'attachments'
         and (storage.foldername(name))[1] = public.auth_org_id()::text
         and public.is_staff())
  with check (bucket_id = 'attachments'
              and (storage.foldername(name))[1] = public.auth_org_id()::text
              and public.is_staff());

create policy attachments_storage_delete_admin on storage.objects
  for delete to authenticated
  using (bucket_id = 'attachments'
         and (storage.foldername(name))[1] = public.auth_org_id()::text
         and public.is_admin());
