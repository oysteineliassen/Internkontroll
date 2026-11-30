# Arkitektur – Internkontroll

> **Status: godkjent og implementert (trinn 1).** Beslutninger om forretningsregler står i §0.

## 0. Beslutninger (avklart 2026-11-27)

| # | Spørsmål | Beslutning |
|---|---|---|
| 1 | Elektro: ett fag eller FEK/FBE | **Ett fag `elektro`**. Malen viser til FEL (forskrift om elektriske lavspenningsanlegg) og FSE (forskrift om sikkerhet ved arbeid i og drift av elektriske anlegg). Flere elektromaler kan legges til ved behov. |
| 2 | Alvorlighetsgrad | **1 = bør utbedres, 2 = må utbedres, 3 = haster** (mest alvorlig). Samme navn som i Norik. |
| 3 | Tekniker og kunder/bygg/anlegg | Kan opprette og endre, ikke slette |
| 4 | Lukke avvik | Tekniker kan sette status *lukket* |
| 5 | Gjenåpne fullført kontroll | Både admin og tekniker |
| 6 | Neste forfall i årshjul | **Forrige forfall + intervall** (fast rytme), via server-trigger |
| 7 | Tekniker og årshjul | Kan endre |
| 8 | Bilder offline | Alle bilder i synkede data lastes ned til telefonen, slik at de følger med kontrollen og avviket |
| 9 | Brukeroppsett | Admin oppretter brukere i dashboardet og setter org/rolle via SQL (README) |
| 10 | Kamera | Systemkameraet (`TakePicture`). CameraX kan komme senere. |
| 11 | Låsing av avvik | Et avvik kan endres fritt i appen til det er synket. Etter første synk er det **låst i appen**, og feltene kan kun endres på web. I appen kan man fortsatt registrere utbedring med kommentar, etterbilder og **statusendring**. Synkede bilder kan ikke slettes fra appen. Se §4.6. |
| 12 | Når synkes det | **Kun manuelt** med «Synkroniser nå». Ingen periodisk synk, ingen synk etter endringer, ingen synk ved innlogging og ingen automatiske nye forsøk. |

## 1. Oversikt

```
┌──────────────────────┐        HTTPS (PostgREST / Storage / Auth)      ┌──────────────────────────┐
│ Android (Kotlin)     │ ─────────────────────────────────────────────▶ │ Supabase (EU)            │
│  Compose UI          │                                                │  Postgres + RLS          │
│   ▲ leser kun Room   │ ◀───────────── pull: updated_at > cursor ───── │  Auth (e-post/passord)   │
│  Room (sannhet)      │                                                │  Storage: attachments/   │
│  SyncEngine          │ ── push: upsert dirty rader + bildekø ───────▶ │                          │
│  WorkManager         │                                                └──────────────────────────┘
└──────────────────────┘                     ▲
                                             │ samme skjema + RLS
                              Web (React, trinn 2) · Kundeportal (senere)
```

Prinsipper:
- **Klienten genererer alle UUID-er** (v4), så rader kan opprettes offline og pushes idempotent (upsert).
- **Én sannhet per klient**: Room i appen. UI observerer Room via Flow, og nettverket skriver kun til Room.
- **Serveren eier `updated_at`**, som brukes som synk-cursor. Konfliktløsning bruker en egen `client_updated_at` (se §4).
- **Ingen hard delete fra klienter.** Alt slettes med `deleted_at` (tombstone), slik at slettinger også synkes.

## 2. Datamodell

### 2.1 Felles kolonner (alle synkbare tabeller)

| Kolonne | Type | Merknad |
|---|---|---|
| `id` | `uuid` PK | Generert på klient. Ingen `default` brukt av appen (server-default `gen_random_uuid()` finnes for web/SQL). |
| `org_id` | `uuid` FK → organizations | RLS-nøkkel. Settes av klient, valideres av RLS (`= auth_org_id()`). |
| `created_at` | `timestamptz` | Server-default `now()`. |
| `updated_at` | `timestamptz` | **Settes alltid av trigger** (`clock_timestamp()`). Pull-cursor. |
| `client_updated_at` | `timestamptz` | Tidspunkt for siste endring på enheten. Brukes til last-write-wins. |
| `updated_by` | `uuid` | Settes av trigger til `auth.uid()`. |
| `deleted_at` | `timestamptz null` | Soft delete / tombstone. |

### 2.2 Tabeller

**Organisasjon og brukere**
- `organizations`: `name`, `org_no`, `logo_path` (til rapport senere). Forberedt for flere firma.
- `profiles`: `id` = `auth.users.id`, `org_id`, `full_name`, `email`, `phone`, `role` (`admin` | `tekniker` | `kunde`), `customer_id null` (kun for `kunde`, til kundeportal), `active`.

