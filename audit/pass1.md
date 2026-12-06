# Del 1 (utvalg) – bryt den som en bruker

Kjørt med Playwright mot bygget nettside med falsk backend. Skjermbilder i scratchpad/p1/.

| Sjekk | Gjort | Forventet | Faktisk | Resultat | Alvor |
|---|---|---|---|---|---|
| Beskyttet side uten innlogging | åpnet /#/avvik uten sesjon | innlogging, ingen data | innloggingsknapp vist, 0 avvik | PASS | – |
| Tomt skjema | «Ny kunde» → lagre tomt | feilmelding | «må fylles ut» vist | PASS | – |
| Veldig lang tekst | 20 000 tegn i avvikssøk | ingen krasj/sidescroll | ingen feil, bredde ok | PASS | – |
| Mobilbredde 375 px | /, /avvik, /kontroller, /brukere, /m | ingen sidelengs rulling | ok på alle 5 | PASS | – |
| Ugyldig adresse | /#/finnes-ikke | ikke hvit side | viser Oversikt | PASS | – |
| Logg ut + tilbake | fjernet sesjon, tilbake, last på nytt | ingen data | 0 avvik vist | PASS | – |
| Deaktivert bruker (DB) | probe_rls.sql | ser/skriver ingenting | 0 rader, skriving avvist | PASS | – |
| Uinnlogget mot DB (anon) | probe_rls.sql | ingen data | 0 rader | PASS | – |
| Excel-eksport med formel i tittel | esc() kjørt på «=…», «+…», «@…» | nøytralisert | formel beholdes | FAIL | lav (F2) |
| Tilbakestilling/e-post kommer fram | – | – | – | IKKE KJØRT | e-post kan ikke leses herfra |
| Backup gjenopprettes | – | – | – | IKKE KJØRT | gjøres i Supabase-dashbordet |
| Andre nettlesere (Safari/Firefox) | – | – | – | IKKE KJØRT | bare Chromium her |
| Dobbelttrykk for å åpne avvik på touch-skjerm (lagt til) | – | – | – | IKKE KJØRT | trenger ekte telefon |
| Synk ved brutt nett (lagt til) | dekket i tidligere runder (vitest scope/engine) | – | 83 tester ok | PASS (tidligere) | – |
