# Reddersnet backend — Fase 1 t/m 9

NestJS + Prisma + PostgreSQL backend. Fase 1 bevat het volledige datamodel en de auth-module (registratie voor redder/zwembad + login + RBAC). Fase 2 voegt brevetbeheer toe (upload naar privé Cloudflare R2-opslag + statuslogica). Fase 3 voegt het admin-verificatiedashboard toe. Fase 4 voegt beschikbaarheid en actiestraal toe (redder-instellingen). Fase 5 voegt oproep plaatsen + de matching-engine toe — de kernregel van het systeem. Fase 6 voegt oproep ontvangen/accepteren/weigeren toe, met eerste-komt-eerst-maalt-logica. Fase 7 voegt het bevestigingsscherm en annuleren/heropenen toe. Fase 8 voegt de zwembad-kant van de bevestiging toe — hiermee is de volledige backend uit het brondocument (fases 1-8) afgerond. Fase 9 vervangt de gestubde pushmeldingen door echte verzending via de Expo Push-dienst (FCM/APNs).

## Lokale setup

Vereisten: Node.js LTS, PostgreSQL (lokaal geïnstalleerd en draaiend).

1. Maak de app-database en -rol aan (eenmalig, als `postgres` superuser):
   ```sql
   CREATE USER reddersnet_app WITH PASSWORD 'reddersnet_local_dev';
   ALTER USER reddersnet_app CREATEDB;
   CREATE DATABASE reddersnet_dev OWNER reddersnet_app;
   CREATE DATABASE reddersnet_test OWNER reddersnet_app;
   GRANT ALL PRIVILEGES ON DATABASE reddersnet_dev TO reddersnet_app;
   GRANT ALL PRIVILEGES ON DATABASE reddersnet_test TO reddersnet_app;
   ```
   (`CREATEDB` is nodig omdat Prisma Migrate tijdelijk een shadow database aanmaakt.)

   Lokale superuser-wachtwoord (winget-installatie): `postgres`.

2. Kopieer `.env.example` naar `.env` en pas `JWT_SECRET` aan naar een eigen willekeurige string. `.env` en `.env.test` bestaan al lokaal en zijn gitignored. Vul ook `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` en `R2_BUCKET_NAME` in met je Cloudflare R2-gegevens (zie hieronder) — zonder deze werkt alleen de auth-module, niet de brevet-upload.

3. Installeer dependencies:
   ```
   npm install
   ```

4. Migraties toepassen:
   ```
   npx prisma migrate dev
   ```

5. Server starten:
   ```
   npm run start:dev
   ```

## Tests

```
npm run test        # unit tests
npm run test:e2e    # e2e tests (reset + migreert reddersnet_test automatisch)
```

## Endpoints (Fase 1)

- `POST /auth/register/lifeguard` — `email, wachtwoord, naam, telefoon, woonplaats`
- `POST /auth/register/pool` — `email, wachtwoord, naam, telefoon, zwembad_naam, adres, max_diepte_m, oppervlakte_m2`
- `POST /auth/login` — `email, wachtwoord`
- `GET /users/me` — vereist JWT
- `GET /users/me/lifeguard-profile` — vereist JWT + rol `lifeguard`
- `PATCH /users/me/lifeguard-profile` — vereist JWT + rol `lifeguard`. Body (beide optioneel, partial update): `actiestraal_km` (1–100, **afwijkend van de 1–30 uit het brondocument, bewust verruimd op verzoek**), `beschikbare_dagen` (array van `ma`..`zo`)
- `DELETE /users/me` — vereist JWT, verwijdert account + gekoppelde data (GDPR), inclusief brevet-bestanden in R2

Adressen worden server-side omgezet naar lat/lng via OpenStreetMap Nominatim (gratis, geen API-key).

## Endpoints (Fase 2)

- `POST /brevetten` — vereist JWT + rol `lifeguard`. Multipart/form-data: `type` (`hoger_redder`/`basisredder`), `vervaldatum` (ISO-datum), `bestand` (jpg/png/pdf, max 10MB). Status start op `in_behandeling`.
- `GET /brevetten/me` — vereist JWT + rol `lifeguard`. Lijst eigen brevetten, elk met een berekende `weergave_status` (`geldig` | `bijna_verlopen` | `verlopen` | `in_behandeling` | `afgekeurd`) — groen/geel/rood-logica zoals in het document, hier al server-side berekend zodat de latere mobiele UI dit gewoon kan tonen.
- `GET /brevetten/:id/download-url` — vereist JWT. Enkel de eigenaar-redder of een admin krijgt een kortlevende (5 min) signed URL naar het bestand — nooit een publieke URL.

