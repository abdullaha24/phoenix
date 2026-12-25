# Phoenix live-gym QA fixes — 23 September 2026

Local regression checks passed. Production deployment and acceptance remain pending.

## Root cause and recovery

The workout editor saved `document.querySelectorAll('[data-slot]')`. Hidden Settings starting-load inputs also use `data-slot`, so the editor tried to read exercise controls inside a plain input and threw before reaching validation or persistence. This explains both the inert one-slot Save and the silent rename attempt.

The editor now uses a unique `data-workout-slot` marker within `#slot-editor`. Validation and unexpected failures appear in an inline alert inside the dialog. Save shows its pending state and then a server-confirmed workout version and prescription, or an explicit unconfirmed-save screen with retry/conflict recovery. The app does not overwrite its persisted workout view before acknowledgement.

Create workout now opens an unpersisted local draft. Cancel and reload leave no new record. Only a valid Save enqueues `WORKOUT_CREATE`; the server also rejects empty strength workouts. Existing empty records can be opened, but Save explicitly asks for an exercise instead of failing silently.

## Other fixes

- Completing a session with any unlogged or skipped sets opens a count and exercise/set review before any completion write. Keep logging returns to the session. Finish early and advance explicitly preserves the existing Complete/rotation behavior. The server requires the corresponding confirmation flag.
- Trends explicitly identifies the latest logged set, with actual load, reps/unit, date, workout, and set number. Different exercise roles/policies are separated, and a recent-set table makes the bars inspectable. Logged zero remains zero; unlogged sets remain excluded.
- Saved new workouts explicitly state when they are not in the rotation yet.
- The local preview now keeps unscheduled workouts outside its rotation and supplies actual trend context for regression testing.

New or replacement slots continue to reuse existing progression for the same exercise, role, and policy. A seed entered for a new slot may therefore differ from its confirmed working prescription; the editor explains that rule, and the saved preview shows the effective prescription. This preserves established progression rather than resetting it when an exercise is added elsewhere.

## Verification

- 115 tests passed in each mirrored package.
- Local preview builds passed in each package.
- Isolated browser regression passed at 1280 × 900 and 390 × 844: create/cancel without residue; empty validation; valid Save → saved preview → reload; rename → simulated failed save → retry → saved version; rotation editing → reload → new session.
- The same isolated check passed early-finish review, Keep logging without a completion write, intentional early completion, and readable trend context.
- The browser used its own temporary profile and intercepted local fixture responses. It did not connect to the user's live app or Sheets.
- Source-level tests cover real Apps Script mutation and preview functions, preserved active snapshots, untouched metadata, invalid creation, idempotent creation, and shared progression behavior. Browser persistence evidence uses the local mock, not Apps Script services.

Browser evidence: `output/playwright/gym-save-regression/results.json` and the PNGs alongside it. Reproducible check: `output/phoenix/tools/gym-browser-check.mjs` (requires Playwright; `PHOENIX_PLAYWRIGHT_MODULE` can point to the installed runtime module).

## Deployment package

Folder: `output/Phoenix-gym-save-fixes-2026-09-23-deployment-package`

ZIP: `output/Phoenix-gym-save-fixes-2026-09-23-deployment-package.zip`

The folder and ZIP contain the current nine Apps Script files: `App.gs`, `Client.html`, `Config.gs`, `Domain.gs`, `Index.html`, `Setup.gs`, `Storage.gs`, `Styles.html`, and `appsscript.json`. They also include the existing-script `.clasp.json`, `.claspignore`, and `DEPLOY.md`. From the extracted folder, run `clasp push --force`, then update the existing web-app deployment to a new immutable version. Deploy the complete set together; the client and server share the early-finish confirmation contract. No `setupProject` run or schema migration is required.

## Live data and remaining acceptance

**This package does not remove or alter the live QA residue:** the empty `New strength workout` and the 23 September Day B test session containing two logged OHP sets remain as described in `PHOENIX_LIVE_GYM_QA_2026-09-23.md`. There is no cleanup or migration that touches these records or real history. No live app, Sheets data, progression, or rotation was changed during implementation.

After deployment, repeat production save → persisted preview → reload → new-session acceptance using an isolated QA workout. Actual Apps Script permissions/latency/offline recovery and multi-week progression remain production acceptance checks. Cleanup or reversal of prior QA records requires a separately established safe plan; it was not attempted here.
