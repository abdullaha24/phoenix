# Phoenix on Cloudflare

The faster version. **Until Abdullah says to switch, it is a test copy:** what he logs there does not reach the Google app, and the reverse. Why Cloudflare: [BACKEND-MOVE.md](BACKEND-MOVE.md).

## How it fits together

`src/` is shared. The same screens and the same training rules run on Google and on Cloudflare, unedited. `cloud/` holds only what differs:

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
| `npm run cloud -- deploy` | Tests, publishes, checks strangers get nothing. Prints the address |
| `npm run cloud -- link` | One-time setup link for a new device, 24 hours. Only for Abdullah, never in this repo |
| `npm run cloud -- import <file>` | Fills the online data from an Excel copy of the Sheet, then verifies. `--replace` overwrites what is there |
| `npm run cloud -- verify <file>` | Compares online data with the copy, and the new screens with the live Google app |

To get the Excel copy, download the Phoenix Sheet with the Google Drive connector as `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`. It arrives as a file. Keep it out of this repo. The reader needs `pip install openpyxl`.

The Cloudflare key is a network secret in the cloud environment. Requests to `api.cloudflare.com` get it added on the way out, so no code or session sees it.

## Easy to get wrong

- **Cloudflare's free plan allows 10 ms of processing per request.** Do not load whole tables for everyday requests. Correcting, deleting and restoring a workout do load the full record.
- **A new server call must be listed in `cloud/calls.mjs`** with the tables it reads. If it reads another, it stops with "was not loaded" and saves nothing.
- **Do not use Cloudflare's separate static file upload.** It is refused from cloud sessions, so the page travels inside the worker.
- **A new version shows on the second open.** The first open still uses the page kept on the device.
- **Passkeys belong to the address.** Changing the address means setting up each device again.
- `tests/cloud.test.mjs` plays 75 training days through the Google code and the Cloudflare code and compares every answer and record. If it fails, the two versions disagree: fix that before publishing.

## Switching over, when he says so

1. Check no workout is active and the Google app shows Saved.
2. Take a fresh Excel copy, `import --replace`, and see it verified.
3. From then on he uses only the new address. Leave the Sheet and the Google app untouched as the fallback.
4. Then set up a regular export outside Cloudflare (its own undo covers 7 days), and rewrite the release rules in `AGENTS.md` and `docs/RELEASE.md`.
