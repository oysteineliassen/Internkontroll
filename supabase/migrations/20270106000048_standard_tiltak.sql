-- =============================================================================
-- 48: Standard foreslått tiltak på alle sjekkpunkter (kort og presist).
-- Fyller bare tomme felt i sjekkpunktbanken og kontrollmalene; tiltak som er skrevet selv, endres ikke.
-- Avvik som alt er registrert, endres ikke. Kan kjøres flere ganger.
-- Endres senere under Administrasjon (sjekkpunktbank og maler).
-- =============================================================================
create or replace function public.seed_default_actions(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  with v(code, action) as (values
    ('AD-10', 'Juster eller bytt lås/dørlukker'),
    ('AD-11', 'Merk døren og oppdater dør-ID i systemet'),
    ('AD-12', 'Oppdater programvaren'),
    ('SD-06', 'Feilsøk alarmoverføringen'),
    ('AU-03', 'Feilsøk utgang og kabling'),
    ('AU-04', 'Feilsøk aktuator (ventil, spjeld eller relé)'),
    ('AU-05', 'Rett tidsprogram/rommodus'),
    ('KN-04', 'Feilsøk eller bytt komponentene'),
    ('HV-03', 'Feilsøk kjøling og regulering'),
    ('HV-04', 'Feilsøk ventilasjon og regulering'),
    ('EN-03', 'Gjenopprett dataoverføringen'),
    ('BA-04', 'Feilsøk overføring av feilsignal'),
    ('BA-05', 'Feilsøk alarmoverføringen straks'),
    ('BA-09', 'Sikre tilkomst og utbedre linjedetektoren'),
    ('BA-10', 'Feilsøk brannsignal fra sprinkler'),
    ('BA-11', 'Feilsøk feilsignal fra sprinkler'),
    ('BA-13', 'Skaff eller oppdater dokumentasjonen'),
    ('BA-14', 'Tilpass deteksjon og varsling til endringene'),
    ('BA-15', 'Finn årsaken og utbedre'),
    ('BA-16', 'Rett adresse, stedstekst eller sone i sentralen'),
    ('BS-13', 'Feilsøk styringen til utstyret'),
    ('BS-14', 'Utbedre tilbakemeldingen fra utstyret'),
    ('BS-15', 'Utbedre dørholdermagnet eller styring'),
    ('BA-ASP-01', 'Finn årsaken og utbedre feilen'),
    ('BA-ASP-02', 'Rengjør rørsystemet og prøv på nytt'),
    ('BA-ASP-03', 'Bytt filter'),
    ('BA-ASP-04', 'Rengjør eller utbedre rørsystemet'),
    ('BA-ASP-05', 'Utbedre strømforsyning eller bytt batteri'),
    ('TV-05', 'Bestill kontroll etter NS 3961'),
    ('DA-06', 'Juster samvirket med adgangskontrollen'),
    ('LA-07', 'Bytt jordfeilvern'),
    ('LA-08', 'Feilsøk ladepunktet'),
    ('LA-09', 'Bestill fagkontroll av ladeanlegget'),
    ('EL-03', 'Avklar og dokumenter referansenivå'),
    ('EL-30', 'Lukk og lås fordelingen'),
    ('EL-31', 'Bytt overspenningsvern'),
    ('EL-32', 'Feilsøk eller bytt jordfeilvarsler'),
    ('EL-34', 'Utbedre mangelen ved inntaket'),
    ('EL-36', 'Branntett gjennomføringen'),
    ('EL-33', 'Fest utstyret forsvarlig'),
    ('EL-35', 'Monter fast stikkontakt'),
    ('EL-37', 'Bytt til vern med tilstrekkelig bryteevne'),
    ('EL-38', 'Feilsøk eller bytt jordfeilvern'),
    ('EL-17', 'Utfør målingene eller noter årsak'),
    ('EL-18', 'Registrer rom-ID og tilgang'),
    ('EL-39', 'Bytt overtemperaturvern'),
    ('EL-40', 'Feilsøk varmekabel og styring i sonen'),
    ('EL-41', 'Utbedre statusindikeringen'),
    ('EL-42', 'Rett tilbakestilling etter prosedyren'),
    ('FE-01', 'Avklar oppdraget med kunden'),
    ('FE-11', 'Skaff grunnlaget og prøv på nytt'),
    ('FE-05', 'Avtal gjennomføring og varsling'),
    ('FE-06', 'Avklar feil og utkoblinger med eier'),
    ('FE-07', 'Dokumenter kontrollert omfang'),
    ('FE-13', 'Skaff tilgang og kontroller på nytt'),
    ('FE-12', 'Utbedre feil og sett anlegget i normal drift'),
    ('FE-09', 'Gå gjennom funnene med eier'),
    ('FE-10', 'Vurder og utbedre funnet'),
    ('IA-07', 'Bytt eller utbedre sirenen'),
    ('IA-08', 'Fjern hindringen eller flytt detektoren'),
    ('IA-09', 'Juster eller bytt lader'),
    ('IA-10', 'Kontroller og bytt batteri'),
    ('NE-01', 'Avklar bruk og driftsansvar'),
    ('NE-05', 'Gjenopprett fjerntilgangen'),
    ('NL-22', 'Utbedre og merk nødlyskursen'),
    ('NL-04', 'Utbedre registrerte feil'),
    ('NL-26', 'Feilsøk og utbedre armaturen'),
    ('NL-27', 'Bytt batteri'),
    ('NL-16', 'Supplere antipanikkbelysning'),
    ('NL-17', 'Supplere nødbelysning i området'),
    ('NL-18', 'Supplere utvendig nødbelysning'),
    ('NL-19', 'Supplere belysning ved utstyret'),
    ('NL-20', 'Bytt til større skilt eller supplere'),
    ('NL-24', 'Fest armaturen/skiltet'),
    ('NL-25', 'Tilpass nødlyset til endringene'),
    ('NL-21', 'Bytt lyskilde eller skilt'),
    ('NL-23', 'Bytt batteri'),
    ('UP-01', 'Avklar alarmene og bytt batterier ved behov'),
    ('UP-06', 'Koble utstyret til UPS-kurs'),
    ('UP-07', 'Feilsøk UPS'),
    ('PV-01', 'Etabler sikker tilkomst'),
    ('PV-08', 'Bytt eller utbedre AC/DC-bryter'),
    ('PV-06', 'Feilsøk streng og moduler'),
    ('PV-07', 'Registrer kontrollerte moduler/strenger'),
    ('TG-01', 'Registrer objekt, last og driftsforhold'),
    ('TG-02', 'Lagre termogram og foto med objekt-ID'),
    ('TG-04', 'Skaff tilgang og termografer på nytt'),
    ('TG-06', 'Termografer på nytt ved høyere last'),
    ('TG-05', 'Utbedre koblingen og bytt skadede deler'))
  update public.checkpoint_bank b
     set default_deviation_action = v.action, updated_at = now(), client_updated_at = clock_timestamp()
    from v
   where b.org_id = p_org and b.code = v.code and b.deleted_at is null
     and nullif(btrim(b.default_deviation_action), '') is null;

  -- Var bare «Utbedre»
  update public.checkpoint_bank
     set default_deviation_action = 'Utbedre merking, skap eller forsyning', updated_at = now(), client_updated_at = clock_timestamp()
   where org_id = p_org and code = 'EL-22' and default_deviation_action = 'Utbedre' and deleted_at is null;

  -- Malpunkter som ikke står i banken med samme tekst
  with v(item_text, action) as (values
    ('Er alle avvik som er funnet under kontrollen registrert, med grad, plassering og tiltak?', 'Registrer manglende avvik'),
    ('Er anleggstype og tilgang registrert (adresserbart med PC, adresserbart uten PC, konvensjonelt, trådløst)?', 'Registrer anleggstype og tilgang'),
    ('Er emissivitet og kamerainnstillinger dokumentert?', 'Dokumenter emissivitet og innstillinger'),
    ('Er funnene gjennomgått med eier eller ansvarlig person, også tidligere avvik som ikke er utbedret?', 'Gå gjennom funnene med eier'),
    ('Er omgivelsestemperaturen registrert?', 'Registrer omgivelsestemperatur'),
    ('Har nødlysarmaturene selvtestfunksjon, og er alle signaler OK?', 'Feilsøk og utbedre armaturen'),
    ('Er signaldioden for batterifeil OK?', 'Bytt batteri'))
  update public.checklist_items i
     set default_deviation_action = v.action, updated_at = now(), client_updated_at = clock_timestamp()
    from v
   where i.org_id = p_org and i.text = v.item_text and i.deleted_at is null
     and nullif(btrim(i.default_deviation_action), '') is null;

  -- Øvrige malpunkter: samme tiltak som punktet har i banken (koblet, ellers lik tekst)
  update public.checklist_items i
     set default_deviation_action = s.action, updated_at = now(), client_updated_at = clock_timestamp()
    from (select i2.id, (select b.default_deviation_action from public.checkpoint_bank b
                          where b.org_id = i2.org_id and b.deleted_at is null
                            and (b.id = i2.bank_item_id or b.text = i2.text)
                            and nullif(btrim(b.default_deviation_action), '') is not null
                          order by (b.id = i2.bank_item_id) desc nulls last limit 1) as action
            from public.checklist_items i2
           where i2.org_id = p_org and i2.deleted_at is null and nullif(btrim(i2.default_deviation_action), '') is null) s
   where i.id = s.id and s.action is not null;
end;
$$;
revoke execute on function public.seed_default_actions(uuid) from public, anon, authenticated;

select public.seed_default_actions(id) from public.organizations;

create or replace function public.ik_seed_default_actions_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_default_actions(new.id);
  return null;
end;
$$;
drop trigger if exists ik_49_seed_default_actions on public.organizations;
create trigger ik_49_seed_default_actions after insert on public.organizations
  for each row execute function public.ik_seed_default_actions_new_org();

-- Viser punkter som fortsatt mangler tiltak (f.eks. punkter dere har laget selv). Ingen rader = alle har.
select 'mal' as hvor, t.name as liste, i.text as sjekkpunkt
  from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
 where i.deleted_at is null and t.deleted_at is null and nullif(btrim(i.default_deviation_action), '') is null
union all
select 'bank', b.fag, b.text from public.checkpoint_bank b
 where b.deleted_at is null and b.status <> 'utgatt' and nullif(btrim(b.default_deviation_action), '') is null
order by 1, 2, 3;
