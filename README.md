# TaskFlow

A simple, fast, TickTick-inspired personal productivity app: tasks, smart lists, custom lists, calendar, habits, a Pomodoro focus timer, reminders and recurring tasks. Original branding; the name is configurable (`VITE_APP_NAME`).

**Stack:** React + TypeScript + Vite + Tailwind CSS (shadcn-style components on Radix) + Lucide · **Firebase Authentication** · **Cloud Firestore** (security rules enforce privacy) · hosted on **Vercel** as a static site. There is no custom server.

```
frontend/             Vite React app
  src/lib/db.ts         all Firestore reads/writes
  src/lib/logic.ts      pure logic: recurrence, smart lists, filters, streaks (unit tested)
  src/context/          auth, live Firestore data store, theme, focus timer, toasts
firestore.rules       who can read/write what + validation of every document
firebase.json         emulator + rules config      frontend/vercel.json   Vercel hosting config
```

## 1. Firebase setup (once)

1. Go to https://console.firebase.google.com → **Add project**.
2. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable.**
3. **Build → Firestore Database → Create database** (choose a region; start in *production mode*; the rules below replace the defaults).
4. **Project settings (gear) → Your apps → Web (`</>`) → Register app.** Copy the config values.
5. Put them in `frontend/.env.local` (see [frontend/.env.example](frontend/.env.example)):
   ```
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_APP_ID=...
   ```
   These identify your project; they are not secrets. Access is controlled by the rules in step 6.
6. **Publish the security rules** (PowerShell, from the repo root; the Firebase CLI is already a dev dependency):
   ```powershell
   cd frontend
   npx firebase login
   npx firebase deploy --only firestore:rules --project YOUR_PROJECT_ID --config ../firebase.json
   ```
   Or paste the contents of [firestore.rules](firestore.rules) into Firestore → Rules → Publish. **Do not skip this**: without the rules your data isn't protected.

## 2. Run locally (Windows PowerShell)

```powershell
cd frontend
npm install
npm run dev            # http://localhost:5173 (uses your frontend/.env.local)
```

**Try it with no Firebase account (local emulators).** Needs Java 21+. Uses a throwaway local database:
```powershell
cd frontend
npm run emulators          # terminal 1: Auth + Firestore emulators
npm run dev:emulator       # terminal 2: app wired to the emulators
```

## 3. Tests
```powershell
cd frontend
npm test                # 27 unit/component tests: recurrence, smart lists, filters, streaks, dates/timezones, forms
npm run test:rules      # 8 security-rules tests on the Firestore emulator (needs Java): user A can't read/write user B, bad data is rejected
```

## 4. Deploy on Vercel

1. Push this repo to GitHub, then at https://vercel.com/new import it and set **Root Directory** to `frontend` (Vite preset; `frontend/vercel.json` adds the SPA rewrite and cache headers).
2. **Settings → Environment Variables:** add the four `VITE_FIREBASE_*` values from step 1 (and optionally `VITE_APP_NAME`). Deploy.
3. **Firebase console → Authentication → Settings → Authorized domains → Add** your `your-project.vercel.app` (and any custom domain). Without this, sign-in and password-reset links won't work on the live site.
4. Every push to `main` redeploys.

Costs: Firebase's free (Spark) plan and Vercel's free plan are enough for personal use.

## Using it on your phone
- **Same Wi-Fi:** run `npm run dev` (it listens on your network), allow port 5173 in Windows Firewall for *Private* networks (PowerShell as Administrator: `New-NetFirewallRule -DisplayName "TaskFlow dev (5173)" -Direction Inbound -Protocol TCP -LocalPort 5173 -Action Allow -Profile Private`), then open `http://<your-pc-ip>:5173`.
- **Installable app (PWA):** once deployed on Vercel (HTTPS), open the site on your phone and choose *Install app* / *Add to Home Screen*. The app ships a manifest, icons and a service worker that caches only the UI shell. Firestore's offline cache lets you add and complete tasks without signal; they sync when you're back online.

## How the main pieces work
- **Privacy:** every document lives under `users/{your-uid}/…`. [firestore.rules](firestore.rules) only allows that signed-in user to read or write it, and validates field types/sizes, so a tampered client can't read other users' data or store junk.
- **Live data:** the app subscribes to your collections; changes appear instantly (and across devices/tabs) with no refresh.
- **Smart lists:** Inbox = incomplete tasks with no list; Today = due today; Upcoming = due after today; All = incomplete. "Today" uses the timezone in Settings. Due dates are stored as plain `YYYY-MM-DD` strings so they never shift.
- **Recurring tasks:** completing a repeating task creates the next one in a transaction. Its document id is derived from the series and date, so the same occurrence can never be created twice, even with double clicks or two devices.
- **Reminders:** stored as UTC instants. While the app is open, a browser notification fires when the time passes; the reminder is claimed in a transaction so two open tabs don't both notify. Settings explains the browser permission prompt.
- **Pomodoro:** timestamp-based, persisted locally, lives above the router so it stays accurate across pages and throttled tabs. Completed focus sessions are saved to Firestore.
- **Habits:** daily or "N times per week"; streaks are computed from the check-in dates (an unfinished today never breaks a daily streak).

## Data model (Firestore)
`users/{uid}` (profile: name, timezone, theme, notification prefs) with subcollections `tasks` (embedded `subtasks`, `tags`, reminder and recurrence fields), `lists`, `tags`, `habits` (with `done_dates`), `focus` (sessions).

## Limitations (honest list)
- **Reminders only fire while TaskFlow is open in a browser.** Alerts with the app fully closed would need server-sent push (Firebase Cloud Messaging + a scheduled Cloud Function, which requires Firebase's paid Blaze plan). Not included. Reminder *emails* were removed with the Django backend for the same reason.
- Completing a **repeating** task needs a connection (it runs a transaction). Everything else works offline.
- Search and filters run in the browser over all your tasks, which is fine for personal use (thousands of tasks) but not for very large datasets.
- Firebase Auth rate-limits abusive sign-in attempts itself, but there is no custom rate limiting.
- Not included (per scope): AI features, sharing/collaboration, attachments.
- Password reset uses Firebase's own email and hosted reset page; customise the email template in the Firebase console.