**Kunde → Bygg → Anlegg**
- `customers`: `name`, `org_no`, `contact_name`, `contact_email`, `contact_phone`, `invoice_address`, `notes`, `external_ref` (til Norik-import).
- `buildings`: `customer_id`, `name`, `address`, `postal_code`, `city`, `gnr_bnr` (valgfri), `notes`, `external_ref`.
- `installations`: `building_id`, `discipline`, `name` (f.eks. «Brannalarm, AutroSafe»), `manufacturer`, `model`, `serial_no`, `location`, `installed_year`, `description`, `external_ref`.

`discipline` er `text` + `CHECK`, ikke Postgres-enum. Det er enklere å utvide via migrasjon og mappe til Room/Kotlin:
`elektro`, `brannalarm`, `nodlys`, `innbrudd`, `adgang`, `termografi`.

**Sjekklister**
- `checklist_templates`: `discipline`, `name`, `description`, `version` (int), `is_active`.
- `checklist_items`: `template_id`, `sort_order`, `section` (overskrift/gruppe), `text`, `regulation_ref` (f.eks. «FEL § 19», «NEK 405-2»), `guidance` (veiledning), `default_deviation_title`, `default_deviation_action` (standard tiltak), `default_severity`, `measurement_type` (`none` | `number` | `text`), `measurement_unit` (MΩ, Ω, lux, °C, s …), `limit_min`, `limit_max` (valgfritt, gir automatisk forslag om avvik).

**Kontroll**
- `inspections`: `installation_id`, `template_id`, `schedule_task_id null`, `title`, `performed_by` (profile), `started_at`, `completed_at`, `status` (`utkast` | `fullfort`), `summary`.
- `inspection_results`: `inspection_id`, `checklist_item_id`, **snapshot** av `item_text`, `regulation_ref`, `section`, `sort_order`, `measurement_unit` (så historiske kontroller ikke endres når malen redigeres), `result` (`null` = ubesvart | `ok` | `avvik` | `ia`), `measured_value numeric`, `measured_text`, `comment`.
  - `UNIQUE (inspection_id, checklist_item_id)`. **Alle resultatrader opprettes samtidig når kontrollen startes**, på enheten som starter den. Da kan ikke to enheter lage hver sin rad for samme punkt.

**Avvik**
- `deviations`: `installation_id` (påkrevd), `inspection_id null`, `inspection_result_id null` (null = frittstående avvik), `number` (løpenummer per org, **tildeles av server-trigger ved insert**, vises som «Ny» til synket), `title`, `description`, `location`, `severity` (1–3), `cost_estimate numeric(12,2)` (NOK), `responsible_profile_id null`, `responsible_text` (f.eks. kundens driftsleder), `due_date`, `status` (`apen` | `utbedret` | `lukket`), `closed_at`, `closed_by`.
- `deviation_actions`: `deviation_id`, `performed_by`, `performed_at`, `comment`, `new_status null` (statusendring knyttet til handlingen). Dette blir historikken på avviket.

**Vedlegg**
- `attachments`: `kind` (`foto` | `ir` | `dokument`), `storage_path`, `mime_type`, `width`, `height`, `size_bytes`, `caption`, `taken_at`, `sort_order`, `pair_id null` (kobler IR-bilde og vanlig foto i termografi)
  + **eksplisitte, nullbare FK-er** i stedet for ren polymorfi: `inspection_result_id`, `deviation_id`, `deviation_action_id`, `installation_id`, `asset_item_id`, med `CHECK (num_nonnulls(...) = 1)`.
  - *Forbedring:* gir ekte referanseintegritet og enkle joins for web og rapport. Polymorf (`owner_table`, `owner_id`) kan ikke ha FK.
  - «Før»-bilder ligger på `deviation_id`, «etter»-bilder på `deviation_action_id` (utbedringen).
  - Storage-sti: `{org_id}/{tabell}/{eier_id}/{attachment_id}.jpg`, f.eks. `…/deviations/<uuid>/<uuid>.jpg`.

**Årshjul**
- `schedule_tasks`: `installation_id`, `title`, `description`, `template_id null`, `interval_months`, `next_due`, `last_done_at`, `assigned_to null`, `active`.
  - Når en kontroll med `schedule_task_id` fullføres, settes `next_due` til forrige forfall + intervall (trigger `ik_advance_schedule`). `last_inspection_id` hindrer at forfallet skrives fram to ganger hvis kontrollen gjenåpnes.

**Fagspesifikke lister (plass i modellen nå, UI senere)**
- `asset_items`: `installation_id`, `kind` (`nodlys` | `detektor` | `dor` | `termopunkt` | …), `sort_order`, `label` (Nr/adresse), `data jsonb`, `status`.
  - Eksempel nødlys: `{"etg":"2","plassering":"Trapp A","lystype":"ledelys","armatur":"…","spenning":"230V","fordeling":"U1","kurs":"12","batteri":"NiMH 2025"}`.
  - JSON-skjema per `kind` valideres i appen/web, ikke i DB (i trinn 1).
  - Senere: `inspection_asset_results` (status per armatur/detektor per kontroll). Kommer i et senere trinn.

