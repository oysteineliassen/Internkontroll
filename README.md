# Internkontroll

Eget internkontrollsystem for elektro, brannalarm, nødlys, innbruddsalarm, adgangskontroll og termografering.
Systemet skal erstatte Norik Web og Norik Mobil.

**Trinn 1** består av en Supabase-backend (Postgres, Auth, Storage og RLS) og en Android-app med offline-synk.
Arkitektur, datamodell og synkstrategi er beskrevet i [`docs/arkitektur.md`](docs/arkitektur.md).

```
supabase/
  migrations/      SQL-migrasjoner: skjema, triggere, RLS, storage
  seed.sql         Organisasjon + én sjekklistemal per fag (MÅ KVALITETSSIKRES)
  tests/           Lokale databasetester (RLS, last-write-wins, løpenummer, årshjul)
android/
  sync-core/       Synkmotor og bildekø i ren Kotlin (Android + iPhone), med enhetstester
  shared/          Felles app-kode for Android og iPhone: Room, supabase-kt, repositories,
                   skjermer (Compose Multiplatform), Koin
  app/             Android-skallet: Application, MainActivity, WorkManager, krasjlogg
web/               Nettsiden + mobilappen (PWA på #/m, virker uten nett; React, Vite, Mantine, supabase-js, Dexie)
supabase/functions/admin-users/   Edge Function for brukeradministrasjon fra nettsiden
.github/workflows/ Bygg av APK (android.yml) og publisering av nettside (web.yml)
docs/arkitektur.md
```

> ⚠️ **Sjekklistene i `supabase/seed.sql` er et utgangspunkt.** Du må selv kvalitetssikre forskriftshenvisninger,
> grenseverdier og standardtekster før malene brukes i reelle kontroller.

---

## 1. Opprett Supabase-prosjekt (EU)

1. Opprett et nytt prosjekt på <https://supabase.com/dashboard>. Velg region **Central EU (Frankfurt)** eller **North EU (Stockholm)**.
2. Gå til **Project Settings → API** og noter:
   - **Project URL**, f.eks. `https://abcdefgh.supabase.co`
   - **anon public key**
   - **Project ref**, altså `abcdefgh`
3. Gå til **Authentication → Providers → Email**. For interne brukere anbefales det å slå av «Allow new users to sign up», så bare admin kan opprette brukere.

## 2. Kjør migrasjoner og seed

