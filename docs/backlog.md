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
