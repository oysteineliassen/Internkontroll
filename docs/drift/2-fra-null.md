# Sette opp alt fra null

Hvordan dere kommer i gang igjen hvis PC-en blir borte, en ny person skal ta over, eller alt må settes opp på nytt.
Ingen nøkler eller passord står her, bare hvor de ligger. Detaljerte steg står i `README.md`.

## A. Ny PC – systemet kjører som før

Ingenting ligger bare på PC-en. Koden ligger på GitHub, dataene i Supabase. Du trenger:

| Hva | Hvor | Hvem har tilgang |
|---|---|---|
| GitHub-konto med tilgang til repoet `oysteineliassen/internkontroll` | github.com | Øystein. **Antagelse:** ingen andre ennå |
| Supabase-konto (organisasjonen som eier prosjektet) | supabase.com/dashboard | Øystein. **Antagelse:** ingen andre ennå |
| Admin-bruker i Internkontroll | Nettsiden | Admin-brukerne |

Det holder for å drifte systemet. For å endre koden selv trengs også Node.js 22 og `npm install` i `web/` (se `README.md` «Kjøre nettsiden lokalt»).

**Anbefaling:** gi minst én person til (f.eks. leder) eiertilgang til både GitHub og Supabase, og slå på totrinnsinnlogging på begge. Ellers er én person et enkelt feilpunkt.

## B. Hele systemet på nytt (nytt Supabase-prosjekt)

Brukes hvis prosjektet er slettet eller må flyttes. Rekkefølgen er viktig.

1. **Nytt Supabase-prosjekt** i EU-region. Noter Project URL og anon key (`README.md` §1).
2. **Database:** kjør alle filene i `supabase/migrations/` i rekkefølge, og `supabase/seed.sql` bare hvis det er en helt ny start uten backup (`README.md` §2).
3. **Data fra backup:** **finnes ikke ennå.** Uten egen backup er dere avhengige av Supabase sine kopier (bare på Pro). Se `docs/backlog.md` «Backup fra serveren».
4. **Edge Functions:** publiser `admin-users` og `fetch-logo` (`README.md` «Brukere på nettsiden»).
5. **Innlogging:** sett Site URL og Redirect URLs, norsk e-postmal og egen SMTP (`README.md` «Info-e-post»). Slå av «Allow new users to sign up».
6. **GitHub:** oppdater secrets `SUPABASE_URL` og `SUPABASE_ANON_KEY` under Settings → Secrets → Actions (`.github/workflows/web.yml`).
7. **Publiser:** Actions → «Publiser nettside» → Run workflow. Vent til den er grønn (5–6 min).
8. **Første admin:** opprett bruker i Supabase og sett rolle `admin` via SQL (`README.md` §3).
9. **Telefonene:** alle logger ut og inn igjen. **Viktig:** synk telefonene mot det gamle prosjektet først hvis det fortsatt lever, ellers blir usendte endringer liggende igjen.

## C. Kontroll etterpå

- [ ] Logge inn på nettsiden som admin
- [ ] Åpne en kunde, et bygg og en kontroll
- [ ] Laste ned en PDF-rapport
- [ ] Logge inn i appen, synke, ta et bilde på et avvik, synke igjen og se bildet på nettsiden
- [ ] Sende info-e-post til deg selv
- [ ] Sjekke at en tekniker med begrenset tilgang bare ser sine kunder

## Ting som må gjøres i produksjon nå (16.12.2026)

- Kjør migrasjon 43, 44 og 45 (`supabase/migrations/20270101000043_*`, `20270102000044_*`, `20270103000045_*`).
- Publiser `fetch-logo` på nytt (sikkerhetsfiks 13.12).
