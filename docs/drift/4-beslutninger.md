# Beslutningslogg

Én linje per viktig valg: hva vi valgte, hva annet vi vurderte, og hvorfor.
Forretningsregler fra 27.11.2026 står i `docs/arkitektur.md` §0 og gjentas ikke her.
Nye beslutninger legges nederst.

| Dato | Beslutning | Vurderte alternativer | Hvorfor |
|---|---|---|---|
| 27.11.2026 | **Supabase** som server (database, innlogging, filer) | Egen server, Firebase | Postgres med tilgangsregler i databasen (RLS), EU-region, lite egen drift |
| 27.11.2026 | **Klienten lager ID-ene**, sletting er bare merking (`deleted_at`) | Server-ID-er, ekte sletting | Gjør det mulig å jobbe uten nett og synke trygt (`docs/arkitektur.md` §1) |
| 30.11–01.12.2026 | **Én webapp (PWA) i stedet for Android-app** | Egen Android- og iPhone-app | Én kodebase, virker på alle telefoner, ingen app-butikk. Android-appen ligger i git-historikken |
| 06.12.2026 | Roller: **admin, tekniker, utbedrer, forvalter**, tilgang per kunde/bygg | Bare admin/tekniker | Eksterne utbedrere og forvaltere skal bare se sitt (migrasjon 28, 30) |
| 06.12.2026 | **Appen sender automatisk** når det er nett (etter lagring, ved åpning, når nettet kommer tilbake) | Bare manuell synk (beslutning 12 i arkitektur §0) | Teknikere glemte å synke. `docs/arkitektur.md` §0 nr. 12 og §4.5 er **utdatert** på dette punktet (`web/src/offline/sync.ts`, `startAutoPush`) |
| 06.12.2026 | **Avvik kan endres i appen også etter synk** | Låst etter første synk (beslutning 11 i arkitektur §0) | Avklart i runde 6. Serveren låste fortsatt til migrasjon 45 (16.12). `docs/arkitektur.md` §0 nr. 11 og §4.6 er utdatert |
| 2026 | **Ingen kundedata til KI-tjenester** som ikke er godkjent. Bare Copilot er godkjent. Innlesing av sentralfiler og PDF skjer lokalt i nettleseren | Sende filer til en KI-tjeneste for tolkning | Personvern og avtaler |
| 2026 | **Ikke kopiere Norik-tekster** ordrett | Kopiere sjekklister og standardtekster | Opphavsrett. Egne tekster skrives |
| 2026 | Tilgangskoder i sentralfiler (installatør-/masterkoder, passord) **vises og lagres aldri** | Ta dem med i importen | Sikkerhet |
| 16.12.2026 | **Prosjektnummer** erstatter saksnummer. Settes på bygget, tas med på kontrollen når den opprettes. Gamle rapporter beholder gammelt nummer | Saksnummer per kontroll | Slik Avitell jobber. Historikk på bygget (migrasjon 44) |
| 16.12.2026 | **Leietakere** per bygg. Hvert avvik gjelder én leietaker eller fellesareal. Egen rapport per leietaker med bare deres avvik | Fritekst | Leietakere skal få sin del av rapporten (`docs/forslag-prosjektnummer-leietakere.md`) |
| 16.12.2026 | Nettsiden: **faner og «⋯»-meny**, to kolonner | Alt på én lang side | Mindre rotete |
| 16.12.2026 | Databehandleravtale med Supabase: **ingen egen signering**, den er del av vilkårene | Signere egen DPA | Supabase har endret ordningen. Last ned og arkiver PDF |
| 27.12.2026 | **Avvikskortet i rapporten:** farget kant, hver opplysning én gang i faste kolonner, stort bilde til høyre. Felt som ikke er fylt ut, utelates | Farget topp som i Norik, eller tiltaket i egen boks | Lettere å finne det viktige |
| 27.12.2026 | **Upublisert arbeid lagres på grenen `utkast`**, som ikke publiserer nettsiden | Bare lokalt til det er godkjent | Upublisert arbeid gikk tapt da arbeidsmaskinen ble byttet ut |
| 31.12.2026 | **Avvik fra før gås gjennom inne i kontrollen** med «Fortsatt åpent» eller «Utbedret». Avviket blir liggende på den gamle kontrollen | Kopiere avviket til den nye kontrollen, som i iDOC | Avviket beholder nummer og historikk, og telles ikke to ganger |
| 31.12.2026 | **«Resten» nederst i sjekklisten** setter alle ubesvarte punkter til OK eller Ikke aktuelt, med «Angre» | Ikke aktuelt bare på én gruppe om gangen | Færre trykk på lange lister. Vinduet viser hvor mange punkter det gjelder |
| 01.01.2027 | **Årsrapport per tekniker:** teller fullførte kontroller på den som står som «Utføres av», i året kontrollen ble utført. Timene føres per kontroll og gjelder den samme personen | Timer per person på samme kontroll | Kravene er ulike per sertifikat, så siden viser tallene uten å si om kravet er nådd |
| 01.01.2027 | **Migrasjon 60 er holdt av** til «Sendte rapporter» (ikke ferdig). Timer brukt er migrasjon 61 | Gjenbruke 60 | Filen for 60 er allerede sendt ut én gang |
| Avventer 04.01.2027 | **Sky eller lokal server** for drift og backup | Se sak 11 i `docs/moete-2027-01-04.md` | Anbefaling: drift i skyen, backup lokalt og i Microsoft 365 |
| Avventer 04.01.2027 | **Nødkopi fra appen** | Halvautomatisk eller helautomatisk til SharePoint | Se sak 10 og `docs/backlog.md` |

Datoer merket bare «2026» er gitt muntlig underveis; nøyaktig dato er ikke registrert.
