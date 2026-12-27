# Hvis X slutter å virke, sjekk Y

Start med feilene vi allerede har truffet – det er de som kommer tilbake.

## Nettsiden

| Symptom | Sjekk først | Kilde / bakgrunn |
|---|---|---|
| «Noe gikk galt på denne siden» | Ta skjermbilde av feilmeldingen og send den. Trykk «Last inn på nytt». Siden fanger feilen i stedet for å bli hvit | `web/src/components/` (feilside). Eksempel: rapport-fanen krasjet ved skriving 16.12 (rettet) |
| Hvit side på én bestemt side | Samme som over. Har skjedd ved delt query-nøkkel på byggsiden (rettet 09.12) | git-logg 2026-12-09 |
| Ny funksjon vises ikke | GitHub → Actions → «Publiser nettside». Rød = testene eller bygget feilet. Trykk Ctrl+Shift+R i nettleseren | `.github/workflows/web.yml` |
| Bygget feiler med «Mangler secrets» | GitHub-secrets `SUPABASE_URL` / `SUPABASE_ANON_KEY` mangler eller er feil | `.github/workflows/web.yml` |
| Feil om kolonne eller tabell som ikke finnes | En migrasjon er ikke kjørt i produksjon. Sammenlign `supabase/migrations/` med det som er kjørt | Migrasjon 43/44 venter (16.12) |
| Leietakere vises ikke | Migrasjon 44 er ikke kjørt. Nettsiden skjuler leietakere til tabellen finnes | `web/src/components/BuildingTenants.tsx` |
| Kan ikke opprette bruker / sette passord | Edge Function `admin-users` er ikke publisert, eller du er ikke admin | `supabase/functions/admin-users/index.ts` |
| Info-e-post kommer ikke fram | Egen SMTP er ikke satt opp i Supabase. Bruk «Info-tekst» i mellomtiden | `README.md` «Info-e-post» |
| Lenken i e-posten går til feil side | Site URL / Redirect URLs i Supabase | `README.md` |
| Logo hentes ikke | `fetch-logo` er ikke publisert, eller hjemmesiden blokkerer. Last opp logo for hånd | `supabase/functions/fetch-logo/index.ts` |
| Org.nr.- eller adressesøk gir ingenting | Brønnøysund eller Kartverket er nede. Fyll inn for hånd | `web/src/lib/lookup.ts` |
| Alt er tregt eller nede | Supabase status (status.supabase.com). Er prosjektet satt på pause (gratisabonnement)? | – |

## Appen

| Symptom | Sjekk først | Kilde / bakgrunn |
|---|---|---|
| Gul linje «X endringer er ikke sendt» | Har telefonen nett? Åpne Synk. Står det at innloggingen har gått ut: logg inn på nytt med **samme bruker** | `web/src/mobile/Home.tsx`, `SafetyBanners.tsx` |
| Rød linje «endringer ble overstyrt» | Noen endret det samme på nettsiden. Trykk «Se gjennom» | `web/src/mobile/Conflicts.tsx`, `docs/arkitektur.md` §4.6 |
| Bilde lastes ikke opp | Synk viser «Prøv igjen» etter 10 mislykkede forsøk | `docs/arkitektur.md` §4.4 |
| «Varig lagring er ikke bekreftet» | Legg appen på hjemskjermen. Ikke slett nettleserdata | `web/src/mobile/Sync.tsx` |
| Endring på et synket avvik i appen «forsvinner» etter synk | Migrasjon 45 er ikke kjørt i produksjon. Før den forkastet serveren alt unntatt status fra appen (feil funnet 16.12) | `supabase/migrations/20270103000045_avvik_kan_endres_fra_appen.sql` |
| Gammel versjon av appen | Trykk «Ny versjon – Oppdater» | `web/src/mobile/Update.tsx` |
| Data borte etter innlogging | En annen bruker logget inn på telefonen. Da tømmes lokale data som er sendt. Er noe ikke sendt, spør appen før noe slettes | `web/src/offline/sync.ts` (`claimDevice`) |
| Appen viser «Ikke sendt fra …» | Forrige bruker har endringer på telefonen som ikke er sendt. Logg inn som den brukeren, vent til alt er sendt, og logg inn som deg selv igjen | `web/src/mobile/MobileApp.tsx` (`OtherUser`) |
| Appen ber om innlogging uten nett | Skal ikke skje: appen åpner som sist innloggede bruker også når innloggingen er utløpt. Vises den likevel, er innloggingen avvist eller lagringen tømt | `web/src/mobile/MobileApp.tsx`, `storedUserId` |
| Bilder, dokumenter eller synk stopper for brukere som bare har noen kunder | Migrasjon 59 er ikke kjørt. Uten den blir oppslagene for trege når det er noen tusen bilder | `supabase/migrations/20270117000059_…sql` |
| Synk feiler etter ny versjon | Ny tabell/kolonne finnes ikke på serveren ennå. Valgfrie tabeller (f.eks. leietakere) hoppes over til migrasjonen er kjørt | `web/src/offline/localdb.ts` (`optional`) |

## Rapporten (PDF)

| Symptom | Sjekk først |
|---|---|
| Mangler logo eller firmaopplysninger | Firma-siden (admin) |
| Mangler sertifikatnr. | ⊞ → Sertifikater: riktig fag under «Brukes på», og gyldig den dagen kontrollen ble utført |
| Mangler prosjektnr. | Bygget har ikke prosjektnr., eller kontrollen ble opprettet før det ble satt |