### 2.3 ER-diagram

```mermaid
erDiagram
    organizations ||--o{ profiles : har
    organizations ||--o{ customers : har
    customers ||--o{ buildings : eier
    customers |o--o{ profiles : "kunde-bruker (senere)"
    buildings ||--o{ installations : har
    checklist_templates ||--o{ checklist_items : inneholder
    installations ||--o{ inspections : kontrolleres
    checklist_templates ||--o{ inspections : brukes_i
    inspections ||--o{ inspection_results : har
    checklist_items ||--o{ inspection_results : besvares
    installations ||--o{ deviations : har
    inspections |o--o{ deviations : avdekker
    inspection_results |o--o{ deviations : fra_punkt
    deviations ||--o{ deviation_actions : utbedres
    profiles |o--o{ deviations : ansvarlig
    installations ||--o{ schedule_tasks : arshjul
    schedule_tasks |o--o{ inspections : utfores_som
    installations ||--o{ asset_items : fagliste
    inspection_results |o--o{ attachments : bilder
    deviations |o--o{ attachments : "bilder før"
    deviation_actions |o--o{ attachments : "bilder etter"
    installations |o--o{ attachments : dokumenter
    asset_items |o--o{ attachments : "IR/foto"
```

## 3. Tilgang (RLS)

Hjelpefunksjoner (`security definer`, `stable`): `auth_org_id()`, `auth_role()`, `auth_customer_id()`.

| Tabell | admin | tekniker | kunde (forberedt, deaktivert) |
|---|---|---|---|
| organizations | les/endre egen | les | – |
| profiles | alt i org | les alle, endre egen (ikke rolle) | – |
| customers, buildings, installations | alt | les, opprett, endre · **ikke slette** | (senere: les egne via `customer_id`) |
| checklist_templates / items | alt | **kun les** | – |
| inspections, inspection_results | alt | les, opprett, endre | (senere: les fullførte) |
| deviations, deviation_actions | alt | les, opprett, endre (inkl. lukke) | (senere: les egne) |
| attachments | alt | les, opprett, endre | (senere) |
| schedule_tasks | alt | les, opprett, endre | – |
| asset_items | alt | les, opprett, endre | – |

- Alle policyer krever `org_id = auth_org_id()` i både `USING` og `WITH CHECK`.
- «Slett» betyr i praksis å sette `deleted_at`. RLS kan ikke sammenligne gammel og ny verdi, så en `BEFORE UPDATE`-trigger stopper tekniker fra å sette `deleted_at` på kunder, bygg, anlegg og maler.
- Kunde-policyer legges inn som kommenterte maler, så strukturen er klar.
- **Storage**: bucket `attachments` (privat). Policyer krever `(storage.foldername(name))[1] = auth_org_id()::text` og rolle `admin`/`tekniker`. Ingen sletting for tekniker.
- **Brukeroppsett trinn 1**: Admin oppretter brukere i Supabase-dashboardet. En trigger på `auth.users` lager profil, og org og rolle settes via SQL eller dashboard (beskrives i README). Invitasjonsflyt kommer med webdelen.

## 4. Offline-synk

### 4.1 Lokalt (Room)
Hver synkbar entitet speiler servertabellen og har i tillegg:
- `dirty: Boolean`: lokal endring som ikke er bekreftet av server.
- `localVersion: Long`: økes ved hver lokal endring.
- `serverUpdatedAt: Instant?`: siste kjente `updated_at` fra server.

Egne tabeller:
- `sync_state(table_name, last_pulled_at)`: pull-cursor per tabell (servertid, ikke enhetstid).
- `sync_conflicts(id, table_name, row_id, local_json, server_json, resolution, at)`: konfliktlogg (vises i Synkstatus).
- `sync_log(…)`: siste kjøringer og feil.
- `attachment_uploads(attachment_id, local_path, state, attempts, next_attempt_at, last_error)`: bildekø.

Alle skrivinger går gjennom repositories som i én Room-transaksjon setter `dirty = true`, `localVersion++` og `clientUpdatedAt = now()`.

### 4.2 Push
1. Tabeller pushes i FK-rekkefølge: customers → buildings → installations → templates → items → inspections → inspection_results → deviations → deviation_actions → schedule_tasks → asset_items → attachments (metadata).
2. Per tabell hentes dirty rader i batcher (f.eks. 200), og versjonen de har (`localVersion`) huskes.
3. Batchen sendes som `upsert` (`on conflict (id) do update`) med `Prefer: return=representation`.
4. **LWW på server**: en `BEFORE UPDATE`-trigger hopper over oppdateringen (`RETURN NULL`) hvis `NEW.client_updated_at < OLD.client_updated_at`. Raden mangler da i svaret.
5. For hver rad i svaret: hvis lokal `localVersion` fortsatt er lik den sendte, settes `dirty = false` og `serverUpdatedAt` oppdateres. Hvis brukeren har endret raden mens push pågikk, forblir den dirty og pushes på nytt neste runde. *Dette håndterer kappløpet mellom redigering og synk.*
6. Rader som mangler i svaret er avvist som eldre. Klienten henter serverraden, overskriver lokalt og logger konflikten («server vant»).
7. Feiler en forelder (f.eks. FK- eller RLS-feil), stoppes push for avhengige tabeller i denne runden. Raden logges med feilmelding og forsøkes igjen senere.

