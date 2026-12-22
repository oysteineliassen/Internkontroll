-- =============================================================================
-- 54: Riktig foreslått tiltak på «Er temperaturvisningen på elektrokjelen riktig?» (EL-24),
--     i sjekkpunktbanken og i malene. Endres bare der den gamle teksten står urørt.
-- Avvik som alt er registrert, endres ikke. Kan kjøres flere ganger.
-- =============================================================================
create or replace function public.fix_el24_tiltak_54(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c_old constant text := 'Utbedre overtemperaturvern/sikkerhetsfunksjon';
  c_new constant text := 'Kontroller føler og termometer, og bytt ved feil';
begin
  update public.checklist_items i
     set default_deviation_action = c_new, updated_at = now(), client_updated_at = clock_timestamp()
    from public.checkpoint_bank b
   where b.id = i.bank_item_id and b.code = 'EL-24' and i.org_id = p_org and i.default_deviation_action = c_old and i.deleted_at is null;
  update public.checkpoint_bank
     set default_deviation_action = c_new, updated_at = now(), client_updated_at = clock_timestamp()
   where org_id = p_org and code = 'EL-24' and default_deviation_action = c_old and deleted_at is null;
end;
$$;
revoke execute on function public.fix_el24_tiltak_54(uuid) from public, anon, authenticated;

select public.fix_el24_tiltak_54(id) from public.organizations;

create or replace function public.ik_fix_el24_54_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.fix_el24_tiltak_54(new.id);
  return null;
end;
$$;
revoke execute on function public.ik_fix_el24_54_new_org() from public, anon, authenticated;
drop trigger if exists ik_53_fix_el24 on public.organizations;
create trigger ik_53_fix_el24 after insert on public.organizations
  for each row execute function public.ik_fix_el24_54_new_org();

-- Viser resultatet: skal gi «Kontroller føler og termometer, og bytt ved feil» på begge linjer
select 'Sjekkpunktbank' as sted, text as sjekkpunkt, default_deviation_action as tiltak
  from public.checkpoint_bank where code = 'EL-24' and deleted_at is null
union all
select t.name, i.text, i.default_deviation_action
  from public.checklist_items i
  join public.checklist_templates t on t.id = i.template_id and t.deleted_at is null
  join public.checkpoint_bank b on b.id = i.bank_item_id and b.code = 'EL-24'
 where i.deleted_at is null;
