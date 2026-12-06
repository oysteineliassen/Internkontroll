# Preflight (revisjon, mindre versjon) – 2026-12-06

- Miljø: INGEN staging finnes. Eneste Supabase-prosjekt har ekte kundedata → ble ikke rørt.
- Testet i stedet mot: lokal Postgres med alle migrasjoner (supabase/tests/run_local.sh + audit/probe_rls.sql)
  og nettsiden bygget mot falsk backend (Playwright, Chromium, mockede svar).
- Betaling: finnes ikke i appen. Ikke relevant.
- Verktøy: nettleser ✔, andre testbruker ✔ (lokalt: admin, tekniker, forvalter, utbedrer, deaktivert, anon),
  lese utgående e-post ✘, backup å gjenopprette ✘, flere nettlesere ✘ (bare Chromium), ekte Supabase Storage ✘ (lokal shim).
- Opprettet på staging: ingenting (alt lokalt og slettet etter kjøring).
- Ingen kodeendringer. Nye filer: audit/*.md, audit/findings.json, audit/probe_rls.sql.