Brevet-bestanden staan in een privé Cloudflare R2-bucket (S3-compatible API via `@aws-sdk/client-s3`), nooit publiek toegankelijk.

### Cloudflare R2 setup

1. [dash.cloudflare.com](https://dash.cloudflare.com) → **R2 Object Storage** → bucket aanmaken (bv. `reddersnet-brevetten`).
2. **R2 → Manage API Tokens** → **Create API Token** met **Object Read & Write**, liefst beperkt tot die ene bucket.
3. Vul `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` in `.env` in.

## Admin & dashboard (Fase 3)

Admin-accounts registreren zichzelf niet — ze worden aangemaakt via een script:
```
ADMIN_EMAIL=admin@reddersnet.be ADMIN_PASSWORD=changeme123 npm run admin:create
```
(idempotent — opnieuw draaien met hetzelfde e-mailadres werkt de bestaande admin bij).

- `GET /admin/brevetten?status=in_behandeling` — vereist JWT + rol `admin`. Lijst brevetten (optioneel gefilterd op status) met contactgegevens van de redder.
- `PATCH /admin/brevetten/:id/status` — vereist JWT + rol `admin`. Body `{ "status": "geverifieerd" | "afgekeurd" }`. Zet `geverifieerd_door`/`geverifieerd_op`.
- `GET /dashboard` — eenvoudige, niet-mobiele beveiligde webpagina (vanilla HTML/JS, geen build-stap) waar een admin inlogt en openstaande brevetten goed- of afkeurt. De pagina zelf is publiek bereikbaar, maar alle data komt via de bovenstaande JWT+RBAC-beveiligde endpoints — er is geen dataverlies zonder geldig admintoken.

## Buiten scope voor Fase 3

Beschikbaarheid/actiestraal-UI, oproepen plaatsen/ontvangen, matching-engine, pushmeldingen, bevestigingsflows, mobiele app. Zie het plan-document voor de volledige roadmap.

## Buiten scope voor Fase 4

Oproepen plaatsen/ontvangen, matching-engine, pushmeldingen, bevestigingsflows, mobiele app.

## Oproepen & matching-engine (Fase 5)

- `POST /callouts` — vereist JWT + rol `pool`. Body: `reden` (`tekort`/`ziekte`/`drukte`/`anders`), `aantal_redders_nodig`, `vereist_brevet_type` (optioneel — automatisch voorgesteld op basis van `max_diepte_m`/`oppervlakte_m2` van het zwembad: `basisredder` volstaat enkel tot 1,40m diep en 200m², anders `hoger_redder`; het zwembad kan dit overschrijven), `start_tijd`, `eind_tijd` (ISO-datums, eindtijd moet na starttijd liggen), `vergoeding`.
  Bij aanmaken zoekt de backend meteen alle redders die: (1) een geverifieerd, niet-verloren brevet hebben van het vereiste type of hoger (`hoger_redder` voldoet altijd ook voor een `basisredder`-vereiste), (2) beschikbaar zijn op de weekdag van `start_tijd`, en (3) zich binnen hun eigen ingestelde actiestraal van het zwembad bevinden (haversine-afstand). Voor elke match wordt een `CallOutResponse` (status `uitgenodigd`) aangemaakt en een (voorlopig gestubde) pushmelding verstuurd. De response bevat `redders_uitgenodigd` zodat het zwembad meteen ziet hoeveel redders bereikt zijn.

Matching-logica leeft in `src/callouts/matching.service.ts` + pure, apart geteste hulpfuncties in `src/callouts/util/` (haversine-afstand, weekdag-uit-datum, brevet-geldigheidscheck, brevettype-suggestie).

Pushmeldingen (`src/notifications/notification.service.ts`) zijn voorlopig een stub die enkel logt — echte Firebase Cloud Messaging-levering vereist een device-token per redder, wat pas zinvol is zodra de mobiele app bestaat en zich kan registreren. De service is bewust als vervangbare abstractie opgezet zodat callers niet moeten wijzigen wanneer FCM later wordt aangesloten.

## Buiten scope voor Fase 5

Oproep ontvangen/accepteren door de redder (lijst binnen bereik, eerste-komt-eerst-maalt), bevestigingsscherm + annuleren/heropenen, bevestiging aan het zwembad, echte pushmeldingen, mobiele app.

## Oproep ontvangen & accepteren (Fase 6)

- `GET /callouts/me` — vereist JWT + rol `lifeguard`. Lijst van openstaande oproepen waarvoor de redder werd uitgenodigd (`status: uitgenodigd` en de oproep zelf nog `open`), gesorteerd op afstand. Elk item toont `zwembad` (naam), `afstand_km`, `start_tijd`/`eind_tijd`, `reden`, `vereist_brevet_type` — bewust géén adres/contactpersoon/vergoeding, die komen pas na acceptatie (Fase 7).
- `POST /callouts/:id/accept` — vereist JWT + rol `lifeguard`. **Eerste-komt-eerst-maalt**: een atomaire conditionele update (`UPDATE callouts SET status='bevestigd' WHERE status='open'`) garandeert dat bij gelijktijdige acceptatie door meerdere redders er precies één wint — de rest krijgt een nette `409 Conflict` ("shift al ingevuld"). De andere uitgenodigde redders behouden hun `uitgenodigd`-status (ze hebben niet geweigerd, ze waren gewoon te laat) en krijgen een melding. Het zwembad krijgt een melding met de naam van de accepterende redder.
- `POST /callouts/:id/decline` — vereist JWT + rol `lifeguard`. Zet de uitnodiging op `geweigerd`; een latere acceptatiepoging op dezelfde oproep geeft dan een duidelijke `409`.

De first-accept-wins-logica is met een echte concurrency-e2e-test geverifieerd: twee redders vuren tegelijk een accept-request af op dezelfde oproep, en precies één krijgt `201`, de ander `409` — reproduceerbaar over meerdere testruns.

## Buiten scope voor Fase 6

Bevestigingsscherm met adres/contactpersoon/vergoeding, annuleren + automatisch heropenen en herverdelen, bevestiging aan het zwembad met naam/telefoon van de redder, echte pushmeldingen, mobiele app.

## Bevestigingsscherm & annuleren (Fase 7)

- `GET /callouts/:id` — vereist JWT + rol `lifeguard`. Alleen de redder die de oproep effectief heeft **geaccepteerd** krijgt de volledige details: `adres`, `contactpersoon` (naam van het zwembad-account), `telefoon`, `vergoeding`, naast `zwembad`/`start_tijd`/`eind_tijd`/`reden`/`status`. Een redder die enkel uitgenodigd was (nog niet gereageerd, of geweigerd) krijgt een `403`; iemand die nooit betrokken was krijgt `404`.
- `POST /callouts/:id/cancel` — vereist JWT + rol `lifeguard`, enkel voor de redder die de oproep accepteerde. Zet hun uitnodiging op `geweigerd`, brengt de oproep terug naar `open`, en **hergebruikt de matching-engine uit Fase 5** om de huidige situatie opnieuw te evalueren: redders die intussen (na de oorspronkelijke oproep) gekwalificeerd raakten worden nieuw uitgenodigd, nog-niet-gereageerde eerder uitgenodigde redders krijgen een herinnering, en wie al expliciet weigerde wordt niet opnieuw lastiggevallen. Het zwembad krijgt een melding dat de redder toch afhaakte.

Live geverifieerd: een redder die zich pas ná het plaatsen van de oorspronkelijke oproep registreerde en certificeerde, werd bij annulering automatisch als nieuwe kandidaat herkend en zag de heropende oproep meteen in zijn lijst.

## Buiten scope voor Fase 7

Bevestiging aan het zwembad bij acceptatie met specifiek een aparte notificatie-view (de melding zelf bestaat al sinds Fase 6), echte pushmeldingen, mobiele app.

## Bevestiging aan het zwembad (Fase 8)

- `GET /callouts/:id` — nu ook toegankelijk voor rol `pool` (naast `lifeguard`), zelfde route, andere weergave: het zwembad dat de oproep plaatste kan die opvragen en ziet `redder: { naam, telefoon } | null` — `null` zolang niemand accepteerde, ingevuld zodra de status `bevestigd` is. Een ander zwembad dat niet de eigenaar is krijgt `404`.
- De "oproep geaccepteerd"-melding aan het zwembad (sinds Fase 6) bevat nu ook het telefoonnummer van de redder, niet enkel de naam, zoals het brondocument vereist.

Hiermee is de volledige backend-flow uit het brondocument end-to-end afgerond en getest: zwembad plaatst oproep → juiste redders krijgen melding → redder accepteert → zwembad ziet bevestiging (naam + telefoon) → andere redders zien "al ingevuld" → redder kan annuleren → oproep heropent en herverdeelt automatisch.

## Buiten scope voor Fase 8

Echte pushmeldingen (FCM), mobiele app (React Native/Expo — het brondocument bouwt dit pas nadat alle backend-endpoints klaar en getest zijn).

## Echte pushmeldingen — Expo Push Service (Fase 9)

`NotificationService.notify(userId, title, body)` was een stub die enkel logde; de signature is bewust ongewijzigd gebleven zodat geen van de aanroepers (`callouts.service.ts`) hoefde te wijzigen. De service verstuurt nu echte pushmeldingen via de **Expo Push-dienst** (`expo-server-sdk`), die op zijn beurt intern via FCM (Android) en APNs (iOS) aflevert — dit is bewust gekozen boven een rechtstreekse Firebase Admin SDK-integratie omdat de mobiele app een Expo-managed app is (zie `app/README.md`).

- Nieuw model `PushToken` (`user_id`, `token` uniek, optioneel `platform`) — `onDelete: Cascade` op `User`, dus GDPR-accountverwijdering ruimt tokens automatisch mee op.
- `POST /users/me/push-token` (body: `token`, optioneel `platform: "ios" | "android"`) — registreert of hertoetst een Expo-pushtoken voor de ingelogde gebruiker. Een `upsert` op `token` zorgt dat hetzelfde token nooit dubbel voorkomt, ook niet als het intussen aan een andere gebruiker gekoppeld raakt (gedeeld toestel).
- `DELETE /users/me/push-token` (body: `token`) — verwijdert een token, scoped op de eigen gebruiker; faalt nooit als het token niet (meer) bestaat, zodat uitloggen hier nooit op vastloopt.
- **Bewuste keuze, geen asynchrone receipt-polling**: Expo raadt aan na ~15 minuten de leverings-receipts op te vragen, maar dat vereist een cron/queue-systeem dat nergens anders in deze codebase bestaat (alles is hier synchroon, in-process, binnen de request-levenscyclus). In plaats daarvan wordt een dood token (`DeviceNotRegistered`) meteen opgeruimd zodra het **ticket** dat al meldt; een token dat pas later doodgaat, wordt opgeruimd bij de eerstvolgende melding aan diezelfde gebruiker. Dit is een bewuste afweging, geen omissie.
- `expo-server-sdk` staat gepind op `^5.0.0` — versie 6 is een ESM-only package en breekt op een CommonJS-NestJS-project (`require()` van een `"type": "module"`-package faalt op runtime); v5 is de laatste CommonJS-compatibele major.

### Eenmalige credential-setup (Firebase/APNs/EAS)

1. `npx expo login` + `eas init` (vanuit `app/`) → schrijft `extra.eas.projectId` in `app/app.json`.
2. **Android**: nieuw Firebase-project → Android-app toevoegen (package `be.reddersnet.app`) → Cloud Messaging API (V1) → Project Settings → Service Accounts → nieuwe private key (JSON) downloaden. Twee plekken waar dit bestand naartoe moet, beide bleken in de praktijk nodig (niet optioneel):
   - Upload het als **"FCM V1 service account key"** onder `https://expo.dev/accounts/<account>/projects/<project>/credentials` → Android → applicatie-identifier → **Service credentials**. **Doe dit via het expo.dev-dashboard in de browser, niet via de interactieve `eas credentials`-CLI** — die CLI-flow bleek onbetrouwbaar (de upload leek te slagen zonder foutmelding, maar de key werd niet daadwerkelijk opgeslagen, met als gevolg dat elke verzendpoging faalde met `Unable to retrieve the FCM server key`, ondanks een geldig, geregistreerd device-token). Zonder deze stap accepteert Expo's push-API het verzoek niet (ticket-status `error` / `InvalidCredentials`).
   - **Daarnaast is `google-services.json` (dezelfde Firebase-project-pagina → Android-app → downloaden) ook nodig in `app/`**, gekoppeld via `expo.android.googleServicesFile` in `app.json` — zonder dit bestand initialiseert de native Firebase Cloud Messaging SDK die `expo-notifications` op Android onder de motorkap gebruikt niet (`Default FirebaseApp is not initialized`), zelfs al roept de app zelf nooit rechtstreeks Firebase-API's aan. Dit vereist een nieuwe EAS-build (native config, geen JS-only Fast-Refresh-fix).
3. **iOS**: Apple Developer-account → Keys → nieuwe APNs-key (.p8) → `eas credentials` (iOS → Push Notifications) → key + Key ID + Team ID invoeren.
4. `app/eas.json` bevat een `development`-profiel voor een installeerbare EAS dev-client build (nodig omdat Expo Go sinds SDK 53 geen remote pushmeldingen meer ondersteunt op Android).

Live geverifieerd (Fase 9, Android): redder ingelogd op een echte EAS dev-client build → pushrecht toegestaan → `POST /users/me/push-token` registreert een geldig Expo-token → een rechtstreekse testmelding via `expo-server-sdk` kreeg ticket-status `ok` → melding kwam ook echt aan op het toestel.

## Buiten scope voor Fase 9

Notificatie-voorkeuren/opt-out-UI, per-melding-type deep-linking (tikken op een melding opent enkel de algemene oproepenlijst, niet de specifieke oproep), vertraagde/asynchrone receipt-reconciliatie, badge-counts, rijke notificatiecategorieën/acties.
