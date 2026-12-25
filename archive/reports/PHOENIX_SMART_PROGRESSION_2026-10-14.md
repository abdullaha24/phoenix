# Phoenix smart progression release — 14 October 2026

Canonical source: `output/phoenix/`, mirrored to `output/phoenix 2/`. Deployment package: `Phoenix-smart-progression-2026-10-14-deployment-package.zip`.

Live release: immutable Apps Script version 15 at the existing owner-only deployment, updated from version 14.

## Delivered behavior

- No introductory tier, programme ramp, exercise exposure ramp or calibration graduation. Each added exercise uses selected sets, range, starting load and progression path immediately.
- Smallest barbell plate is 2.5 kg per side, giving a 5 kg total increment. Dumbbells retain their separate per-hand increments.
- 2+ reps-left confirmation is a checked control with a persistent affected-set count, per-set badges, accessible selected state, reload persistence and undo. It touches logged sets only.
- Starting-load saves apply immediately to the same exercise/role/path, including matching unlogged active sets. Logged results and their original targets stay intact.
- Active target edits can be repeated after logging. Future progression is enabled by default; today-only is an explicit choice. Reducing sets never deletes logged work.
- Actual load/rep overrides count toward progression. Reps can advance toward the selected upper range, then the configured increment is added. Uniform working-set loads can qualify for an automatic load increase. Mixed working-set loads carry the heaviest logged load forward without adding an extra automatic increase.
- Shared progression follows the exercise and role across workout days: secondary bench progress on Day A carries into secondary bench on Day C. Primary work remains separate. Each workout retains its configured set count and range.
- Effort is optional and never invented. Recorded effort below 2 holds the automatic increase. Missed targets recommend repeating/reviewing; they do not force a deload. Explicit holds, incomplete work and recorded symptom exclusions remain separate.

## Live preservation evidence

Before/after Google Drive plugin readback confirmed:

- All 18 session records are identical.
- All 198 set-log rows are identical.
- RotationEntries are identical; rotationIndex remains 2 (Day C), rotationVersion 12, and there is no active session.
- Every existing ExerciseState working load is unchanged.
- Workout identity, names, kinds, selected exercises, sequence, sets, ranges, loads and rest are unchanged. Only obsolete ramp/calibration metadata and workout versions are updated for the behavior migration.
- Settings records smallestPlate = 2.5; barbell-total exercise increments are 5 kg.
- Meta records flexibleBehavior = flexible-1 and appRevision = 302 after the migration.
- Native bootstrap verified Day C's current six exercises, each at its selected three sets: pulldown 90 kg, split squat 10 kg, secondary bench 40 kg, cable row 70 kg, pressdown 25 kg, and Glute Press 80 kg. All are in build phase.

Verified backup: [Phoenix backup before the update](https://docs.google.com/spreadsheets/d/1fGb6gdt3CwpoSpPrm-oF7ZHm4XMsBVX1dnB5QOAYSo8/edit). Cloud source before this work is preserved in `phoenix-cloud-baseline-2026-10-14/`; local pre-change source is in `phoenix-pre-flexibility-2026-10-14/`.

## Validation

- 142 automated checks pass, including the earlier queue/reconnect/idempotency suite and the new shared progression, immediate active propagation, repeatable overrides, logged-work preservation, migration and confirmation checks.
- The final native Apps Script acceptance passed 19 checks in [a separate synthetic Sheet](https://docs.google.com/spreadsheets/d/1RyQyChGWSHCYedUNTAloBfKVEE1OOA-V1UeJGJK0w7Q/edit). It verifies real persistence, shared Day A → Day C carryover, repeated edits after logging, preserved original targets, earned load progression, today-only behavior, obsolete checkpoints and deterministic history replay. Earlier repeated acceptance runs also passed. No QA sessions were added to the training Sheet.
- Phone preview at 390×844: confirmation, persistence after reload, undo, repeated adjustments after logging, mixed-load headers, and no horizontal overflow.
- Light theme at 320×740: confirmation remains readable and the page fits the viewport.
- Native acceptance routes and temporary runtime runner are removed before creating the immutable release version. The runner remains only in the ignored tests directory.

Actual gym reception and the user's physical phone were not reproduced. Existing controlled network-recovery tests pass; refresh the phone with a connection to load the release.

Published-page verification: owner-authenticated production GET returned HTTP 200 and contains the new confirmation, repeatable target-edit and mixed-load-summary code. Temporary native-test and verification routes are absent. Native live bootstrap independently verified the flexible-1 behavior version.

Package verification: all nine runtime files and the existing clasp configuration match byte-for-byte across both mirrors, the release folder and ZIP.

## Research

The [research record](phoenix/RESEARCH.md) links current ACSM guidance, load-versus-repetition progression trials, autoregulation research, NN/G feedback/control guidance, W3C accessibility patterns and current Google Apps Script documentation. It distinguishes research findings from Phoenix's implementation choices. Full-text browser challenges are documented rather than claimed as reviewed content.