### 4.3 Pull
1. Per tabell: `select * where updated_at >= cursor − 2 min order by updated_at, id limit 500`, med sidevis henting.
   - Overlappen på 2 min dekker transaksjoner som committes «bakover i tid» (`updated_at` settes ved skriving, ikke ved commit). Upsert er idempotent, så duplikater er ufarlige.
2. For hver rad:
   - Lokal rad finnes ikke eller er ikke dirty: skriv serverversjonen.
   - Lokal rad er dirty: sammenlign `client_updated_at`. Er serveren nyere, vinner server og konflikten logges. Ellers beholdes den lokale raden, som pushes senere. Konflikten logges i begge tilfeller.
3. Cursor (= høyeste `updated_at` i batchen) lagres **i samme Room-transaksjon** som radene.
4. Rekkefølge per runde: **push først, så pull**, slik at egne endringer er på server før vi henter.
5. Rader med `deleted_at` lagres som tombstones lokalt og filtreres bort i UI-spørringer.
6. Trinn 1 synker hele organisasjonens data. Det er få kunder, så det er OK. Begrensning per tekniker kan komme senere.

### 4.4 Bilder
1. Fra kamera går bildet til `filesDir/attachments/{id}.jpg`. Det komprimeres med en gang: lengste side ≤ 2000 px, JPEG 80 %, EXIF-rotasjon brukes og GPS fjernes. Deretter opprettes `attachments`-rad og kø-rad (`state = PENDING`) i samme transaksjon.
2. Opplasting går til deterministisk sti med `upsert = true`, så den er idempotent og trygg å gjenta etter kræsj.
3. **Fil før metadata**: `attachments`-raden pushes først når filen er bekreftet lastet opp. Andre klienter ser derfor aldri et vedlegg uten fil.
4. Retry med eksponentiell backoff (30 s → maks 1 t). Etter 10 forsøk settes `FAILED`, som vises i Synkstatus med «Prøv igjen».
5. Bilder fra andre enheter (`fileState = REMOTE_ONLY`) lastes ned automatisk på slutten av hver synkrunde, slik at de kan ses offline. Nedlastingen har samme backoff som opplastingen.

### 4.5 Kjøring og robusthet
- **Synk skjer kun manuelt** («Synkroniser nå» på Synkstatus).
  - Knappen legger én unik `OneTimeWorkRequest` i WorkManager (`KEEP`), slik at runden fullføres selv om brukeren forlater skjermen.
  - Jobben har ingen nettkrav og ingen automatiske nye forsøk. Uten nett feiler runden straks, Synkstatus viser «ingen nett», og brukeren må trykke igjen.
  - Det finnes ingen periodisk synk og ingen synk etter lokale endringer. Ved oppstart fjernes eventuelle automatiske jobber fra eldre versjoner.
  - En `Mutex` i `SyncEngine` hindrer parallelle runder. Motoren pusher på nytt i samme runde hvis noe ble endret underveis.
- **Appen kan drepes når som helst.** Ingenting markeres ferdig før serveren har bekreftet det. Cursor og rader lagres atomisk. Push er idempotent (upsert på klient-UUID) og opplasting er idempotent (fast sti). Verste fall er at noe sendes én gang til.
- Auth offline: sesjonen lagres av supabase-kt i appens private lagring (SharedPreferences). Kryptering med Android Keystore er et mulig senere tiltak. Feiler token-refresh på grunn av manglende nett, kan appen fortsatt brukes lokalt. Ved 401 etter refresh vises «Logg inn på nytt», og lokale data beholdes.
- Utlogging: advarsel hvis det finnes ventende endringer. Lokal database tømmes ved bytte av bruker.

### 4.6 Låsing av avvik etter synk

Målet er at et avvik ikke skal kunne endres i appen og på web samtidig.

- **I appen:** Et avvik er låst når `updatedAt != null`, altså når serveren har bekreftet raden. `updatedAt` settes bare fra serveren, aldri ved lokale endringer.
  - Før første synk kan alle felt og bilder endres fritt.
  - Etter første synk er skjemaet skrivebeskyttet, og «Lagre» og «Ta bilde (før)» skjules. `DeviationRepository.save` avviser også endringen.
  - «Registrer utbedring» er fortsatt tilgjengelig. Den lager en ny `deviation_actions`-rad med kommentar og etterbilder, og kan endre status. Statusendringen bygger på lagret versjon av avviket, så øvrige felt sendes uendret.
  - Synkede vedlegg kan ikke slettes fra appen.
