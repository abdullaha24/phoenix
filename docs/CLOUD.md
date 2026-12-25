# Phoenix on Cloudflare

This is Phoenix since 25 December 2026. The old Google app and its Sheet are untouched and hold everything up to that day. Why Cloudflare: [BACKEND-MOVE.md](BACKEND-MOVE.md).

## How it fits together

`src/` is shared. It holds the screens and the training rules, written for Google Apps Script and run here unedited. `cloud/` holds the rest:

| File | Job |
|---|---|
| `cloud/sheet.mjs` | A pretend Google Sheet over the D1 database. Loads rows, runs the `src/*.gs` code, saves all changes together or not at all |
| `cloud/calls.mjs` | Which rows each request needs. Also the finished workouts and trends, sent only when they change |
| `cloud/auth.mjs` | Passkey sign-in, one owner, about a year per device |
| `cloud/worker.mjs` | Serves the page and the `/api/` requests |
| `cloud/device.js` | Runs in the browser before `src/Client.html`. Opens from the copy on the device, then checks for changes |
| `cloud/sw.js` | Lets the page open with no signal |
| `tools/cloud*.mjs` | Build, publish, local version, data copy, browser check |

## Commands

| Command | What it does |
|---|---|
| `npm run cloud -- dev` | Local version with sample data |
| `npm run test:cloud` | Browser check: sign-in, a workout, lost signal, two devices |
| `npm run cloud -- status` | Is it online, and does the page match this repo |
| `npm run cloud -- deploy` | The only way to release. Needs a clean, committed `main`. Tests, publishes, checks strangers get nothing, pushes. Takes about 2 minutes |
| `npm run cloud -- link` | One-time setup link for a new device, 24 hours. Only for Abdullah, never in this repo |
| `npm run cloud -- import <file>` | Used for the move from Google. Refuses if it would erase a workout logged here |
| `npm run cloud -- verify <file>` | Compares online data with the copy, and the new screens with the live Google app |

The Cloudflare key is a network secret in the cloud environment. Requests to `api.cloudflare.com` get it added on the way out, so no code or session sees it.

## Easy to get wrong

- **Cloudflare's free plan allows 10 ms of processing per request.** Do not load whole tables for everyday requests. Correcting, deleting and restoring a workout do load the full record.
- **A new server call must be listed in `cloud/calls.mjs`** with the tables it reads. If it reads another, it stops with "was not loaded" and saves nothing.
- **Do not use Cloudflare's separate static file upload.** It is refused from cloud sessions, so the page travels inside the worker.
- **A new version shows on the second open.** The first open still uses the page kept on the device.
- **Passkeys belong to the address.** Changing the address means setting up each device again.
- `tests/cloud.test.mjs` plays 75 training days through the Google code and the Cloudflare code and compares every answer and record. If it fails, the two versions disagree: fix that before publishing.

## Undo

- **A bad release:** `git revert` the commit, then deploy.
- **Damaged data:** Cloudflare can put the database back to any minute of the last 7 days ([Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)). It overwrites newer workouts, so ask him first. Not tried yet.
- There is no copy outside Cloudflare yet, apart from recent data on his devices and the old Sheet.
