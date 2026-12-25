# The old Google app

**Not in use since 25 December 2026.** Phoenix now runs on Cloudflare: see [CLOUD.md](CLOUD.md). The Google app stays frozen as a fallback. Do not release to it. The rest of this page is only for bringing it back, if he asks.

`npm run ship -- "what changed"` is the only way to release. It takes about 3 to 4 minutes and needs a clean, committed `main`.

## What it does

1. Confirms the live version is the one in `live.json`, access is owner-only, and nobody edited the code in the Apps Script editor.
2. Runs the unit tests and the browser tests, and opens the current live app to note how many workouts and sets exist.
3. Uploads `src/` to the Apps Script project. Your phone still runs the old version.
4. Waits for Phoenix's two-minute cache to clear, then opens the new code at Google's private test address with the real data. All four screens must open and no workout may be missing.
5. Saves a permanent version and moves the existing address to it. Reads back the code, version and access.
6. Opens the live app again and repeats the checks.
7. Records the version in `live.json`, commits and pushes `main`.

If step 3 to 6 fails, the old version is put back automatically.

Google can list the old version for up to a minute after a release. The tool waits for three matching reads, so a pause there is normal.

The live check is read-only: only `bootstrapApp`, `getHistory` and `previewWorkout` may run, and any other call is blocked before it reaches Google. It proves the app loads and reads correctly. Logging and saving are covered by the local tests, not on the live Sheet.

`bootstrapApp` also runs pending migrations, so for a release that contains one, step 4 is the moment it changes the Sheet. That is why the next section exists.

## Changes to the Sheet

If `Setup.gs` or `Config.gs` changed, `ship` asks for a backup:

1. Copy the Phoenix Sheet with the Google Drive connector (`copy_file`). The Sheet is the parent of the Apps Script project. Title: `Phoenix backup before <change> <date>`.
2. Run `npm run ship -- "what changed" --backup=<id of the copy>`.

Rolling back code does not undo a migration. If data is wrong, stop and tell Abdullah; the copy holds the original.

## Undo

`npm run rollback` returns to the previous version; `npm run rollback -- 15` picks one. It checks the live app, records the change and pushes. `src/` keeps the newer code, so fix it before the next `ship`.

## When it stops

| Message | Do this |
|---|---|
| Google login is missing | Run `.claude/hooks/session-start.sh` and follow its message. |
| GitHub main has newer commits | `git pull --ff-only origin main`, then `npm run check`. |
| The editor holds changes not in this repo | Read `.artifacts/editor-copy/`. Bring wanted changes into `src/`, or add `--discard-editor-changes`. |
| Live is not the version in `live.json` | Someone released by hand. Download that code, merge it into `src/`, correct `live.json`. |
| A workout is in progress | Wait. `--during-workout` only if Abdullah says so. |
| Released, but the push failed | Do not ship again. Push `main`. |

## How the login works

The tools use one saved Google login in `~/.clasprc.json`, the same one Abdullah's other Apps Script projects use. The session-start hook copies it there from a private repo. The name of that repo is in the cloud environment variable `GOOGLE_LOGIN_REPO`, never in this public repo. The login is sent only to Google and never printed.

If a session starts with only this repo, Claude attaches the private one and the app may show one **Add repo** approval. Choosing both repos when starting the session avoids it. Neither case needs a Google sign-in.

`live.json` and `.clasp.json` hold the deployment and script IDs. These are addresses, not keys: Google still requires the owner's login.

## Testing saves on real Google

`tests/native/*.gs` hold earlier acceptance scripts that create a separate synthetic Sheet. They are not part of `src/` and must never be released. They need a temporary run in the Apps Script editor, so use them only when a change to saving cannot be proven locally.
