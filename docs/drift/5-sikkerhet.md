# Sikkerhet i klartekst

Hvor nøklene er, hvem som ser hva, og hva som skjer hvis noen prøver å se noe de ikke skal.

## Hvor nøklene er

| Nøkkel | Hva den gir | Hvor den ligger | Er det greit? |
|---|---|---|---|
| **Anon key** (offentlig nøkkel) | Lov til å snakke med Supabase. Gir **ingen data alene** – alt styres av innlogging og tilgangsregler | GitHub-secret `SUPABASE_ANON_KEY`, bygges inn i nettsiden (`web/src/lib/supabase.ts`) | Ja. Den er laget for å være offentlig |
| **Service role key** (hovednøkkel) | Går forbi alle tilgangsregler | Bare i Supabase, som miljøvariabel for Edge Functions (`admin-users`, `fetch-logo`) | Ja. Den er aldri i nettleseren eller i git |
| **Databasepassord** | Full tilgang til databasen | Supabase-dashbordet | **Antagelse:** ligger hos Øystein. Bør ligge i en passordhvelv |
| GitHub- og Supabase-innlogging | Full kontroll over kode og data | Personlige kontoer | Slå på totrinnsinnlogging |
| Lokale `.env`-filer | Samme som anon key | Bare på egen PC, ekskludert fra git (`.gitignore`) | Ja |

Regel: nøkler og passord limes aldri inn i chat, e-post eller dokumenter.

## Hvem ser hva

Reglene ligger i databasen, ikke i nettsiden. Selv om noen lager sin egen klient, gjelder de samme reglene.

| Rolle | Ser | Kan endre | Kilde |
|---|---|---|---|
| **Admin** | Alt i egen organisasjon | Alt, inkludert brukere og maler | `supabase/migrations/` (RLS) |
| **Tekniker** | Kundene og byggene de har fått tilgang til (eller alle, hvis «Tilgang til alle kunder») | Opprette og endre. Ikke slette kunder, bygg eller anlegg | Migrasjon 28 (`ik_scope_building_ids`) |
| **Utbedrer** | Egne ordre og avvik på dem | Registrere utbedring. Kan ikke flytte avvik eller ordre | Migrasjon 13, 42 |
| **Forvalter** | Egne kunder/bygg, bare interne brukere | Lese, lukke avvik, kommentere, lage og endre ordre. Ikke endre avvik eller slette | Migrasjon 28, 30, 58 |
| **Andre organisasjoner** | Ingenting av våre data | Ingenting | Alle regler krever samme `org_id` |

Bilder og dokumenter ligger i privat lagring. Lenker er tidsbegrensede og krever innlogging (`supabase/migrations/20261127000004_storage.sql`).

## Hva skjer hvis noen bytter ID-en i adressen?

F.eks. endrer `/kontroller/abc` til en kontroll hos en kunde de ikke har tilgang til.

**Svar:** databasen svarer som om raden ikke finnes. Siden viser «Fant ikke …». Det samme gjelder om noen prøver å lagre noe på en annen kundes bygg – databasen avviser det.

Dette er testet, ikke bare antatt:
- `supabase/tests/rls_and_sync_test.sql` kjøres ved hver endring i databasen (GitHub Actions «Databasetester»). Den sjekker blant annet at annen organisasjon ikke ser noe, at tekniker med begrenset tilgang ikke kan lese eller skrive utenfor tilgangen, og at tekniker ikke kan slette.
- Sikkerhetsgjennomgang 06.12.2026 (`audit/triage.md`): ingen kritiske eller høye funn. Tre lave funn (F1–F3) er rettet med tester.

## Kjente svakheter og åpne punkter

| Punkt | Alvor | Status |
|---|---|---|
| Låsing av synkede avvik i appen styres av en header. Den er en arbeidsflytregel, ikke en sikkerhetsgrense | Lav – tilgang styres fortsatt av databasen | Akseptert. Etter migrasjon 45 gjelder låsen bare utbedrer og de gamle Android-/iPhone-appene |
| H2: forvalter kan laste opp filer bredere enn nødvendig | Lav | Åpen (`audit/triage.md`) |
| H3: oppdatere `react-router-dom` og `supabase-js` | Lav | Rettet 27.12 (6.30.6 og 2.119.2). Det som gjenstår i ruteren, krever versjon 7 og gjelder ikke måten vi bruker den på (`docs/backlog.md`) |
| Ny bruker på samme telefon fikk forrige brukers data når innloggingen skjedde på nettsiden | – | Rettet 27.12 (`claimDevice` kjøres hver gang appen åpnes) |
| Logo-henting kunne følges til interne adresser | – | Rettet 13.12 (`fetch-logo` sjekker hver omdirigering), publisert 16.12 |
| CSV-eksport kunne inneholde formler | – | Rettet (`web/src/lib/csv.ts`) |
| Hjelpefunksjoner i databasen kunne kalles uten innlogging | Lav | Rettet i migrasjon 59. Databasetesten stopper hvis en ny funksjon er åpen |
| Ingen egen backup | Middels (driftsrisiko) | Sak 11, 04.01.2027 |
| **Antagelse:** «Allow new users to sign up» er slått av i Supabase | – | Sjekk i dashbordet: Authentication → Providers → Email |
| **Antagelse:** totrinnsinnlogging på GitHub og Supabase | – | Sjekk |

## Sletting i skript og tester

Sjekket 18.12.2026 etter en hendelse andre steder: en test som laget en symbolsk lenke til `/` og ryddet med en sletting som fulgte lenken, slettet hele maskinen.

Status i prosjektet:
- **Ingen tester lager symbolske lenker.** Ingen kode bruker `deleteRecursively`, `rmtree`, `rmSync` eller lignende.
- **Eneste `rm -rf` er i `supabase/tests/run_local.sh`.** Den sletter den midlertidige databasemappa. Den er sikret: bare en mappe laget av `mktemp` under `/tmp`, aldri `/` og aldri en symbolsk lenke.
- **Ende-til-ende-testene** går mot en falsk server (`mock.supabase.co`). De kan ikke nå den ekte databasen.
- **Testfilene for databasen** (`local_shim.sql` og `rls_and_sync_test.sql`) endrer og sletter data. De stopper med en gang hvis de kjøres mot et ekte Supabase-prosjekt, for eksempel ved feil innliming i SQL Editor. Sperren kjenner igjen ekte Supabase på rollen `supabase_admin`.
- **I SQL Editor** skal bare filene i `supabase/migrations/` (og `seed.sql` ved første oppsett) kjøres. Aldri filer fra `supabase/tests/`.

Regel for nye tester: lag aldri lenker til mapper utenfor testens egen midlertidige mappe, og slett aldri med noe som følger lenker.

## Personvern

Se sak 11 i `docs/moete-2027-01-04.md`: data i Irland, databehandleravtale gjelder automatisk, ingen kundedata til KI-tjenester som ikke er godkjent.
