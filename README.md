# Sanctuary

One personal space. Everything important. Always accessible. Truly private.

Sanctuary is a premium, offline-first Progressive Web App for notes, tasks, journaling, an encrypted vault and personal documents. It installs on iPhone, iPad, Android and desktop, and adapts its layout to each.

## Where the project stands

This repository contains Milestones 1 to 4: foundation, notes, the offline engine with sync, and productivity (tasks, reminders, journal and calendar). It is honest about what is not built yet.

| Area | Status |
| --- | --- |
| Design system (light and dark, glass surfaces, accent colours, motion) | Done |
| Responsive shell (phone bottom bar, tablet rail, desktop sidebar, keyboard shortcuts) | Done |
| Firebase Authentication (sign up, sign in, Google, reset, verification, persistent sessions) | Done |
| Branded email link page for password reset and verification (no generic Firebase screens) | Done |
| Account settings (display name, change password, sign out) | Done |
| Route guards, friendly error messages, "not configured" screen | Done |
| PWA (manifest, icons, service worker for the app shell) | Done |
| Database abstraction layer | Done |
| Cloud database (Cloudflare D1) behind a Worker that verifies Firebase sign in tokens | Done (Milestone 3) |
| Dashboard | Done: today's tasks, reminders, today's journal, pinned and recent notes, weekly overview |
| Notes: rich editor, folders, tags, favourites, pins, search, Trash, automatic saving, backup export | Done (Milestone 2) |
| Tasks (due dates and times, priority, tags, subtasks, quick add), Journal (daily entries, mood, prompts), Calendar, in app reminders | Done (Milestone 4) |
| Library, Vault | Placeholders marked "Coming in Milestone N" |
| Offline first writes, upload queue, sync between devices, conflict handling that keeps both versions | Done (Milestone 3) |
| Vault encryption | Milestone 5 |

