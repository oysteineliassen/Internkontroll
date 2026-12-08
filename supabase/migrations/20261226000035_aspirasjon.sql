-- =============================================================================
-- Aspirasjonsdetektorer (faget brannalarm):
--   * Fem sjekkpunkter i sjekkpunktbanken, området «Aspirasjon» (BA-ASP-01 … 05).
--     De to eldre aspirasjonspunktene (BA-03, BA-07) settes til utgått hvis de fortsatt er kandidater.
--   * Ny vedleggsmal «Aspirasjonsdetektorer»: én rad per detektor med strømforsyning og batteri.
--     Legges til ved behov (ikke automatisk). Radene følger med til neste kontroll som andre vedlegg.
-- =============================================================================

create or replace function public.seed_aspirasjon(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.checkpoint_bank (org_id, code, fag, area, sort_order, text, guidance, criterion, regulation_ref,
    default_deviation_title, default_severity, measurement_type, measurement_unit, keywords, origin, source, status)
  select p_org, v.code, 'brannalarm', 'Aspirasjon', v.sort_order, v.text, v.guidance, v.criterion, v.regulation_ref,
    v.dev_title, v.sev::smallint, v.mt, v.unit, v.keywords, 'B', 'Avitell, med støtte i NS 3960:2019 6.5.3 og 9.3.3', 'kandidat'
  from (values
    ('BA-ASP-01', 1100, 'Aspirasjonsdetektorens status og hendelseslogg er gjennomgått, uten aktive feil',
      'Les av på detektorens skjerm eller med PC. Se etter gjentatte feil og uønskede alarmer.', null, 'NS 3960:2019 9.3.3',
      'Aktive feil eller gjentatte hendelser på aspirasjonsdetektor', 2, 'none', null, 'aspirasjon status hendelseslogg feil'),
    ('BA-ASP-02', 1110, 'Røyktest er utført i sugehullet med lengst transporttid, og detektoren gir alarm innen beregnet transporttid',
      'Noter tid fra røyk i sugehullet til alarm.', 'Beregnet transporttid i anleggsdokumentasjonen.', 'NS 3960:2019 6.5.3.2',
      'Aspirasjonsdetektor gir ikke alarm innen beregnet transporttid', 3, 'number', 's', 'aspirasjon røyktest transporttid sugehull'),
    ('BA-ASP-03', 1120, 'Filteret er kontrollert', null, null, 'NS 3960:2019 6.5.3.3',
      'Filter i aspirasjonsdetektor bør byttes', 2, 'none', null, 'aspirasjon filter utskiller'),
    ('BA-ASP-04', 1130, 'Luftstrømmen er innenfor innstilte grenser, og rørsystem og sugehull er uten synlige skader eller tetting',
      null, null, 'NS 3960:2019 6.5.3', 'Feil luftstrøm eller skade/tetting på rørsystem', 2, 'none', null, 'aspirasjon luftstrøm flow rør sugehull'),
    ('BA-ASP-05', 1140, 'Strømforsyning og batterier for aspirasjonsdetektoren er kontrollert',
      'Noter batteritype, kapasitet og dato i vedlegget «Aspirasjonsdetektorer».', null, null,
      'Feil på strømforsyning eller batteri til aspirasjonsdetektor', 2, 'none', null, 'aspirasjon strømforsyning batteri')
  ) as v(code, sort_order, text, guidance, criterion, regulation_ref, dev_title, sev, mt, unit, keywords)
  where not exists (select 1 from public.checkpoint_bank b where b.org_id = p_org and b.code = v.code and b.deleted_at is null);

  update public.checkpoint_bank set status = 'utgatt', updated_at = now()
   where org_id = p_org and code in ('BA-03', 'BA-07') and status = 'kandidat' and deleted_at is null;

  insert into public.form_templates (org_id, name, kind, disciplines, auto_add, definition, sort_order)
  select p_org, 'Aspirasjonsdetektorer', 'table', '{brannalarm}'::text[], false, jsonb_build_object(
      'columns', '[
        {"key": "adresse", "label": "ID/adresse", "type": "text"},
        {"key": "plassering", "label": "Plassering", "type": "text"},
        {"key": "type", "label": "Type", "type": "text"},
        {"key": "stromforsyning", "label": "Strømforsyning", "type": "select", "options": ["Egen strømforsyning", "Fra brannsentral"]},
        {"key": "batteritype", "label": "Batteritype", "type": "text"},
        {"key": "kapasitet", "label": "Kapasitet (Ah)", "type": "text"},
        {"key": "antall_batterier", "label": "Antall batterier", "type": "text"},
        {"key": "batteridato", "label": "Batteridato", "type": "text"},
        {"key": "kommentar", "label": "Kommentar", "type": "text"}
      ]'::jsonb,
      'compact_keys', '["adresse", "plassering", "type"]'::jsonb),
    48
  where not exists (select 1 from public.form_templates t where t.org_id = p_org and t.name = 'Aspirasjonsdetektorer' and t.deleted_at is null);
end;
$$;
revoke execute on function public.seed_aspirasjon(uuid) from public, anon, authenticated;

select public.seed_aspirasjon(id) from public.organizations;

create or replace function public.ik_seed_aspirasjon_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_aspirasjon(new.id);
  return null;
end;
$$;
drop trigger if exists ik_45_seed_aspirasjon on public.organizations;
create trigger ik_45_seed_aspirasjon after insert on public.organizations
  for each row execute function public.ik_seed_aspirasjon_new_org();
