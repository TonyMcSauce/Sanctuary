# Sanctuary

One personal space. Everything important. Always accessible. Truly private.

Sanctuary is a premium, offline-first Progressive Web App for notes, tasks, journaling, an encrypted vault and personal documents. It installs on iPhone, iPad, Android and desktop, and adapts its layout to each.

## Where the project stands

This repository contains **Milestone 1: Foundation**. It is a polished, working application shell, and it is honest about what is not built yet.

| Area | Status |
| --- | --- |
| Design system (light and dark, glass surfaces, accent colours, motion) | Done |
| Responsive shell (phone bottom bar, tablet rail, desktop sidebar, keyboard shortcuts) | Done |
| Firebase Authentication (sign up, sign in, Google, reset, verification, persistent sessions) | Done |
| Branded email link page for password reset and verification (no generic Firebase screens) | Done |
| Account settings (display name, change password, sign out) | Done |
| Route guards, friendly error messages, "not configured" screen | Done |
| PWA (manifest, icons, service worker for the app shell) | Done |
| Database schema, indexes and Row Level Security for every entity | Done and tested |
| Database abstraction layer with a Supabase adapter | Done |
| Dashboard | Layout done, with honest empty states until its modules exist |
| Notes, Tasks, Journal, Library, Vault | Placeholders marked "Coming in Milestone N" |
| IndexedDB, offline writes, sync, conflict resolution | Milestone 3 |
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
| `VITE_SUPABASE_URL` | For cloud data | Supabase, Project settings, API |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | For cloud data | Supabase, Project settings, API (the publishable or anon key) |

**Secrets.** The Firebase web configuration is not a secret. It identifies your project and is protected by Firebase rules, verified identities and database policies. Never put a Supabase service role key, a Firebase service account or any private credential in a `VITE_` variable or in source code. Anything with that prefix is public.

## Step by step setup

### 1. Firebase Authentication

