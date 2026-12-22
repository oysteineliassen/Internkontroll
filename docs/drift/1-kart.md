# Kart over systemet

Én side om hva Internkontroll består av, hva det kobler seg til, og hva som slutter å virke hvis en del går ned.
Hver påstand viser til filen den kommer fra. **Antagelse** betyr at det ikke kan bekreftes fra koden.

## Delene

```
 Telefon (app, #/m)            Kontor (nettside)
 ─ lagrer alt lokalt           ─ henter alt direkte
 ─ sender når det er nett      ─ virker bare med nett
          │                            │
          └────────────┬───────────────┘
                       ▼
        Supabase (Irland, eu-west-1)
        ─ database med tilgangsregler
        ─ innlogging
        ─ bilder og dokumenter
        ─ to småprogrammer: admin-users, fetch-logo
```

| Del | Hva den gjør | Hvor den ligger | Kilde |
|---|---|---|---|
| Nettsiden | Kontoret: kunder, kontroller, avvik, rapporter, brukere | GitHub Pages (`oysteineliassen.github.io/Internkontroll/`) | `.github/workflows/web.yml` |
| Appen | Teknikere på anlegg. Samme nettadresse med `#/m`, lagt på hjemskjermen | Samme som nettsiden, men data ligger på telefonen | `web/src/mobile/`, `web/src/offline/` |
| Database | Alle data og alle tilgangsregler | Supabase, Irland | `supabase/migrations/` |
| Innlogging | E-post og passord | Supabase | `web/src/lib/supabase.ts` |
| Filer | Bilder, plantegninger, logoer, dokumenter (privat lagring) | Supabase | `supabase/migrations/20261127000004_storage.sql` |
| `admin-users` | Opprette brukere og sette passord fra nettsiden | Supabase Edge Function | `supabase/functions/admin-users/index.ts` |
| `fetch-logo` | Hente kundens logo fra hjemmesiden | Supabase Edge Function | `supabase/functions/fetch-logo/index.ts` |
| Publisering | Tester og legger ut nettsiden ved hver endring i `web/` | GitHub Actions | `.github/workflows/web.yml` |
| Databasetester | Kjører alle tilgangstester ved endring i `supabase/` | GitHub Actions | `.github/workflows/db.yml` |

## Eksterne tjenester (bare oppslag, ingen kundedata sendes)

| Tjeneste | Brukes til | Kilde |
|---|---|---|
| Brønnøysundregistrene (`data.brreg.no`) | Søk på org.nr. og firmanavn | `web/src/lib/lookup.ts` |
| Kartverket adressesøk (`ws.geonorge.no`) | Adressesøk og koordinater på bygg | `web/src/lib/lookup.ts` |
| Kartverket kartfliser (`cache.kartverket.no`) | Kartet på kunde- og byggsiden | `web/src/components/PlaceMedia.tsx` |
| E-posttjeneste (SMTP) | Info-e-post og «Glemt passord?» | `README.md` §5. **Antagelse:** ikke sjekket om egen SMTP er satt opp i Supabase. |

## Hva stopper hvis noe går ned

| Hvis dette er nede | Nettsiden | Appen | Mister vi data? |
|---|---|---|---|
| **Supabase** | Stopper helt | Virker videre med det som er på telefonen. Endringer venter og sendes når serveren er tilbake (`web/src/offline/sync.ts`, `startAutoPush`) | Nei, så lenge telefonen ikke blir borte. Se `docs/backlog.md` «Nødkopi» |
| **GitHub Pages** | Kan ikke åpnes | Appen er lagret på telefonen og starter likevel (service worker). Nye versjoner kommer ikke | Nei |
| **GitHub Actions** | Nye endringer publiseres ikke. Siden som ligger ute virker | Som over | Nei |
| **E-post (SMTP)** | Info-e-post og «Glemt passord?» virker ikke. Bruk «Info-tekst» på brukeren i stedet (`README.md`) | – | Nei |
| **`admin-users`** | Kan ikke opprette brukere eller sette passord fra nettsiden | – | Nei |
| **`fetch-logo`** | Logo må lastes opp for hånd | – | Nei |
| **Brønnøysund / Kartverket** | Søk og kart virker ikke. Fyll inn for hånd | Kart vises ikke | Nei |
| **Nett på telefonen** | – | Virker som normalt. Sender når nettet er tilbake | Nei |

## Det som ikke finnes ennå

- Egen backup utenfor Supabase. Se `docs/backlog.md` «Backup fra serveren» og sak 11 i `docs/moete-2027-01-04.md`.
- Nødkopi fra appen. Se `docs/backlog.md`.
- Supabase-abonnementet er Free (avklart 22.12.2026). Free gir ikke daglige kopier og kan settes på pause. Pro avgjøres 04.01.2027 (sak 11).
