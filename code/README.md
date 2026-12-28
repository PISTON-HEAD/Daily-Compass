# Daily Compass

A personal, iPhone-friendly daily planner for Gokul. Built with React, a Cloudflare Worker, D1, and standard Web Push. No App Store membership, custom domain, Firebase billing account, or paid notification service is needed for the proposed free-tier deployment.

**Status:** deployed to Cloudflare on 28 December 2026. Live app: **https://daily-compass.daily-compass.workers.dev**. Production sign-in, database access, app assets, and notification configuration have been verified. The ten-minute scheduled trigger is active. Real iPhone push delivery must be checked after enabling notifications on the phone. GitHub is optional and is not connected yet.

Your live app passphrase and installation steps are in **`.private/Planner-Access.txt`** on this laptop. That folder and `cloud-secrets.json` are excluded from Git and the source archive. Keep both private. Use `npm run deploy` for future updates; the first-time publishing script is no longer needed for this deployed app.

## Start here

- Open `http://127.0.0.1:8787/?demo=1` while the local server is running to explore without signing in. Preview edits are temporary.
- Open `http://127.0.0.1:8787/` for the real local planner. The default **local-only** passphrase is `compass-local-only`.
- To restart locally, double-click **Start-Local.cmd** in this folder. Keep that terminal open. This localhost link is only for your laptop; publishing gives you the iPhone link.
- For a separate first-time installation, create a free account at [Cloudflare](https://dash.cloudflare.com/sign-up), then double-click **Publish-First-Time.cmd**. The script opens Cloudflare sign-in, creates the database, publishes the app, and generates notification keys and a unique planner passphrase. Save that passphrase when it is shown. This app has already been published; use its live link above.

The current check-in times are **10:15 am, 4:30 pm, 7:20 pm, and 12:30 am next day IST** (`Asia/Kolkata`). Checks run every ten minutes, so the morning check normally runs at 10:20 am. Reminders pause from **1 am to 8 am**.

Your routine: wake at 8 am, stretch for ten minutes, run for twenty minutes, then study Java/Spring Boot 8:45–9:10 and SQL 9:10–9:40. The remaining 9:40–10:15 is reserved for a topic you choose later. Workout is 5:45–7:20 pm, with details left open. Night study is RAG 10–11 pm, React 11 pm–midnight, and system design midnight–12:30 am. Sleep at 1 am.

## What is included

- Morning, afternoon, evening, and night sections.
- Daily stretching, running, Java/Spring Boot, SQL, workout, RAG, React, and system design; everything is editable.
- Daily check marks, progress, a seven-day view, and cloud syncing across your devices after publication.
- Skip individual tasks or take a full day off. Skips silence reminders without counting as completions, and can be undone.
- Quick tasks: enter a name and section for the selected day only, without changing the repeating routine. Remove and undo are supported.
- An on-phone editor: add/remove tasks, move between sections, choose weekdays, start times, minutes, links, reserved time, and reminder times.
- JSON import/export and a progress-backup download.
- An installable Home Screen web app, local offline progress, and background push reminders.
- One shared personal passphrase. No user-registration flow or social-login provider.
- A GitHub Actions workflow for validation and optional deployment.

## Why this hosting choice

| Option | Fit for this planner |
| --- | --- |
| **Cloudflare Workers + D1 + Cron Triggers** | Recommended: frontend, saved progress, and background checks in one account. Free plan has ample quotas for ordinary personal use. |
| GitHub Pages alone | Good free static hosting, but it cannot run the server or inspect cloud-stored task completion by itself. |
| GitHub Actions as the reminder clock | Possible with other storage, but scheduled runs can be delayed and public-repository schedules can be disabled after 60 days of inactivity. Used here for deployment instead. |
| Firebase | FCM is free, but Cloud Functions and its scheduling path require the Blaze/billing setup. More moving parts for this goal. |
| Native iOS app | Unnecessary distribution and development work for a personal planner. A Home Screen web app covers this use case. |

Stay on **Workers Free**. Do not choose a paid plan or add a paid domain. Free-tier quotas and provider policies can change; this is not a forever-free service guarantee. If a free quota is exceeded, requests may stop until limits reset. Current references: [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [Firebase plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans), [GitHub scheduled-workflow limitations](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

## Publish from the terminal

Use Node.js 24 or later. Run these commands from **this folder**, not the parent automation project:

```powershell
npm install
npm test
npm run setup:cloud
```

The setup asks for an app name and email contact for the push providers. The email is stored as a server secret. Browser sign-in is handled by Cloudflare's CLI. It then:

1. Finds or creates the named D1 database.
2. Writes the non-secret database ID into `wrangler.jsonc`.
3. Applies database migrations and builds/deploys the app.
4. Uploads `APP_PASSWORD`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` as Worker secrets.
5. Displays a unique passphrase and the published `https://…workers.dev` address.

The app is closed to sign-in until its passphrase is configured. `setup:cloud` refuses to overwrite existing notification keys. If interrupted, rerun it; if it detects existing keys, use `npm run deploy` instead. If a passphrase was lost after secrets were uploaded, set a new one using `npx wrangler secret put APP_PASSWORD`. Existing sessions last up to 90 days; for an immediate reset also remove sessions using D1 after exporting anything you need.

For normal updates:

```powershell
npm test
npm run db:remote
npm run deploy
```

Updating source does not require new push keys. Rotating VAPID keys invalidates old push subscriptions and requires reconnecting every device.

## Install on your iPhone

1. Open the **published HTTPS link** in Safari.
2. Tap **Share → Add to Home Screen**. Leave **Open as Web App** on if shown.
3. Launch **Compass** from its new icon and enter your planner passphrase.
4. Open **Reminders → Enable reminders**, then allow notifications.
5. Tap **Send a test** and verify a notification arrives. Check iPhone notification and Focus settings if it does not.

iOS **16.4 or later** supports Web Push for Home Screen web apps. A normal Safari tab cannot provide this iPhone setup. See [Apple/WebKit's documentation](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

No laptop needs to remain on after Cloudflare deployment. Internet access is required for syncing and push delivery. Delivery is best effort, not an exact alarm.

## Edit your routine

**Easiest:** My routine → make changes → Save my routine. This updates the server and its reminder schedule.

**Version-controlled:** edit `config/schedule.json`, commit, and redeploy. The API uses that file if there is no saved app override.

**Priority:** saved app edits take precedence over the deployed file. To return to the file, open **My routine → JSON, GitHub & backups → Use deployed file**. This replaces the app override; export it first if you want to keep it. You can also export the editor's JSON and commit that to GitHub.

Example task:

```json
{
  "id": "sql",
  "title": "Practice SQL",
  "note": "Solve one query and explain why it works.",
  "minutes": 25,
  "days": [1, 2, 3, 4, 5],
  "url": "https://www.deeplearning.ai/"
}
```

`days` uses Monday=1 through Sunday=7. Keep task IDs unique and stable: changing an ID makes a new task. Times use 24-hour `HH:MM`; each reminder must fall before the next section starts. Up to 50 tasks total and 20 per section are supported. Every section may be empty. Keep four sections. Use HTTPS lesson links. The initial DeepLearning.AI links go to its homepage so you can replace them with your exact course links; the planner does not include or purchase courses.

Optional task `start` places a task at a specific time. It and its duration must fit within the section. Section `openBlocks` holds `{ "label": "Open study time", "start": "09:40", "minutes": 35 }` entries without a checkbox or reminder. Root `dayStartsAt: "08:00"` keeps study after midnight on the previous evening's plan until wake-up. Root `sleepAt: "01:00"` silences reminders until wake-up. Older configs without these fields retain calendar-day behavior.

## GitHub deployment

GitHub is optional. The Cloudflare app works without it.

1. Create a repository and put the **contents of this `daily-compass` folder at the repository root**. A private repository is fine. Do not upload the parent automation workspace.
2. After first-time Cloudflare setup, commit the updated `wrangler.jsonc`, `config/schedule.json`, lockfile, source, and `.github/workflows/check-and-deploy.yml`.
3. Add repository Actions secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Create a Cloudflare API token scoped to your account with **Workers Scripts: Edit** and **D1: Edit**, plus any account read permissions Cloudflare requests for the deploy workflow. The account ID is in your Cloudflare dashboard.
4. Push to `main`. Tests/build run; deployment runs if both secrets exist. Pull requests only test/build. Without secrets the workflow clearly reports that deployment was skipped.

The runtime passphrase and push private key live in Cloudflare secrets, not in GitHub code. `.gitignore` excludes local secrets, development data, generated builds, and dependencies. GitHub file changes only take effect once deployment completes. Public repositories make their config file public, so avoid putting sensitive information in task descriptions.

## How reminders behave

- Cloudflare invokes the scheduler every ten minutes. Your configured time is interpreted in `Asia/Kolkata`, independent of the scheduler's UTC timezone.
- The scheduler sends only if that section has incomplete, unskipped recurring or quick tasks for the planning day. A full day off pauses all reminders for that day.
- It attempts a reminder from its configured time until 90 minutes later, within the planning day and outside sleep hours. The 12:30 am night check uses the previous evening's task records. With the current routine, night reminders stop at 1 am.
- Successful delivery to the push provider is recorded per date, section, and device. Retries happen after a 15-minute claim lease if a prior attempt failed. Notification tags replace repeat notifications for the same section if a provider accepted a send but the server failed before recording success; strict exactly-once delivery cannot be guaranteed across that boundary.
- Offline completions, skips, day-off changes, and quick tasks queue on your device and retry on reconnect or when you reopen the app. Until they sync, the server can still remind you. Avoid clearing browser storage with pending changes.
- All-device pause is in Reminders. You can disconnect one device or all devices. Expired provider subscriptions are removed automatically. Up to five devices are supported.
- Push contents contain the section name and unfinished task count, rather than task details.

## Progress and offline behavior

The first online visit installs the app shell for later offline use where service workers are supported. Some embedded browser previews do not allow service workers; test installation in real Safari. The production build includes icons, a manifest, offline assets, and push handlers.

Daily records use the planning date: with the current routine, a new day starts at 8 am IST. The latest timestamp wins when devices edit the same task, day off, or quick task. New dates start unchecked automatically. A day in the seven-day view uses the **current routine**, so changing task days/IDs can change how older totals are displayed; the original completion records remain in the database. The client loads the last year of records, and progress export includes that loaded data and pending local edits. It is a JSON backup, not a one-click restore feature. Database backups can also be exported with Cloudflare D1.

For a service-worker update, use **Update app** when shown, or close all open Compass tabs/windows and reopen. Save routine edits and sync pending changes first. New builds do not forcibly reload a page with unsaved editor changes.

## Development and verification

```powershell
npm install
npm run setup:local
npm run build
npm run server
```

Open `http://127.0.0.1:8787/`. For frontend hot reload, run `npm run dev` in another terminal and use Vite's printed local URL; its `/api` requests proxy to port 8787. Service workers are intentionally registered only in production builds.

```powershell
npm test
npm run build
npx wrangler deploy --dry-run
```

Tests cover timezone and overnight boundaries, weekdays, sleep hours, reminder windows, skips and day-off undo, one-off tasks, offline conflict handling, migration preservation, config validation, session access, config overrides, provider endpoint validation, notification encryption via the established `web-push` library, send deduplication, retries, and expired subscriptions. Cloud provider calls are mocked in automated tests. A real iPhone test remains necessary after deployment.

## Project layout

```text
config/schedule.json          Editable default routine
src/App.jsx                  Planner, daily skips, quick tasks, offline sync
src/main.jsx                 Routine editor and reminder setup
src/ui.jsx                   Shared interface helpers
src/style.css                Responsive interface
src/flexible-days.css        Skip, quick-task, and timetable styling
shared/schedule.js           Validation and overnight scheduling
shared/progress.js           Daily status and offline change merging
worker/index.js              API, sessions, D1 access, push scheduler
migrations/                  D1 database schema
public/                      Home Screen manifest, icons, headers
scripts/                     Setup and offline-app build scripts
tests/                       Scheduling and API tests
.github/workflows/           Optional GitHub build/deploy pipeline
```
