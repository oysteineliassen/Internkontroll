# Backlog (ikke påbegynt)

## E-posttyper til kunde
Flere typer e-post enn dagens rapportutsending:

1. **Kontroll utført**
2. **Avvik utbedret**
3. **Oppfølging av åpne avvik**

Utformingen avklares med leder før vi bygger dette (se `moete-2027-01-04.md`).

## Prosjektnummer og leietakere
Se `forslag-prosjektnummer-leietakere.md`.

## Sertifikatnr. i rapporten
Kontrollørens sertifikatnr. (f.eks. NEMKO) trenger ikke stå på forsiden. Det flyttes til vedlegget med opplysninger (kortet «Kontrollgrunnlag»), der det står i dag på egen linje under navnet. Forsiden viser da bare navnet.

## Nødkopi fra appen (serveren nede)
Avklares på møtet 04.01 (sak 10 i `moete-2027-01-04.md`).

1. **Halvautomatisk (først):** når appen åpnes og ikke har hatt kontakt med serveren på over et døgn, vises et varsel med «Lag nødkopi nå». Det lager én kryptert fil med alt som ikke er synket (data og bilder) og åpner delingsmenyen (OneDrive, Teams, e-post). Kopien kan leses inn igjen senere.
2. **Helautomatisk (senere, krever godkjenning):** appen laster selv opp kopien til en felles OneDrive/SharePoint-mappe når serveren er nede men telefonen har nett. Krever app-registrering i Microsoft 365 og at teknikerne logger inn med Microsoft-kontoen én gang. Skjer bare mens appen er åpen (nettapper kan ikke jobbe i bakgrunnen).
3. Tydeligere varsel når noe ikke har synket på over 24 timer.

## Backup fra serveren
Avklares på møtet 04.01 (sak 11). Supabase-backup dekker ikke bilder og dokumenter i lagringen. Forslag: nattlig jobb (GitHub Actions) som tar kopi av database og filer, krypterer og laster opp til lokal server og/eller Microsoft 365. Test gjenoppretting jevnlig.

Avklart 22.12.2026: vi har både Microsoft 365 og server på kontoret. Foretrukket løsning, i stedet for GitHub Actions: serveren på kontoret henter kopien selv hver natt (database, bilder og dokumenter), krypterer den, lagrer lokalt og laster opp til SharePoint/OneDrive. Da trenger ikke kontornettet åpnes mot internett, og nøklene ligger ikke på GitHub. Mangler: type server, ledig plass, hvem som drifter den, og godkjenning av tilgang til Microsoft 365.

## Ideer fra gjennomgangen av Norik (21.12.2026)
Funksjoner Norik har, og som vi ikke har. Sjekket mot koden. Ingenting er bestemt.

1. **Påminnelser på e-post** til utførende når en kontroll skal utføres, og når fristen på et avvik er gått ut. I dag vises forfall bare på nettsiden og i appen. Henger sammen med e-posttypene øverst.
2. ~~Flytte avvik, kontroll eller bygg~~ – laget 22.–23.12.2026 (migrasjon 56).
3. **Hente tilbake slettede data.** Det som slettes, ligger fortsatt i databasen, men kan ikke hentes tilbake fra nettsiden.
4. **Inaktive kunder og bygg:** skjule dem uten å slette. Se også sak 2 i `moete-2027-01-04.md`.
5. **Melde avvik med QR-kode:** kode på bygget som åpner et enkelt skjema for ansatte eller vaktmester. Krever vern mot misbruk, siden skjemaet er åpent uten innlogging.
6. **Favoritter blant sjekkpunkter**, så de mest brukte ligger øverst når man legger til punkter.

## Ideer fra gjennomgangen av iDOC (31.12.2026)
Sett på nettsiden og i reklamefilmen deres. De to første er laget: avvik fra før inne i kontrollen, og «Ikke aktuelt» på ubesvarte i en gruppe. Resten er ikke bestemt.

1. **Flere avviksforslag per sjekkpunkt**, så man velger i stedet for å skrive. I dag har hvert punkt ett forslag. Henger sammen med «+ Avvik» på en kategori (under).
2. **«Varsle» på et alvorlig avvik:** knapp som åpner SMS eller e-post med ferdig tekst. Brukeren velger mottaker og sender selv.
3. **Antall kontroller per tekniker per år**, til den årlige rapporteringen for personsertifikatet.
4. **Godkjenning av lukkede avvik** når andre enn kontrolløren har utbedret.

## Avvik direkte på en kategori i sjekklisten (vurderes, ikke bestemt)
Notert 21.12.2026. Problemet: man må finne riktig spørsmål før man kan skrive avvik, og f.eks. en skadet detektor kan passe på flere punkter.

- **Idé (B):** «+ Avvik» på hver gruppeoverskrift (Sentral, Detektorer og meldere, Alarmorganer osv.). Sjekklisten blir som før.
- Må avklares: hvordan slike avvik vises i rapporten, og om gruppene bør få klarere navn.
- Enklere variant (A): ett samlepunkt i hver gruppe, f.eks. «Detektor – annet avvik».
- Først: noter på de neste kontrollene hvilke avvik som ikke hadde et naturlig punkt.

## Folde sammen ferdige grupper i sjekklisten (vurderes, ikke bestemt)
Notert 21.12.2026. FG-kontroller har svært mange punkter. Appen husker nå valget «Ubesvart» per kontroll. Mulig tillegg: grupper der alt er besvart, foldes sammen av seg selv under «Alle».

## Oppgradere React Router til versjon 7

Nettsiden bruker siste versjon 6 (6.30.6). `npm audit` melder fortsatt om feil der som bare er rettet i versjon 7. De gjelder lenker
som er laget av utenforstående, og sider som bygges på en server. Nettsiden har ingen av delene, så det haster ikke. Versjon 7 kan endre
hvordan tilbakeknappen oppfører seg, så den må prøves på en ekte telefon før publisering.

## Sendte rapporter (avventer, 27.12.2026)

Var ferdig bygget, men gikk tapt før publisering da arbeidsmaskinen ble byttet ut. Må skrives på nytt når det er bestemt. Migrasjon 60 skal ikke kjøres før det.

- PDF-en lagres når e-postutkastet lages, også til leietakere. Brukeren merker den selv som sendt, med dato (valgt 27.12.2026).
- Kontroller viser «Sendt», «E-post laget, ikke merket» eller «Ikke sendt», med eget filter. Gjelder kontroller fullført etter at løsningen er tatt i bruk, og ikke importerte Norik-rapporter.
- Kontrollen viser når, av hvem og til hvem. «Last ned rapport» gir valget mellom den kunden fikk, og en ny med dagens opplysninger.
- En rapport som er merket som sendt, kan ikke byttes ut eller slettes. Merkingen kan angres. Forvaltere kan åpne sendte rapporter for egne bygg.
