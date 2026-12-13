# Ende-til-ende-tester

Testene kjører nettsiden og appen i en ekte nettleser (Chromium via Playwright) mot en
**falsk Supabase**. Ingen ekte database eller kundedata brukes.

| Fil | Hva den tester |
|---|---|
| `skjema.cjs` | Nettsiden: alle «Ny …»/«Rediger …»-skjemaer, lagring, sletting og bekreftelser |
| `app.cjs` | Appen (`#/m`): sjekkpunkter, avvik med bilde, måling, arbeid uten nett, automatisk sending, fullføring |

## Kjøre lokalt

```bash
cd web
npm ci
npx playwright install chromium   # første gang
npm run e2e
```

`npm run e2e` bygger en egen testversjon i `dist-e2e/` (peker mot `https://mock.supabase.co`)
og kjører begge testene. Sett `E2E_OUT=/en/mappe` for å få skjermbilder av hvert steg.

Databasetestene (tilgangsregler, synk) ligger i `supabase/tests/` og kjøres med
`bash supabase/tests/run_local.sh` (krever PostgreSQL lokalt).

Begge deler kjøres automatisk i GitHub Actions ved hver push.