Nothing marked as a placeholder pretends to work. See the [roadmap](#roadmap).

## Quick start

You need Node.js 22 or newer.

```bash
npm install
cp .env.example .env     # then fill in the values (see below)
npm run dev
```

Without a `.env` file the app still starts. It shows a friendly screen listing exactly which variables are missing.

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Type check, then produce a production build in `dist` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | TypeScript check only |
| `npm test` | Run unit tests |
| `npm run icons` | Regenerate the PWA icons from the SVG mark in `scripts/generate-icons.mjs` |

## Environment variables

Copy `.env.example` to `.env` for local work. On Cloudflare Pages, add the same names under **Settings, Variables and Secrets**. Vite bakes `VITE_` values into the build, so redeploy after changing them.

| Variable | Required | Where to find it |
| --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | Yes | Firebase console, Project settings, Your apps |
| `VITE_FIREBASE_AUTH_DOMAIN` | Yes | Same place, usually `<project>.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Yes | Same place |
| `VITE_FIREBASE_APP_ID` | Yes | Same place |
| `VITE_FIREBASE_STORAGE_BUCKET` | Later | Same place |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Later | Same place |

**Secrets.** The Firebase web configuration is not a secret. It identifies your project and is protected by Firebase rules and verified identities. Never put a Firebase service account or any private credential in a `VITE_` variable or in source code. Anything with that prefix is public.

## Step by step setup

### 1. Firebase Authentication

1. Create a project at the [Firebase console](https://console.firebase.google.com).
2. Add a **Web app** and copy its configuration into your environment variables.
3. Go to **Authentication, Sign-in method** and enable **Email/Password**. Enable **Google** if you want Google sign in.
4. Under **Authentication, Settings, Authorized domains**, add your Cloudflare Pages domain and any custom domain. `localhost` is included by default.
5. **Point email links at Sanctuary's own page.** Go to **Authentication, Templates**. For both **Email address verification** and **Password reset**, click the pencil, choose **Customize action URL** and enter `https://<your-domain>/auth/action`. Without this, the links in emails open Firebase's generic hosted page instead of Sanctuary's. Firebase allows one action URL per project, so use a separate Firebase project for local development if you want to test the flow end to end.
6. Optional: customise the wording and sender name of the email templates in the same place.

### 2. Cloud database (D1) and sync API

Sync needs one D1 database and the Worker in `worker/`, both already described in `wrangler.jsonc`.

1. Create the database once: `npx wrangler d1 create sanctuary-db`, then put the returned id in `wrangler.jsonc` under `d1_databases`.
2. Apply the schema: `npx wrangler d1 migrations apply sanctuary-db --remote`. Do this before deploying a Worker that needs a new table. Milestone 4 adds `migrations/0002_tasks_and_journal.sql` (additive only).
3. Set `FIREBASE_PROJECT_ID` in `wrangler.jsonc` to your Firebase project id. Tokens issued for any other project are rejected.
4. Deploy as below. Requests to `/api/*` always run the Worker, everything else is served as static files.

Checks run locally with `npm test` (Worker logic runs against real SQL) and `npm run typecheck`.

### 3. Deploy to Cloudflare

**Workers (what this repository is configured for).** `wrangler.jsonc` deploys the built `dist` folder as a Worker named `sanctuary` with single page app routing. In **Workers & Pages, sanctuary, Settings, Builds**, connect the GitHub repository and use:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Build variables | the `VITE_` values from the table above |

Then enable the `workers.dev` route under **Settings, Domains & Routes**, and add that hostname to Firebase **Authorized domains**.

**Pages (alternative).**

1. Push this repository to GitHub.
2. In Cloudflare, go to **Workers & Pages, Create, Pages, Connect to Git** and select the repository.
3. Use these build settings:

   | Setting | Value |
   | --- | --- |
   | Framework preset | None (or Vite) |
   | Build command | `npm run build` |
   | Build output directory | `dist` |

   The repository includes a `.node-version` file, so Cloudflare builds with Node 22 automatically.

4. Add the `VITE_` variables from the table above, for both Production and Preview.
5. Deploy. Cloudflare Pages serves `index.html` for unknown paths automatically when a project has no `404.html`, so client side routing works without a `_redirects` file. `public/_headers` sets security headers and cache rules.

To install on a phone, open the deployed site in Safari (iOS, Share, Add to Home Screen) or Chrome (Android, Install app).

## Architecture

```
src/
  app/            Providers, routing, guards and the responsive shell
  config/         The only place environment variables are read and validated
  ui/             Design system: tokens, theme, buttons, fields, cards, sheets, icons
  modules/        Feature areas: home, notes, tasks, journal, vault, library, settings, auth
  services/
    auth/         Firebase Authentication behind a provider neutral interface
    db/           Database interface
    local/        IndexedDB: per account database, versioned migrations, upload queue (outbox)
    sync/         Sync engine (push, then pull) and the wire format shared with the Worker
  worker/         Cloudflare Worker: /api/sync/*, Firebase token verification, D1 queries
  migrations/     D1 schema (apply with Wrangler)
    crypto/       Vault encryption (Milestone 5)
    files/        File handling (Milestone 6)
```

Rules the code follows:

* **Authentication and database are independent.** Only `services/auth` imports Firebase. Only `services/db` will talk to a cloud database. Modules use `authService` and `db`, so either provider can be replaced by writing one adapter.
* **The cloud API never trusts the frontend for identity.** The Worker verifies every Firebase ID token (RS256 signature against Google's published keys, issuer, audience, expiry) and takes the owner only from the verified token. Every query is scoped to that owner, and an upload can never take over another account's note id.
* **Sync is local first.** Every write goes to IndexedDB and to an upload queue in one transaction. The network is never in the way of writing. If the API is unreachable the app says so and keeps working.
* **Conflicts never lose text.** If two devices edit the same note, the cloud keeps one version and the other device's text is kept as a separate "Conflicted copy" note. Organising changes (favourite, pin, tags, folder, Trash) merge field by field, so they never cause a conflict.
* **Deleting for good is synced** as an emptied tombstone, so a deleted note cannot come back from another device.
* **Account isolation for local data** is decided up front: one IndexedDB database per Firebase UID. Signing out keeps the data on the device. Another account on the same browser cannot see it. Settings has a deliberate "Remove data from this device" option, available only once every change has reached the account.
* **Theme and accent** are display preferences stored in `localStorage`. No user content is ever stored there.

## Security notes and limitations

Sanctuary is designed so that security does not depend on obscurity, but browser based security has real limits you should know about.

* **Notes are encrypted in transit (HTTPS) and at rest (Cloudflare D1), but they are not end to end encrypted.** The service can technically read note text. End to end encryption arrives with the private Vault in Milestone 5, and only vault items will use it.
* **The vault is not built yet.** Milestone 5 adds AES-256-GCM encryption with a key derived from a vault passphrase, a recovery key and optional biometric unlock. Until then, do not store anything sensitive in the app.
* **Losing both your vault passphrase and your recovery key will permanently lock you out of encrypted data.** That is by design. Nobody, including the service operator, can recover it.
* **Browser encryption cannot defend against a compromised device or browser**, malicious extensions, or cross site scripting that runs inside the app. This is why the app avoids unsafe HTML, validates input, and will ship with a Content Security Policy once the editor exists.
* **Biometrics unlock a key stored on the device.** They are a convenience and do not replace encryption.
* **Google sign in inside an installed iPhone or iPad web app** falls back to a redirect when pop-ups are blocked. Browsers that block third party storage can break that redirect when the site domain differs from the Firebase `authDomain`. Email and password sign in is unaffected. A full fix (serving the Firebase auth helper from your own domain through a Pages Function) is planned for the release milestone. See Firebase's guidance on best practices for `signInWithRedirect`.
* **Reminders only fire while Sanctuary is open.** A web app cannot wake a closed phone without a push service, and that is not built yet. Reminders appear as an in app banner and, if you allow it, a system notification. On a phone, add Sanctuary to your home screen first. True background reminders would need a push service and a scheduled Worker, and are a separate decision.
* **Service worker caches contain only the application shell**, never your content.
* Firebase configuration values are public by design. Protection comes from verified identities and server side checks.

## Roadmap

1. **Foundation** (done)
2. **Notes** (done): editor, folders, tags, search, favourites, automatic saving
3. **Offline engine** (done): IndexedDB, local first writes, sync queue, conflict detection that keeps both versions, backup and export
4. **Productivity** (this release): tasks, reminders, daily notes, journal, calendar
5. **Private vault:** independent passphrase, encryption, recovery, biometric unlock
6. **Library and expansion:** files, attachments, previews, voice notes
7. **Release:** security, offline, sync, cross device, accessibility and backup restoration testing

## Contributing and workflow

Work happens in the browser through GitHub. Keep commits small and descriptive, and never commit `.env` files. Run `npm run typecheck && npm test && npm run build` before pushing.