Du trenger [Supabase CLI](https://supabase.com/docs/guides/cli).

Endre først navnet på organisasjonen øverst i `supabase/seed.sql` (`'Mitt Elektrofirma AS'`). Kjør deretter:

```bash
supabase login
supabase link --project-ref <project-ref>
supabase db push --include-seed
```

Uten CLI kan du i stedet lime inn filene i `supabase/migrations/`, i rekkefølge, i **SQL Editor** i dashboardet,
og deretter `supabase/seed.sql`.

## 3. Opprett brukere

I trinn 1 oppretter admin brukerne i dashboardet. En invitasjonsflyt kommer med webdelen.

1. Gå til **Authentication → Users → Add user** og legg inn e-post og passord. Huk av for «Auto confirm user».
2. En profil opprettes automatisk. Knytt den til organisasjonen og sett rolle i **SQL Editor**:

```sql
-- Første admin
update public.profiles
   set org_id = '00000000-0000-4000-8000-000000000001',  -- org-id fra seed.sql
       role = 'admin',
       full_name = 'Øystein ...'
 where email = 'deg@firma.no';

-- Tekniker
update public.profiles
   set org_id = '00000000-0000-4000-8000-000000000001', role = 'tekniker', full_name = 'Navn Navnesen'
 where email = 'tekniker@firma.no';
```

Roller:
- `admin` har full tilgang.
- `tekniker` kan lese alt og opprette og endre kunder, bygg, anlegg, kontroller, avvik, bilder og årshjul. Tekniker kan ikke slette kunder, bygg eller anlegg, og kan ikke endre maler.
- `kunde` er forberedt for kundeportalen, men har foreløpig ingen tilgang.

## 4. Bygg Android-appen

Krav: Android Studio (Ladybug eller nyere) eller JDK 17+ og Android SDK 35.

1. Opprett eller rediger `android/local.properties`. Filen er i `.gitignore` og skal **ikke** sjekkes inn:

   ```properties
   sdk.dir=/sti/til/Android/Sdk
   supabase.url=https://abcdefgh.supabase.co
   supabase.anonKey=eyJhbGciOi...
   ```

2. Åpne mappen `android/` i Android Studio og kjør `app`. Fra kommandolinjen:

   ```bash
   cd android
   ./gradlew assembleDebug          # APK: app/build/outputs/apk/debug/app-debug.apk
   ./gradlew :sync-core:jvmTest :app:testDebugUnitTest
   ```

**Synkronisering skjer kun manuelt.** Trykk på sky-ikonet øverst, deretter **«Synkroniser nå»**. Appen synker aldri av seg selv,
heller ikke ved innlogging. Etter første innlogging må du derfor synkronisere én gang (med nett) for å hente profil, organisasjon,
maler og kunder. Etter det fungerer appen offline.

**Avvik låses etter synk:** Et avvik kan endres fritt i appen til det er synket. Etter det kan bare utbedring registreres
(kommentar, etterbilder og statusendring). Alle andre felt endres på web.

## 5. Nettsiden (trinn 2)

Nettsiden bruker samme database, brukere og tilgangsregler som appen. Der kan du:
- behandle avvik
- vedlikeholde sjekklistemaler
- administrere kunder, bygg og anlegg
- se kontroller
- planlegge årshjulet
- administrere brukere (admin)

**Kontrollrapport (PDF):** Åpne en kontroll og trykk **Last ned rapport (PDF)**.
- Legg inn firmaopplysninger og logo under **Firma** (admin).
- Legg inn sertifikatnummer per kontrollør under **Brukere → Rediger**.

**Endringer på nettsiden lagres med en gang.** Telefonene får dem ved neste «Synkroniser nå».
Avvik som er låst i appen, endres her.

### Publiser på GitHub Pages (én gang)

1. Gå til repoet på GitHub og åpne **Settings → Pages**. Velg **Source: GitHub Actions**.
2. Gå til **Actions → Publiser nettside → Run workflow**. Etter det publiseres siden automatisk ved hver endring i `web/`.
3. Siden ligger på `https://<github-bruker>.github.io/<repo>/`, for eksempel `https://oysteineliassen.github.io/Internkontroll/`.

Bygget bruker de samme secrets som APK-bygget (`SUPABASE_URL` og `SUPABASE_ANON_KEY`).

### Brukere på nettsiden: installer Edge Function (én gang)

For å opprette brukere og sette passord fra nettsiden trengs funksjonen `admin-users`. Den trengs fordi det krever
en servernøkkel som ikke kan ligge i nettleseren.

1. I Supabase går du til **Edge Functions → Deploy a new function → Via Editor**.
2. Gi funksjonen navnet **`admin-users`**. Navnet må være nøyaktig dette.
3. Lim inn innholdet fra `supabase/functions/admin-users/index.ts` og klikk **Deploy**.

Med CLI gjør du det samme med `supabase functions deploy admin-users`.

### Info-e-post og «Glemt passord?» (én gang)

På **Brukere** kan du krysse av brukere og trykke **Send info-e-post**. De får da en e-post med lenke der de velger passord selv.
Samme e-post sendes ved **Glemt passord?** på innloggingssiden. Supabase sender e-posten. Slik setter du det opp:

1. **Lenkeadresse:** Gå til **Authentication → URL Configuration** i Supabase.
   - Sett **Site URL** til nettsidens adresse, f.eks. `https://oysteineliassen.github.io/Internkontroll/`.
   - Legg samme adresse inn under **Redirect URLs**.
2. **Norsk tekst:** Gå til **Authentication → Emails → Templates → Reset Password**.
   - Sett emnet til `Internkontroll – velg passord`.
   - Lim inn `supabase/email-templates/sett-passord.html`, og bytt ut FIRMANAVN.
3. **Egen e-posttjeneste (SMTP) – nødvendig for vanlig bruk.** Supabase sin innebygde e-post sender bare til
   e-postadresser som er medlemmer av Supabase-organisasjonen din, og bare noen få e-poster i timen.
   - Gå til **Authentication → Emails → SMTP Settings** og legg inn SMTP fra en e-posttjeneste.
   - Eksempler er e-posten deres i Microsoft 365/Google Workspace, eller en tjeneste som Brevo eller Resend.
   - Bruk en avsender på firmadomenet, f.eks. `post@firma.no`.

### Kjøre nettsiden lokalt (valgfritt)

```bash
cd web
cp .env.example .env.local     # fyll inn URL og anon key
npm install
npm run dev                    # http://localhost:5173
npm test                       # enhetstester
```

## 6. Test databasen lokalt (valgfritt)

`supabase/tests/run_local.sh` starter en midlertidig Postgres (15+). Skriptet etterligner Supabase-delene migrasjonene bruker,
og kjører migrasjoner, seed og testene i `rls_and_sync_test.sql`:

```bash
supabase/tests/run_local.sh
```

Har du Docker, kan du alternativt bruke `supabase start` og `supabase db reset`.

## Kjente begrensninger i trinn 1

- PDF-rapport, årshjul-varsler, fagspesifikke lister (nødlysliste osv.), Norik-import og kundeportal kommer i senere trinn. Datamodellen har plass til dem. 
- Kontroller knyttes ikke automatisk til en årshjuloppgave fra appen ennå. Serverlogikken for å skrive fram neste forfall er klar.
- Teksten i appen ligger direkte i koden på norsk. Den kan flyttes til `strings.xml` ved behov.

## Mobilappen (PWA)

Åpne `https://oysteineliassen.github.io/Internkontroll/#/m` på telefonen, logg inn, og legg appen på hjemskjermen:

- **iPhone (Safari):** Del-knappen → «Legg til på Hjem-skjerm»
- **Android (Chrome):** menyen (⋮) → «Installer app» / «Legg til på startskjermen»

Trykk synk-knappen (nede til venstre) for å hente kontrollene dine. Etter det virker appen uten nett, og endringer sendes når du trykker synk igjen.
Nye versjoner kommer automatisk; appen viser «Ny versjon – Oppdater».
