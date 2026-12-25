# Phoenix UX fixes — 23 September 2026

Implemented in both `output/phoenix` and `output/phoenix 2`. These are local changes only; the live Apps Script deployment has not changed.

## Changes

- Changing a workout exercise now refreshes incompatible units, progression, dose, and seed load. Compatible leg-curl changes retain the reviewed 10 kg seed. The editor explains the current working load versus the original seed.
- Saving a workout requests a server-backed preview of the persisted workout version and the prescription that would be used if started now. Failed confirmation shows a distinct retry/conflict screen.
- Completed-session details distinguish unlogged, skipped, and genuine zero results. Result editing labels every exercise, set, and input. Clearing a result leaves it unlogged; Trends excludes blank results.
- Today labels introductory sets. Settings puts workout management before the long list of working loads. The Workouts card title opens its editor, and permanent replacement has a Change exercise path.
- Dialogs now reserve a separate scrollable body and footer, so Cancel/Save does not cover fields.

## Verification

- 103/103 local tests passed in each mirrored package; static preview builds passed.
- The changed source and test files match byte-for-byte across both mirrors.
- Desktop and 390 × 844 visual checks confirmed the introductory note layout and workout editor scrolling/footer.
- The local draft editor visibly switched a leg-curl slot to seconds, timed progression, and bodyweight when Side plank regression (seconds) was selected.

## Remaining acceptance boundary

The saved-change preview and next-session carryover are covered by a local persistence test, including reload and preservation of an active session snapshot. They have not been verified against the live Google Apps Script deployment. Automatic approval review rejected an interactive Save click in the local preview because it would change workout data. No live workout or history record was changed.

Deploy `Client.html` and `App.gs` together because the client calls the new `previewWorkout` endpoint. Stored historical zeros cannot be safely reclassified as blanks without separate evidence.
