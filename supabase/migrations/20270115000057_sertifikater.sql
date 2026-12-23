-- =============================================================================
-- 57: Flere sertifikater per bruker, med hvilke fag de gjelder.
-- profiles.certificates: [{id, name, number, valid_from, valid_to, disciplines}]. Tom disciplines = alle fag.
-- Det som står i «Sertifikat / godkjenning» i dag, blir første sertifikat for alle fag. Bare admin kan endre.
-- Kan kjøres flere ganger.
-- =============================================================================
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'certificates') then
    alter table public.profiles add column certificates jsonb not null default '[]'::jsonb check (jsonb_typeof(certificates) = 'array');
    -- «NEMKO-sertifikat nr 123» deles i navn og nummer. Ellers blir hele teksten navnet.
    update public.profiles p set certificates = jsonb_build_array(jsonb_build_object(
        'id', gen_random_uuid(), 'name', coalesce(m[1], trim(p.certificate_no)), 'number', m[2],
        'valid_from', null, 'valid_to', null, 'disciplines', '[]'::jsonb))
      from (select id, regexp_match(trim(certificate_no), '^(.+?)[ -]*\mnr\M[.: ]*(\S.*)$', 'i') as m from public.profiles) x
     where x.id = p.id and nullif(trim(p.certificate_no), '') is not null;
  end if;
end $$;

create or replace function public.ik_guard_certificates()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() and new.certificates is distinct from old.certificates then
    raise exception 'Bare admin kan endre sertifikater' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists ik_07_guard_certificates on public.profiles;
create trigger ik_07_guard_certificates before update on public.profiles
  for each row execute function public.ik_guard_certificates();

select 'Klar' as status, count(*) filter (where jsonb_array_length(certificates) > 0) as brukere_med_sertifikat from public.profiles;
