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
| Endring på et synket avvik i appen «forsvinner» etter synk | **Kjent feil (16.12):** appen lar deg endre synkede avvik, men serveren beholder gamle verdier for alt unntatt status. Endre på nettsiden inntil feilen er rettet | `web/src/mobile/Deviation.tsx` vs. `supabase/migrations/20261205000014_lock_from_pwa.sql` |
| Gammel versjon av appen | Trykk «Ny versjon – Oppdater» | `web/src/mobile/Update.tsx` |
| Data borte etter innlogging | En annen bruker logget inn på telefonen – da tømmes lokale data | `web/src/offline/sync.ts` (`claimDevice`) |
| Synk feiler etter ny versjon | Ny tabell/kolonne finnes ikke på serveren ennå. Valgfrie tabeller (f.eks. leietakere) hoppes over til migrasjonen er kjørt | `web/src/offline/localdb.ts` (`optional`) |

## Rapporten (PDF)

| Symptom | Sjekk først |
|---|---|
| Mangler logo eller firmaopplysninger | Firma-siden (admin) |
| Mangler sertifikatnr. | Brukere → Rediger → «Sertifikat / godkjenning» |
| Mangler prosjektnr. | Bygget har ikke prosjektnr., eller kontrollen ble opprettet før det ble satt |
