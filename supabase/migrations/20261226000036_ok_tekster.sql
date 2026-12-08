-- 36: Sjekkpunkter beskriver tilstanden når alt er i orden (OK = i orden, ikke bare «målt/gjennomgått»).
-- Endrer bare punkter som fortsatt har opprinnelig tekst, og fyller avvikstekst bare der den er tom.
-- BA-06 (overlapper BA-02) og BA-08 (dekkes av BA-ASP-03) settes til utgått.
create or replace function public.fix_ok_texts(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  with v(code, old_text, new_text, dev) as (values
    ('BA-12', 'Ladespenningen til brannalarmsentralen er målt', 'Ladespenningen til brannalarmsentralen er innenfor produsentens verdier', null),
    ('IA-09', 'Ladespenningen er målt', 'Ladespenningen er innenfor produsentens verdier', null),
    ('NL-15', 'Nødlyssentral: ladespenningen er målt', 'Nødlyssentral: ladespenningen er innenfor produsentens verdier', null),
    ('NL-23', 'Batterispenningen i nøddrift er målt', 'Batterispenningen i nøddrift er innenfor produsentens verdier', null),
    ('EL-13', 'Isolasjonsresistans er målt (stikkprøve)', 'Isolasjonsresistansen er tilfredsstillende (stikkprøve)', null),
    ('EL-14', 'Kontinuitet i beskyttelsesleder er målt', 'Beskyttelseslederen har kontinuitet og lav resistans', null),
    ('NL-14', 'Belysningsstyrke er målt i rømningsvei', 'Belysningsstyrken i rømningsvei oppfyller kravet', null),
    ('NL-21', 'Skiltluminans er målt der det inngår', 'Skiltluminansen oppfyller kravet der den inngår', null),
    ('KN-02', 'KNX: busspenning er målt på alle linjer', 'KNX: busspenningen er innenfor krav på alle linjer', null),
    ('BS-09', 'Røykventilasjon: luftmengde eller trykk er målt mot kriteriet', 'Røykventilasjon: luftmengde eller trykk oppfyller kriteriet', null),
    ('UP-05', 'Kapasitetstest er utført mot avtalt kriterium', 'Kapasitetstesten oppfyller avtalt kriterium', null),
    ('TV-04', 'Taletydelighet (STI) er målt der det kreves', 'Taletydeligheten (STI) oppfyller kravet der det kreves', null),
    ('EL-38', 'Jordfeilvern er instrumenttestet (utløsetid og -strøm)', 'Jordfeilvern løser ut innen kravet (instrumenttest)', null),
    ('BA-02', 'Smussverdier er avlest for adresserbare detektorer (sløyfeskann)', 'Detektorenes smussverdier er innenfor leverandørens grense', 'Detektorer har høy smussverdi og må rengjøres eller byttes'),
    ('BA-09', 'Linjedetektor (varmekabel/stråle): tilkomst for prøving finnes, og detektoren er prøvd etter produsentens metode', 'Linjedetektor er tilgjengelig for prøving og gir alarm ved prøve', null),
    ('BA-14', 'Nye rom, bruksendringer og hindringer som påvirker deteksjon eller varsling er vurdert', 'Deteksjon og varsling er tilpasset nye rom, bruksendringer og hindringer', null),
    ('BA-15', 'Hendelsesloggen er gjennomgått', 'Hendelsesloggen viser ingen gjentatte hendelser uten oppfølging', null),
    ('NL-04', 'Selvtesthistorikk og tidligere feil er gjennomgått', 'Selvtesthistorikken viser ingen feil som ikke er utbedret', 'Selvtesthistorikken viser feil som ikke er utbedret'),
    ('NL-25', 'Nødlysdekningen er vurdert etter ombygging eller bruksendring (nye rom, flyttede vegger, endrede rømningsveier)', 'Nødlysdekningen er tilpasset ombygging eller bruksendring', null),
    ('TG-03', 'Komponenter og faser er sammenlignet under lik last, og temperaturforskjell er notert', 'Komponenter og faser har ingen unormal temperaturforskjell under lik last', null),
    ('KN-03', 'KNX: busstrafikken er vurdert, og bussen er ikke overbelastet', 'KNX: bussen er ikke overbelastet', null),
    ('SD-04', 'Gjentatte alarmer og hull i historikken er gjennomgått', 'Ingen gjentatte alarmer eller hull i historikken uten oppfølging', null),
    ('SD-05', 'Sikkerhetskopi er tatt, og behov for oppdatering er vurdert', 'Sikkerhetskopien er oppdatert', null),
    ('EN-02', 'Data overføres uten hull, og hopp eller stillestående verdier er undersøkt', 'Data overføres uten hull, hopp eller stillestående verdier', null),
    ('EL-39', 'Elektrokjele: overtemperaturvern er prøvd etter produsentens dokumenterte metode', 'Elektrokjele: overtemperaturvernet løser ut ved prøving', null),
    ('PV-06', 'Produksjon eller strengverdier er sammenlignet under dokumenterte forhold', 'Produksjon og strengverdier er som forventet ut fra forholdene', 'Produksjon eller strengverdier avviker fra forventet'),
    ('PV-08', 'Frakoblingsfunksjonen (AC/DC-brytere) er prøvd etter dokumentert metode', 'Frakoblingsfunksjonen (AC/DC-brytere) virker', null),
    ('LA-07', 'Jordfeilvernet for ladepunktet er funksjonsprøvd', 'Jordfeilvernet for ladepunktet løser ut ved prøving', null),
    ('LA-08', 'Ladesignal (CP/PWM) og faktisk ladestrøm er kontrollert', 'Ladesignal (CP/PWM) og ladestrøm er riktige', null),
    ('TV-03', 'Feilindikering, forsyning og høyttalerkretser er kontrollert', 'Feilindikering, forsyning og høyttalerkretser er uten feil', null),
    ('UP-01', 'Belastning, alarmer og batteristatus er avlest', 'UPS er uten aktive alarmer, og belastning og batteristatus er normal', 'UPS har aktive alarmer, for høy belastning eller redusert batterikapasitet'))
  update public.checkpoint_bank b
     set text = v.new_text,
         default_deviation_title = coalesce(b.default_deviation_title, v.dev),
         updated_at = now()
    from v
   where b.org_id = p_org and b.code = v.code and b.text = v.old_text;

  update public.checkpoint_bank set status = 'utgatt', updated_at = now()
   where org_id = p_org and code in ('BA-06', 'BA-08') and status in ('forslag', 'kandidat', 'verifiseres');
end;
$$;
revoke execute on function public.fix_ok_texts(uuid) from public, anon, authenticated;

select public.fix_ok_texts(id) from public.organizations;

create or replace function public.ik_fix_ok_texts_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.fix_ok_texts(new.id);
  return null;
end;
$$;
drop trigger if exists ik_46_fix_ok_texts on public.organizations;
create trigger ik_46_fix_ok_texts after insert on public.organizations
  for each row execute function public.ik_fix_ok_texts_new_org();