1. Create a project at the [Firebase console](https://console.firebase.google.com).
2. Add a **Web app** and copy its configuration into your environment variables.
3. Go to **Authentication, Sign-in method** and enable **Email/Password**. Enable **Google** if you want Google sign in.
4. Under **Authentication, Settings, Authorized domains**, add your Cloudflare Pages domain and any custom domain. `localhost` is included by default.
5. **Point email links at Sanctuary's own page.** Go to **Authentication, Templates**. For both **Email address verification** and **Password reset**, click the pencil, choose **Customize action URL** and enter `https://<your-domain>/auth/action`. Without this, the links in emails open Firebase's generic hosted page instead of Sanctuary's. Firebase allows one action URL per project, so use a separate Firebase project for local development if you want to test the flow end to end.
6. Optional: customise the wording and sender name of the email templates in the same place.

### 2. Connect Firebase to Supabase

Sanctuary uses Firebase UIDs as the canonical user identifier. Supabase verifies the Firebase ID token and exposes its claims to Row Level Security. Follow Supabase's [Firebase Auth guide](https://supabase.com/docs/guides/auth/third-party/firebase-auth), summarised here.

1. In Supabase, open **Authentication, Third-Party Auth** and add a **Firebase** integration with your Firebase project ID.
2. Give every Firebase user a `role: "authenticated"` custom claim. Without it, requests run as the `anon` role and are denied. Pick one route:
   * **Blocking functions** (needs the Identity Platform upgrade of Firebase Authentication):

     ```ts
     import { beforeUserCreated, beforeUserSignedIn } from 'firebase-functions/v2/identity'

     export const beforecreated = beforeUserCreated(() => ({ customClaims: { role: 'authenticated' } }))
     export const beforesignedin = beforeUserSignedIn(() => ({ customClaims: { role: 'authenticated' } }))
     ```

   * **`onCreate` function** plus the Admin SDK `setCustomUserClaims`, then force a token refresh after sign up. Sanctuary already refreshes the token right after registration.

   Deploy with `firebase deploy --only functions`. Existing users need the claim assigned once with the Admin SDK.

   **A note on cost, plainly.** Both routes rely on Cloud Functions, and Firebase requires the pay as you go **Blaze** plan to deploy them, which means attaching a billing account. Blocking functions also need the Identity Platform upgrade. Personal use normally stays inside the free monthly quotas, but you should check Firebase's current pricing pages and set a budget alert before enabling them. If you want to avoid any billing account, the alternative is a different database that can verify Firebase tokens without custom claims, which the database abstraction layer is designed to allow.
3. Copy the Supabase URL and publishable key into your environment variables.

### 3. Create the database

The schema lives in `supabase/migrations`. Apply it in whichever way you prefer:

* **Supabase dashboard:** open the SQL editor, paste the contents of `supabase/migrations/20261207000000_initial_schema.sql` and run it.
* **Supabase CLI:** `supabase link --project-ref <ref>` then `supabase db push`.

What the migration gives you:

* Every entity from the spec: users, user preferences, folders, notes, tags, note tags, tasks, subtasks, journal entries, vault items, vault metadata, files and sync metadata.
* `owner_id text` on every row, because a Firebase UID is a string and not a uuid. It defaults to the verified token subject, so the frontend never supplies its own identity.
* Row Level Security on every table, forced, with `anon` access revoked.
* Composite foreign keys so one account can never link its records to another account's records.
* `version`, `updated_at` and `deleted_at` columns maintained by a trigger, ready for sync and conflict detection.
* Full text search on notes and indexes that lead with `owner_id`.
* Vault tables that hold only ciphertext, salts and wrapped keys.

**Optional hardening.** `supabase/optional/restrict_to_firebase_project.sql` adds a restrictive policy that only accepts tokens issued by your own Firebase project. Hosted Supabase already rejects unregistered Firebase projects. This file is required if you self-host, and harmless if you do not. Replace `<firebase-project-id>` before running it.

**Tested.** The migration and policies were run against a real Postgres engine with two simulated accounts. Verified: each account sees only its own rows, anonymous access is denied, cross-account inserts, updates, deletes and foreign key links are blocked, ownership cannot be reassigned, versions increment on update, and the optional issuer policy rejects tokens from other Firebase projects.

### 4. Deploy to Cloudflare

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
    db/           Database interface plus the Supabase adapter
    local/        IndexedDB (Milestone 3)
    sync/         Sync engine (Milestone 3)
    crypto/       Vault encryption (Milestone 5)
    files/        File handling (Milestone 6)
supabase/
  migrations/     Versioned SQL
  optional/       Extra hardening you can opt into
```

Rules the code follows:

* **Authentication and database are independent.** Only `services/auth` imports Firebase. Only `services/db` imports Supabase. Modules use `authService` and `db`, so either provider can be replaced by writing one adapter.
* **The database client never trusts the frontend for identity.** It sends the Firebase ID token, and Postgres reads the user from the verified token.
* **Account isolation for local data** is decided up front: one IndexedDB database per Firebase UID, wiped on sign out (implemented in Milestone 3).
* **Theme and accent** are display preferences stored in `localStorage`. No user content is ever stored there.

## Security notes and limitations

Sanctuary is designed so that security does not depend on obscurity, but browser based security has real limits you should know about.

* **The vault is not built yet.** Milestone 5 adds AES-256-GCM encryption with a key derived from a vault passphrase, a recovery key and optional biometric unlock. Until then, do not store anything sensitive in the app.
* **Losing both your vault passphrase and your recovery key will permanently lock you out of encrypted data.** That is by design. Nobody, including the service operator, can recover it.
* **Browser encryption cannot defend against a compromised device or browser**, malicious extensions, or cross site scripting that runs inside the app. This is why the app avoids unsafe HTML, validates input, and will ship with a Content Security Policy once the editor exists.
* **Biometrics unlock a key stored on the device.** They are a convenience and do not replace encryption.
* **Google sign in inside an installed iPhone or iPad web app** falls back to a redirect when pop-ups are blocked. Browsers that block third party storage can break that redirect when the site domain differs from the Firebase `authDomain`. Email and password sign in is unaffected. A full fix (serving the Firebase auth helper from your own domain through a Pages Function) is planned for the release milestone. See Firebase's guidance on best practices for `signInWithRedirect`.
* **Service worker caches contain only the application shell**, never your content.
* Firebase configuration values are public by design. Protection comes from verified identities and database policies.

## Roadmap

1. **Foundation** (this release)
2. **Notes:** editor, folders, tags, search, favourites, automatic saving
3. **Offline engine:** IndexedDB, local first writes, sync queue, conflict detection and resolution, backup and export
4. **Productivity:** tasks, reminders, daily notes, journal, calendar
5. **Private vault:** independent passphrase, encryption, recovery, biometric unlock
6. **Library and expansion:** files, attachments, previews, voice notes
7. **Release:** security, offline, sync, cross device, accessibility and backup restoration testing

## Contributing and workflow

Work happens in the browser through GitHub. Keep commits small and descriptive, keep migrations in `supabase/migrations`, and never commit `.env` files. Run `npm run typecheck && npm test && npm run build` before pushing.
