# Phoenix v3

Phoenix is a single-user, mobile-first training logger built with Google Apps Script HTML Service and Google Sheets. It uses an ordered rotation of stable workout IDs instead of weekdays and opens directly on the next session.

## Product scope

- Approved Day A → Day B → Day C strength rotation, intended for three nonconsecutive days per week. No dedicated calf or hamstring exercises. Walking is guidance outside the rotation.
- First lifts use strength progression: three sets of five at the settled dose; a jump larger than 5% first builds to six, then the next available load and back to five. Other exercises use per-set double progression.
- First three completed current-program sessions use two main-lift sets and one other set; the next three use two sets throughout. Loads stay unchanged during introduction. Each new/restarted exercise also needs two controlled exposures before its settled prescription.
- Barbell: 20 kg bar, 5 kg minimum plates per side, 10 kg total increments. Dumbbell increments are per hand and independently editable (initial default 2 kg). Cable steps initially use 5 kg; set the actual equipment step once.
- Settings provides starting loads per exercise/role. The same exercise and role shares progression across workouts; strength and hypertrophy pulldowns have separate states. Managed barbell starting totals are validated, not silently rounded.
- Old workouts are archived once, with a program/state backup in Audit. Custom library entries, existing logs and active prescription snapshots are retained. Reopening after the new code is deployed installs the replacement automatically; subsequent program edits are not overwritten.
- A valid committed result logs the attempt automatically. Target achievement is separate. Reps left is never inferred: enter it per set or explicitly confirm 2+ on the logged sets. Missing effort information holds progression.
- Measurement-driven logging supports reps, seconds, and metres without relabelling every result as reps.
- The silent rest timer follows the focused exercise while idle and remains pinned to its stable session-exercise identity while running.
- The Program workspace owns workout creation, duplication, archiving, rotation membership/order, exercise dose, starting loads, and progression defaults.
- Touch/pointer insertion reordering retains stable identities, with Move actions as the accessible alternative.
- Full-bank replacement search ranks compatible choices first but permits any exercise. Incompatible choices start fresh calibration and require unit/dose review.
- Incomplete sessions advance the rotation without crediting skipped work.
- Historical corrections, soft deletion, and restoration retain audit entries and deterministically rebuild progression without rewinding rotation.
- Cardio records only activity, minutes, and easy/moderate effort, including the recommended 8–10 minute easy finish after strength.
- Progress shows strength trends and weekly cardio minutes.
- Dark and light themes, optimistic local interaction, and persistent active-workout/mutation recovery on the current browser.
- Visible Saved, Saving, Retry, and conflict states. Pending writes are serialized, idempotent, and retained through reload; reopening Phoenix is required to resume sync after the tab is closed.
- No nutrition, body measurements, reminders, notes, plate calculator, Smith-machine work, or fixed-path resistance machines.

## Architecture

The app is deliberately dependency-free at runtime. `Client.html` keeps the responsive session store and a serialized localStorage mutation queue. Ordinary edits use `applyMutations()` with operation IDs and entity versions; draft checkpoints return compact patches. Settings/program edits refresh the canonical bootstrap after acknowledgement. Google Apps Script memory is not assumed to survive between calls. `Storage.gs` creates a request-local read context, writes only touched rows, and protects batches with a script lock. Google Sheets remains the durable source of record. `Domain.gs` contains the pure prescription and progression rules. Future program edits do not rewrite active or completed prescription snapshots.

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

Reported sharp/electric or radiating symptoms, or recorded ratings of at least five, create a persistent progression hold. The next prescription marks that exercise skipped and gives a visible warning. These thresholds are app rules, not medical clearance; other worsening can also matter. Settings can explicitly restart a held exercise at its current load, beginning fresh calibration. The app does not implement the urgent clinical screening previously described in this README.

See `SETUP.md` for deployment.
