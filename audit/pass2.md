# Del 2 (utvalg) – bryt den som en angriper

Fokus: tilgangsstyring (RLS), Storage, serverfunksjoner, eksport, hemmeligheter, avhengigheter.
Underagenter ble ikke brukt (spare tokens); motbevis ble gjort som eget steg: egne probe-rader som starter
fra påstanden og prøver å vise at den IKKE gir skade (se «motbevis» i findings.json). Fil/linje er sjekket
mot gjeldende kildekode etterpå.

## Dekning (ledger)
| Enhet | Sjekket | Resultat |
|---|---|---|
| RLS lesing (forvalter, tekniker, deaktivert, anon) | 13 probe-rader | alle PASS |
| RLS skriving (endre/flytte/kommentere/vedlegg/slette/kunder/profil/tilgang) | 12 probe-rader | PASS, unntatt ordre (F1) |
| Storage les/overskriv/slett utenfor tilgang | 3 probe-rader | PASS (lokal shim) |
| Ny bruker via åpen registrering | eksisterende test + kilde (handle_new_user leser app_metadata) | PASS |
| admin-users: rolle-/org-sjekk, passordlenke | kildelesing | PASS (bare aktiv admin, samme org) |
| fetch-logo: SSRF | kildelesing | hardening (H1) |
| XSS: dangerouslySetInnerHTML, document.write | kildelesing | PASS (all brukertekst escapes) |
| Excel/CSV-eksport | kjørt | FAIL (F2) |
| Hemmeligheter i repo (.env, nøkler, service role) | grep | PASS (bare .env.example med plassholder) |
| Avhengigheter | npm audit | hardening (H3) |
| CORS «*» på serverfunksjoner | kildelesing | PASS (Bearer-token, ingen cookies) |

## Ikke dekket (gjenstår)
- Ekte Supabase Storage og Auth (bare lokal shim) – særlig R1.
- Mobilappens lokale database (IndexedDB) på delt telefon etter utlogging.
- Rapport-PDF med ondsinnet tekst (antatt trygg: PDF-bibliotek, ikke HTML) – ikke testet.
- Rate limiting på innlogging (styres av Supabase).