- **På serveren (forsvar i dybden):** Appen sender headeren `x-ik-client: android`. Triggeren `ik_15_deviation_lock_from_app` gjør at en oppdatering av et *eksisterende* avvik fra appen bare kan endre `status`, `closed_at` og `closed_by`. Alle andre felt beholder lagret verdi. Nye avvik fra appen opprettes som normalt.
- **Konflikt på status:** Raden har last-write-wins. Endrer appen status offline kl. 10, og web endrer avviket kl. 10:30, forkastes appens statusendring ved synk kl. 11 og logges som konflikt («serverens versjon beholdt»). Utbedringsraden med kommentar og bilder lagres likevel.
- **Begrensning:** Headeren kan i prinsipp utelates av en klient som bruker API-et direkte. Låsen er en arbeidsflytregel, ikke en sikkerhetsgrense, og tilgang styres fortsatt av RLS.

### 4.7 Testbarhet
`SyncEngine` ligger i modulen `android/sync-core`. Den er ren Kotlin mot grensesnittene `RemoteSource` og `LocalStore`, så den kan testes med fakes uten Android eller nett. Fake-serveren oppfører seg som Postgres-triggerne. Enhetstestene (`SyncEngineTest`, `AttachmentTransferTest`) dekker:
- endring under push
- server nyere eller eldre (konflikt)
- avbrudd midt i batch og gjenopptak
- cursor-overlapp og duplikater
- FK-rekkefølge og stopp ved feil i forelder
- tombstones
- bildekø med backoff og maks forsøk
- metadata pushes ikke før filen er lastet opp
- avviste rader (RLS/FK) isoleres én og én, slik at resten av batchen går gjennom
- bekreftelse som går tapt etter commit gir en idempotent ny push uten konflikt

Server-siden testes i `supabase/tests/rls_and_sync_test.sql`. Testene dekker RLS per rolle og org, LWW-triggeren, klemming av klokke, løpenummer, årshjul og storage-policyer.

## 5. App-struktur (Android og iPhone)

Appkoden er felles for Android og iPhone (Kotlin Multiplatform + Compose Multiplatform).
Bare det som må snakke med telefonens system, er skrevet per plattform.

```
android/sync-core/       synkmotor, bildekø, vedleggsmodell (ren Kotlin, enhetstester på JVM)
android/shared/
  src/commonMain/        felles for begge telefoner
    data/local/          Room 2.7: entities, DAO-er, database (tx/clearAll), RoomLocalStore
    data/remote/         supabase-kt: RemoteSource og fillagring
    data/repo/           repositories (eneste skrivevei → dirty-merking), innlogging
    sync/                SyncRunner, vedleggsfiler (okio), vedleggskø, synkstatus
    ui/                  alle skjermer, navigasjon, tema (Compose Multiplatform)
    di/SharedModule.kt   Koin-oppsett (erstatter Hilt)
    platform/            grensesnitt plattformene fyller ut: AppConfig, ImageProcessor, SyncScheduler
  src/androidMain/       Android: database, innstillinger, bildekomprimering, kamera/galleri
  src/iosMain/           iPhone: database (medfølgende SQLite), innstillinger, UIKit-bilder,
                         kamera/galleri (UIImagePickerController), MainViewController
android/app/             Android-skallet: Application (startKoin), MainActivity, WorkManager, krasjlogg
```

- **Database:** Samme databasefil og skjema som før flyttingen, så data på telefonen beholdes ved oppdatering. Android bruker sin innebygde SQLite, og iPhone bruker den medfølgende (`BundledSQLiteDriver`).
- **Transaksjoner:** `db.tx { }` (useWriterConnection + immediateTransaction) erstatter Android-spesifikke `withTransaction`.
- **ViewModels:** Rute-argumentene (id osv.) gis som `NavArgs` via `koinViewModel { parametersOf(...) }`.
- **Synk:** Synk er manuell på begge telefoner. Android kjører den via WorkManager. iPhone kjører den i appens prosess; fullføring i bakgrunnen kommer i milepæl 3.
- **Låste avvik:** Serveren låser synkede avvik både for `x-ik-client: android` og `x-ik-client: ios` (migrasjon 12).
- **iPhone-bygg:** `ios-shared.yml` kompilerer den felles koden for iPhone og lager `Shared.framework` på en Mac hos GitHub.

- Kamera: system-kamera via `ActivityResultContracts.TakePicture` i trinn 1, som er enklest og robust. CameraX kan komme senere ved behov.
- Supabase URL og anon key leses fra `local.properties` til `BuildConfig`. De sjekkes ikke inn i git.

## 6. Nettside (trinn 2)

