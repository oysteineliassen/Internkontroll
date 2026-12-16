# Prosjektnummer og leietakere (bygget 16.12.2026, migrasjon 44)

## 1. Prosjektnummer i stedet for saksnummer

**I dag** har hver kontroll sitt eget saksnummer (`inspections.case_number`). Det brukes på rapporten, i e-postemnet og i søk.

**Forslag**
- Prosjektnummeret settes på **bygget**, ikke på kontrollen. Det legges inn én gang og står til noen oppretter et nytt prosjekt.
- Bygget har feltet `project_number` (gjeldende) og `project_history` (tidligere numre med fra–til-dato).
- På byggsiden: feltet «Prosjektnummer» og knappen «Nytt prosjekt». Knappen avslutter det gamle prosjektet og starter et nytt. Historikken vises under.
- Når en kontroll opprettes, kopieres byggets nummer til kontrollen (`inspections.project_number`, satt av databasen). Rapporten og søket bruker prosjektnummeret. Nummeret kan rettes på kontrollen for den ene rapporten.
- Prosjektnummeret står **ikke** i e-postemnet. Det holder at det står i rapporten, siden søk i e-post også finner tekst i vedlagte PDF-er.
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
- Tidligere navn ligger på leietakeren (`previous_names`: navn, til-dato og hvem som endret), slik at man kan se hvem det var før («Tidligere: …»). Det synkes sammen med leietakeren, også uten nett.
- Nye felt på avvik: `tenant_id` (leietaker) og `common_area` (ja/nei). Ingen av dem satt = ikke angitt. Slik skilles «fellesareal» fra «ikke valgt».
- En leietaker som flytter ut uten at noen ny kommer inn, settes til **inaktiv**. Den skjules da i valglistene, men gamle avvik beholder navnet.

**Bruk**
- **Bygget (nettside):** listen «Leietakere» med legg til, gi nytt navn, sett inaktiv og navnehistorikk.
- **Nytt avvik (app og nettside):** feltet «Leietaker» vises alltid og er tomt som standard. Man velger «Fellesareal», en leietaker eller «+ Ny leietaker». Feltet kan stå tomt (ikke angitt). Har bygget leietakere og noen avvik står uten valg, minner appen om det før kontrollen fullføres. Har bygget ingen leietakere, er det en kort linje som ikke er i veien. Appen husker siste valg under kontrollen, så det går fort å registrere flere avvik i samme lokale.
- **Avvikslisten:** filter på leietaker, og merk flere avvik og sett leietaker på alle samtidig.
- **Rapport for leietaker:** på kontrollen velger man «Rapport for leietaker → [navn]». Rapporten får samme oppsett med leietakerens navn på forsiden, og bare avvikene som gjelder leietakeren, eventuelt også fellesareal. Den kan sendes til leietakerens kontakt-e-post.
- **Appen uten nett:** leietakerne lastes ned sammen med bygget.

**Hvor navnehistorikken vises**
- **Byggsiden, listen «Leietakere»:** under navnet står «Tidligere: Gammel AS (til 12.03.2026)». Trykker man på leietakeren, åpnes hele historikken: navn, fra–til-dato og hvem som endret.
- **Avviket (nettside og app):** når avviket ble registrert før navnebyttet, står det ved leietakeren: «Ny AS · registrert hos Gammel AS». Det gamle navnet finnes ut fra datoene i historikken.
- **Leietakerrapporten:** viser bare dagens navn. Valget «Vis tidligere navn ved avvikene» kan legges til ved behov.

**Det som finnes i dag:** vedleggsmalen «Leietakere» (en tabell i kontrollen) erstattes av registeret på bygget. Eksisterende rader kan flyttes over.

**Leietakere i appen**
- Under kontrollen finnes «Leietakere» i menyen, og «+ Ny leietaker» direkte i leietakervalget når man lager et avvik. Leietakere kan dermed legges inn på stedet, også på nye bygg.
- Gi nytt navn i appen når man oppdager at leietakeren er byttet. Appen spør: «Ny leietaker i samme lokale (gamle avvik følger med)» eller «Feil i navnet (bare rett skrivefeil)». Begge endrer navnet, men bare det første lagres i navnehistorikken med dato.
- Sett inaktiv, for eksempel når et lokale står tomt.
- Fungerer uten nett og synkes som avvikene. Hvis to har endret samme leietaker samtidig, vinner den siste endringen, og den andre blir liggende i navnehistorikken, så ingenting forsvinner.
- Leietakere opprettet i appen blir liggende på bygget og er med på neste kontroll.

## Avklart 15.12.2026
1. Prosjektnummeret skrives inn for hånd.
2. Gamle rapporter beholder det gamle prosjektnummeret.
3. Rapport for leietaker har i utgangspunktet bare avvik, med valg for å legge til mer (fellesareal, sjekkliste, vedlegg).
4. Et avvik gjelder én leietaker eller fellesareal. Feltet er tomt som standard (ikke angitt).
5. Leietakere kan opprettes og endres i appen under kontrollen.
6. Prosjektnummeret tas ikke med i e-postemnet, bare i rapporten.

## Bygget 16.12.2026
- Migrasjon 44 (`supabase/migrations/20270102000044_prosjekt_leietakere.sql`) må kjøres i produksjon. Før den er kjørt, skjules prosjektnummer og leietakere i nettsiden og appen.
- Nettside: byggsiden har «Prosjektnummer» (rett nummeret / nytt prosjekt, historikk) og «Leietakere» (ny, rediger, nytt navn med valget ny leietaker/skrivefeil, inaktiv, navnehistorikk).
- Avvik: feltet «Leietaker» (tomt, Fellesareal, leietakerne, + Ny leietaker). Avvikslisten har filter på leietaker og «Sett leietaker» på flere avvik (ett bygg om gangen).
- Kontrollen: «Rapport for leietaker» – bare leietakerens avvik, med valg for fellesareal, sjekkliste og vedlegg. Last ned PDF eller e-postutkast til leietakerens e-post.
- Rapporten viser «Prosjektnr.» og leietaker ved hvert avvik. E-postemnet har ikke lenger nummer.
- Appen: leietakervalg på avvik (husker siste valg under kontrollen), «Leietakere» i menyen på kontrollen, og påminnelse ved fullføring når avvik mangler valg.
- Vedleggsmalen «Leietakere» er ikke fjernet ennå. Den kan tas bort når registeret er i bruk.
