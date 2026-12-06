# Triage – forslag (ingenting er rettet)

**Blokkerer lansering (kritisk/høy): ingen.**

| Id | Alvor | Forslag til minste fiks | Regresjonstest |
|---|---|---|---|
| F1 | lav | work_orders: with check krever bygg i tilgang (eller null); created_by/assignee bare for lesing | probe-radene inn i rls_and_sync_test.sql |
| F2 | lav | CSV: prefiks ' foran celler som starter med = + - @ | vitest for eksport |
| F3 | lav (beslutning) | forvalter ser bare interne brukere + seg selv | probe |
| H1 | backlog | fetch-logo: manuell omdirigering med sjekk per hopp, stopp lesing over 2 MB | enhetstest |
| H2 | backlog | forvalter-opplasting avgrenses til egne handlinger | probe |
| H3 | backlog | oppdater react-router-dom ≥ 6.30.3 og supabase-js | npm audit i CI |

**Ikke kjørt:** e-post (ikke lesbar herfra), backup-gjenoppretting (Supabase-dashbordet), Safari/Firefox,
ekte Storage, dobbelttrykk på touch-skjerm. Eier: Øystein – sjekk manuelt ved neste test på telefon.

## Status 2026-12-06

F1, F2 og F3 er rettet med regresjonstester (migrasjon 30, `web/src/lib/csv.ts`). Probene kjørt på nytt: 34 PASS, 0 FAIL. H1–H3 står i backlog.