- **Teknologi:** React 18, Vite, TypeScript, Mantine 7, TanStack Query og supabase-js. Siden publiseres statisk på GitHub Pages (`HashRouter`, så den trenger ikke serveroppsett).
- **Data:** Nettsiden snakker direkte med Supabase gjennom de samme RLS-reglene som appen. Den har ingen egen backend.
  - Skriving følger samme regler som appen: id genereres i klienten, `client_updated_at` settes ved hver endring (LWW), og sletting skjer med `deleted_at`.
  - Hvis en endring forkastes av LWW-triggeren, får brukeren beskjed om å laste siden på nytt.
- **Avvik:** Nettsiden sender ikke `x-ik-client: android`, og kan derfor endre alle felt på låste avvik. Dette er stedet der avvik behandles etter synk.
  - En utbedring lager en `deviation_actions`-rad med eventuell statusendring og etterbilder.
  - Bilder lastes opp fra PC og komprimeres i nettleseren (≤ 2000 px, JPEG 80 %).
- **Maler:** Admin kan opprette, kopiere, aktivere/deaktivere og slette maler, og redigere, sortere og slette punkter.
  - Versjonsnummeret økes når punktene endres.
  - Startede kontroller påvirkes ikke, fordi de har en kopi av punktene (`inspection_results`).
- **Brukere:** Opprettelse av brukere og passordbytte går gjennom Edge Function `admin-users`. Den sjekker at kalleren er aktiv admin og bruker service role-nøkkelen på serveren. Brukeren opprettes i adminens organisasjon via `app_metadata`. Rolle, navn og aktiv-status endres direkte i `profiles` (RLS og `ik_guard_profile`).
- **Bilder:** Bilder vises med signerte URL-er fra den private bucketen, gyldige i 1 time.

### 6.1 Kontrollrapport (PDF) – som i Norik

PDF-en lages i nettleseren med `@react-pdf/renderer` (lastes først ved bruk) og DejaVu Sans, som dekker æøå og Ω, ≥, ≤, °, Δ.
Knappen **Last ned rapport (PDF)** ligger på kontrollsiden. PDF-en lastes bare ned og arkiveres ikke.

Oppbygging (avklart med Øystein, etter Norik-rapport):

1. **Forside:**
   - forsidebilde av **bygget** (vedlegg `kind = forside` på bygget; det nyeste brukes)
   - type kontroll, kunde og bygg
   - kontrollør med sertifikat, telefon og e-post
   - kontrollnummer og logo
2. **Opplysninger:** oppdragsgiver, kontrollobjekt, kontrollforetak, kontrollør, kontroll (type, nr, dato, referansenivå) og sammendrag (formål, konklusjon, tilstand, kommentar), pluss kontrollerklæring.
   - **Tomme felt utelates.**
   - Anleggsinformasjon er et eget vedlegg (trinn B), ikke en del av opplysningssiden.
3. **Oversikt:**
   - Avvik per kolonne: Haster (3), Må utbedres (2), Bør utbedres (1) og **Annet**. Annet = ikke gradert + observasjoner + anbefalinger.
   - Lukket og åpne avvik.
   - Antall OK/Avvik/IA i sjekklisten.
4. **Avvik – ett per side**, med status, frist, ansvarlig, kostnad, sjekkpunktet avviket kom fra, tiltak, bilder og utbedringer. Etter avvikene fra kontrollen følger åpne avvik fra tidligere kontroller.
5. **Sjekkliste:** alle punkter med måling (og krav), kommentar, status og «Avvik id».

Topptekst med seksjonstittel og logo, og bunntekst med tidspunkt og sidetall. Er kontrollen ikke fullført, står «UTKAST» på skrå over sidene.

### 6.2 Planlegging av kontroller

Kontroller planlegges på nettsiden, enten fra fanen **Kontroller** eller fra **Ny kontroll** på anlegget.
- **Ny kontroll:** Kontrollen opprettes med `status = planlagt`, sammen med alle sjekkpunktene (øyeblikksbilde av malen).
- **Felt:** mal, tittel, kontrollmåned/-år, dato, «utføres av», ansvarlig, observatør, timeestimat, egenkontroll, kommentar til tekniker, kontrollerklæring og eventuell årshjuloppgave.
- **Kontrollnummer og Id (som i Norik):** **Kontrollnummer** = ÅÅMM for kontrollmåneden (2611 = november 2026), regnet ut fra planlagt måned/år, eller ellers fra dato. **Id** = unikt løpenummer satt av serveren (`inspections.number`, `ik_assign_number('inspection')`).
- **I appen:** Teknikeren ser kontrollen i appen etter synk og trykker **Start kontroll**. Da blir status `utkast` og `started_at` settes.

### 6.3 Avvikskategorier

`deviations.kind` er `avvik`, `observasjon` eller `anbefaling`. `severity` gjelder bare avvik: 3 = haster, 2 = må utbedres, 1 = bør utbedres, og `null` = «Annet» (ikke gradert).
- I app og på nettside velges dette som ett felt, **Kategori**.
- Oversikten (nettsiden og PDF-en) slår observasjoner og anbefalinger sammen med «Annet».

