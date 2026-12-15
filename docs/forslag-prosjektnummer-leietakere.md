# Forslag: prosjektnummer og leietakere (ikke bygget)

## 1. Prosjektnummer i stedet for saksnummer

**I dag** har hver kontroll sitt eget saksnummer (`inspections.case_number`). Det brukes på rapporten, i e-postemnet og i søk.

**Forslag**
- Prosjektnummeret settes på **bygget**, ikke på kontrollen. Det legges inn én gang og står til noen oppretter et nytt prosjekt.
- Ny tabell `building_projects`: bygg, prosjektnummer, startet, avsluttet og merknad. Det aktive prosjektet er det som ikke er avsluttet.
- På byggsiden: feltet «Prosjektnummer» og knappen «Nytt prosjekt». Knappen avslutter det gamle prosjektet og starter et nytt. Historikken vises under.
- Når en kontroll opprettes, kobles den til byggets aktive prosjekt (`inspections.project_id`). Rapport, e-postemne og søk bruker da prosjektnummeret.
- Eldre rapporter beholder nummeret de ble laget med, også etter at et nytt prosjekt er startet. Da stemmer en rapport som sendes på nytt med det kunden har fått før.
- Saksnummeret fjernes fra skjermbildene. Eksisterende saksnumre blir liggende i databasen som historikk.

## 2. Leietakere i kontrollen

**Behov**
- Merke hvilken leietaker et avvik gjelder.
- Lage en egen rapport for én leietaker.
- Bytte leietaker når noen flytter.
- Endre navn med tilbakevirkende kraft.

**Kjernen i forslaget:** Avviket kobles til en *leietaker-oppføring på bygget* (en id), ikke til et navn. Navnet hentes alltid fra oppføringen. Når navnet endres, viser derfor alle avvik, også de gamle, det nye navnet. Flytter en ny leietaker inn i samme lokale, gir man oppføringen nytt navn, og de gamle avvikene i området følger med til den nye leietakeren.

**Datamodell**
- Ny tabell `tenants`: bygg, navn, område/etasje, kontaktperson, e-post, telefon, aktiv (ja/nei) og sortering.
- Ny tabell `tenant_name_history`: tidligere navn med dato, slik at man kan se hvem det var før («Tidligere: …»).
- Nytt felt `deviations.tenant_id` (valgfritt). Tomt betyr fellesareal eller hele bygget.
- En leietaker som flytter ut uten at noen ny kommer inn, settes til **inaktiv**. Den skjules da i valglistene, men gamle avvik beholder navnet.

**Bruk**
- **Bygget (nettside):** listen «Leietakere» med legg til, gi nytt navn, sett inaktiv og navnehistorikk.
- **Nytt avvik (app og nettside):** valget «Leietaker» vises bare når bygget har leietakere. Appen husker siste valg under kontrollen, så det går fort å registrere flere avvik i samme lokale.
- **Avvikslisten:** filter på leietaker, og merk flere avvik og sett leietaker på alle samtidig.
- **Rapport for leietaker:** på kontrollen velger man «Rapport for leietaker → [navn]». Rapporten får samme oppsett med leietakerens navn på forsiden, og bare avvikene som gjelder leietakeren, eventuelt også fellesareal. Den kan sendes til leietakerens kontakt-e-post.
- **Appen uten nett:** leietakerne lastes ned sammen med bygget.

**Det som finnes i dag:** vedleggsmalen «Leietakere» (en tabell i kontrollen) erstattes av registeret på bygget. Eksisterende rader kan flyttes over.

## Spørsmål før vi bygger
1. Prosjektnummer: legges det inn for hånd (fra økonomisystemet), eller skal systemet lage det?
2. Skal eldre rapporter beholde det gamle prosjektnummeret når det startes et nytt prosjekt? (Anbefalt: ja.)
3. Rapport for leietaker: bare avvik, eller også sjekklisten og vedleggene?
4. Kan et avvik gjelde flere leietakere samtidig? (Anbefalt: én leietaker eller fellesareal.)
