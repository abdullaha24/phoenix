# Phoenix v3

Phoenix is a single-user, mobile-first training logger built with Google Apps Script HTML Service and Google Sheets. It uses an ordered rotation of stable workout IDs instead of weekdays and opens directly on the next session.

## Product scope

- Approved Day A → Day B → Day C strength rotation, intended for three nonconsecutive days per week. Seated leg curls follow supported split squats on Day A and back squats on Day B; Day C stays unchanged. Walking is guidance outside the rotation.
- Your selected sets, rep range, load and progression path apply from the first session. There is no programme introduction, exercise exposure ramp, or calibration graduation.
- Strength progression adds the configured load increment after all selected targets are met; double progression builds each set toward the upper range, then adds load and returns to the lower range. The configured exposure frequency is respected. Fixed progression repeats the selected work.
- The same exercise, role and progression path share working load and rep progress across workout days. Primary and secondary work remain separate. Each workout keeps its own selected set count and range.
- Barbell: 20 kg default bar and 2.5 kg minimum plates per side, giving a 5 kg total increase. Dumbbell increments remain per hand and independently editable. Manual loads are preserved exactly; they are never silently rounded.
- Starting-load saves take effect immediately for shared future progression and matching unlogged active sets. Logged sets retain their original targets, actual results and effort. Workout target edits update remaining active work as well as the future plan.
- Adjust targets can be used repeatedly, including after logging sets. Future progression is enabled by default; an explicit today-only option leaves the future plan unchanged. Reducing sets retains already logged work.
- Actual load and rep overrides count. Uniform working-set loads can earn another automatic increase; mixed working-set loads carry the heaviest logged work-set load forward without an extra automatic increase. Higher actual reps can advance rep targets immediately. Missed targets suggest repeating/reviewing the plan rather than forcing a deload.
- Reps left is optional and never inferred as measured effort. Explicitly recorded effort below 2 holds the automatic increase; blank effort allows progression based on recorded work. A 2+ confirmation affects logged sets only, shows a checked state and per-set badges, survives reload, and can be undone.
- The behavior migration preserves current loads, custom workouts, rotation and completed history. It removes obsolete ramp metadata, updates equipment increments, and records progression baselines in Audit. It does not reinstall or reseed the live programme.
- Measurement-driven logging supports reps, seconds, and metres without relabelling every result as reps.
- The silent rest timer follows the focused exercise while idle and remains pinned to its stable session-exercise identity while running.
- The Program workspace owns workout creation, duplication, archiving, rotation membership/order, exercise dose, starting loads, and progression defaults.
- Touch/pointer insertion reordering retains stable identities, with Move actions as the accessible alternative.
- Full-bank replacement search ranks compatible choices first but permits any exercise. New choices require unit/dose review and start from the reviewed load and targets immediately.
- Incomplete sessions advance the rotation without crediting skipped work.
- Historical corrections, soft deletion, and restoration retain audit entries and deterministically rebuild progression without rewinding rotation.
- Cardio records only activity, minutes, and easy/moderate effort, including the recommended 8–10 minute easy finish after strength.
- Progress shows strength trends and weekly cardio minutes.
- Dark and light themes, optimistic local interaction, and persistent active-workout/mutation recovery on the current browser.
- Visible Saved, Saving, Retry, and conflict states. Pending writes are serialized, idempotent, and retained through reload; reopening Phoenix is required to resume sync after the tab is closed.
- No nutrition, body measurements, reminders, notes, plate calculator, Smith-machine work, or fixed-path resistance machines.

## Architecture

The app is deliberately dependency-free at runtime. `Client.html` keeps the responsive session store and a serialized localStorage mutation queue. Ordinary edits use `applyMutations()` with operation IDs and entity versions; draft checkpoints return compact patches. Settings/program edits refresh the canonical bootstrap after acknowledgement. Google Apps Script memory is not assumed to survive between calls. `Storage.gs` creates a request-local read context, writes only touched rows, and protects batches with a script lock. Google Sheets remains the durable source of record. `Domain.gs` contains the pure prescription and progression rules. Target edits merge into matching unlogged active sets. Logged targets and completed history are preserved.

Sheet tabs are created and owned by Phoenix. Do not rename columns. The visible Google Sheet remains the accessible backup.

## Files

- `Setup.gs`: safe schema creation and seed program.
- `Storage.gs`: repository, locking, revisions, idempotency, and audit helpers.
- `Domain.gs`: pure, locally tested training rules.
- `App.gs`: web entry point and RPC endpoints.
- `Index.html`, `Styles.html`, `Client.html`: phone-first application.
- `tools/preview-server.mjs`: local mock preview, excluded from clasp.
- `tests/*.test.mjs`: zero-dependency domain, schema, storage, mutation, preview, and client-contract tests.

## Local verification

Node 18 or newer is enough:

```bash
npm test
npm run preview
```

Then open `http://127.0.0.1:4173`. The preview uses a browser-local mock Sheet store, including the v3 mutation envelope, so saved state and active timer/session recovery can be exercised across reloads. It validates the UI flow and optimistic patches, but not Google authorization, Apps Script quotas, real Sheet behavior, cross-tab races, or deployed mobile behavior. Clear site storage to reset the preview fixture.

If the environment cannot open a local port, run `npm run preview:build` and open `.preview/index.html` directly. Generated preview files are ignored by both Git and clasp.

## Safety boundary

Phoenix is a training logger, not a diagnostic or clinical clearance tool. Back squat and standing overhead press are the user's preferred movements, not guaranteed safe choices. A tolerable return to back squats should be established with qualified assessment; use an appropriate replacement meanwhile. No loaded deadlift is programmed.

Reported sharp/electric or radiating symptoms, or recorded ratings of at least five, create a persistent progression hold. The next prescription marks that exercise skipped and gives a visible warning. These thresholds are app rules, not medical clearance; other worsening can also matter. Settings can explicitly restart a held exercise at its current load, resuming the selected progression immediately. The app does not implement the urgent clinical screening previously described in this README.

See `SETUP.md` for deployment.