### 6.4 Vedlegg på kontroller (trinn B)

Vedlegg tilsvarer «Vedlegg» i Norik. De er skjemaer og lister som følger en kontroll.

- **Maler** (`form_templates`, kun admin, under **Maler → Vedlegg**) finnes i tre typer:
  - **Skjema** (`fields`): felt med verdier, f.eks. Anleggsinformasjon og Brannalarmsentral.
  - **Tabell** (`table`): kolonner, og rader med status OK/Avvik/IA, f.eks. Detektorliste, Nødlysliste og Utstyr.
  - **Sjekkliste** (`checklist`): spørsmål med Ja/Nei og kommentar, f.eks. Brannøvelse.

  Hver mal har fag (tom = alle) og et valg om at den **legges til automatisk**. Startmaler legges inn av migrasjon 10, og for nye organisasjoner av en trigger. Felttypene er tekst, lang tekst, tall, dato, valgliste og Ja/Nei.
- **Vedlegg på kontrollen** (`inspection_forms`) har en kopi av malens `definition` (øyeblikksbilde) og `data`.
  - Når en kontroll planlegges, **kopieres vedleggene fra forrige kontroll på anlegget**. Verdier og rader beholdes, mens radstatus og svar nullstilles. Uten en tidligere kontroll legges malene merket «automatisk» for faget til.
  - Knappen «Kopier fra forrige kontroll» finnes også på kontrollsiden.
- **Avvik fra rad:** Knappen «Avvik» på en tabellrad setter raden til Avvik og oppretter et avvik med `deviations.form_id/form_row_id`.
  - Avviket viser radens verdier, både på nettsiden og på avvikssiden i rapporten (som i Norik).
  - Rapporttabellen viser «Avvik <id>» i statuskolonnen.
- **Last opp fil:** PDF-er og bilder lagres som `attachments` (`kind = dokument`, `inspection_id`). Bilder vises på siden «Dokumenter» i rapporten, og PDF-er flettes inn bakerst med `pdf-lib`.
- **I rapporten:** Vedleggene kommer etter sjekklisten. Tomme vedlegg utelates, og tabeller med mer enn 6 kolonner skrives ut liggende.
- **Appen (trinn C)** synker `form_templates` (kun lesing) og `inspection_forms`, og vedlegg fylles ut i felt.
  - **Tabeller** vises som kort med raske OK/Avvik/IA-knapper, søk og filteret «kun ikke kontrollert».
  - **Rader** kan få bilder: foto og **IR-bilde**, med kamera eller fra galleriet (f.eks. fra termografikamera). Rader kan også få avvik.
  - **Kontroller som startes i appen** får vedlegg etter samme regel som på nettsiden. Det er kopi fra forrige kontroll, ellers malene merket «automatisk».
  - **Bilder per rad** lagres som `attachments.inspection_form_id/form_row_id` (`kind = foto | ir`). Rapporten viser dem under tabellen, med IR først.
  - **Samtidig utfylling:** Vedlegget lagres som én rad med last-write-wins. Fyller noen ut samme vedlegg i appen og på nettsiden samtidig, vinner den siste endringen, og den andre logges som konflikt.

## 7. Videre trinn
1. ~~**Web**~~ – levert i trinn 2 (se §6).
2. ~~**Rapport-PDF**~~ – levert (se §6.1–6.3).
3. ~~**Trinn B og C – vedlegg på nettside og i app**~~ – levert (§6.4).
3. **Årshjul-varsler**: `pg_cron` og Edge Function, med e-post/push ved forfall.
4. **Fagspesifikke lister**: UI for `asset_items` per `kind` og `inspection_asset_results`.
5. **Import fra Norik-eksport**: skript som mapper til tabellene via `external_ref`, slik at import kan kjøres på nytt.
6. **Kundeportal**: `kunde`-rolle med policyer på `auth_customer_id()`, med lesetilgang til egne anlegg, fullførte kontroller og avvik.

## 7. Norik-lik app, målinger og ordre (migrasjon 13, database v4)

- **Startskjerm:** Fanene «Kontroller» og «Tiltak».
  - **Kontroller:** mine ikke-fullførte kontroller, gruppert per kunde. Kontrollen er «min» når jeg er utførende, ansvarlig eller observatør. Hver kontroll vises med forsidebilde, kontrollnummer, prosent ferdig, måned og antall avvik.
  - **Tiltak:** mine ordre og åpne avvik jeg har registrert.
  - **Bunnlinjen:** synk, «…»-meny og søk.
- **Kontrollside:**
  - Mørk topplinje med sted (forsidebilde, kunde/bygg, fag/anlegg).
  - Fanene Sjekkliste, Vedlegg og Målinger.
  - Fremdriften vises som «Besvart x / y», med tellere for avvik, observasjoner, anbefalinger og målinger.
  - Grupperte sjekkpunkter med runde statusknapper. Trykk på knappen gir OK; trykk på gruppeknappen eller den doble haken setter alle ubesvarte til OK.
- **Sjekkpunktside:** «12 / 19» med piler, svarene OK/Avvik/IA/Ikke kontrollert, kommentar, bilder, og fanene «Tiltak» og «Målinger». «…»-menyen har nytt avvik/anbefaling/observasjon, ny måling, «Importer fra sjekkpunkt», «Ikke aktuelt» og «Ikke kontrollert».
- **Målinger:** Tabellen `inspection_measurements` har element, type, enhet, resultat og min/maks som tekst. En måling kan høre til et sjekkpunkt eller være generell. Målingene vises på kontrollsiden på nettet og i rapporten.
- **Ikke kontrollert:** `inspection_results.result = 'ik'`.
- **Ordre:** `work_orders` med utførende. Avvik merkes og legges i ordren på nettsiden («Opprett ordre»), som setter `deviations.work_order_id`.
  - Den utførende lukker avvik med en utbedring (kommentar, bilder) og lukker ordren med kommentar, i appen eller på nettet.
  - `deviations.created_by` settes av serveren.
- **Rollen «utbedrer»:**
  - Ser bare egne ordre med tilhørende avvik, handlinger, bilder og kunde/bygg/anlegg (RLS med security definer-funksjoner).
  - Kan bare endre status på avvik og lukke/gjenåpne ordren.
  - Har ikke tilgang til nettsiden.
  - Bilder kan lastes opp i mappen til en handling som ikke er synket ennå.
  - Når et avvik legges i en ordre, «berøres» rader slik at utførende henter dem ved neste synk.
- **Appen etter oppdatering:** Etter oppdatering til database v4 hentes `inspections` og `deviations` på nytt én gang, slik at de nye kolonnene fylles.

## 8. Mobilappen som PWA (erstatter Android-/iPhone-appen)

Mobilappen er nå en del av nettsiden: adressen `…/Internkontroll/#/m`, lagt på hjemskjermen. Én kodebase (React) for nett og mobil. Oppdateringer kommer automatisk: GitHub Pages publiserer, service workeren laster ned ny versjon, og appen viser «Ny versjon – Oppdater».

- **Virker uten nett:**
  - Service workeren (vite-plugin-pwa/workbox) cacher hele appen.
  - Innloggingen leses fra nettleserens lagring, uten nettverkskall.
  - Alle data ligger i IndexedDB (Dexie, `web/src/offline/localdb.ts`). Tabellene speiler Supabase 1:1. Lokale felt starter med `_`: `_dirty`, `_v`, `_err`, og for vedlegg `_file`, `_attempts`, `_next`, `_terr`. Bildene ligger som Blob i tabellen `files`.
- **Synk:** Synkmotoren (`web/src/offline/engine.ts`) er en direkte port av Kotlin-motoren, med samme regler:
  - Filer lastes opp før metadata.
  - Push skjer i FK-rekkefølge, og rader avvist av LWW hentes på nytt (serveren vinner, konflikten logges).
  - `_v` beskytter mot endringer gjort mens push pågår.
  - En avvist rad isoleres uten å stoppe resten.
  - Pull går sidevis med 2 minutters overlapp, og cursor skrives i samme transaksjon som radene.
  - Backoff ved opplasting: 30 s til 1 t, maks 10 forsøk.
  - Synk skjer kun manuelt. Testene ligger i `web/src/offline/__tests__`, med fake-indexeddb.
- **Låste avvik:** Mobilappen sender `x-ik-client: pwa`, og serveren låser synkede avvik (migrasjon 14).
- **Skrivevei:** `web/src/offline/repo.ts` har samme forretningsregler som Android-appen. Det gjelder:
  - start av kontroll (sjekkpunkter og vedlegg)
  - planlagt kontroll, fullfør og gjenåpne
  - svar og «alle ubesvarte OK»
  - avvik fra sjekkpunkt og fra rad i vedlegg
  - lås etter synk
  - utbedring med status og bilder
  - målinger og «importer fra sjekkpunkt»
  - ordre
  - bilder: komprimert lokalt (≤ 2000 px, JPEG 80 %) og lagt i kø
- **Skjermer** (`web/src/mobile`): Norik-oppsettet fra Android-appen, med hjem (Kontroller/Tiltak), kontroll, sjekkpunkt, måling, detaljer, avvik, ordre, vedlegg, kunder/bygg/anlegg og synkstatus.
- **Ny bruker på enheten:** lokale data tømmes, som i appen. Ved utlogging beholdes dataene.
- **Lagring:** Appen ber om varig lagring (`navigator.storage.persist`). Synkstatus viser bruk og om varig lagring er på. Data som ikke er synket, går tapt hvis noen sletter nettleserdata manuelt.
- **Android-appen** fungerer fortsatt, men utvikles ikke videre når PWA-en er tatt i bruk. iPhone-appen (milepæl 3) blir ikke laget.
