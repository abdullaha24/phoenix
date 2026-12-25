# Setup and deployment

1. Create a blank Google Sheet in the Google account you will use on your phone.
2. Open **Extensions → Apps Script** from that Sheet. Copy the Script ID from **Project Settings**.
3. In this directory, replace `PASTE_YOUR_APPS_SCRIPT_ID_HERE` in `.clasp.json` with that Script ID.
4. From this directory run `clasp push --force`.
5. Return to the Apps Script editor, select `setupProject`, and click **Run** once. Approve access. This binds Phoenix to the Sheet, creates the schema, and installs the approved Recomp A/B/C rotation. No manual Sheet editing is required.
6. Run `setupProject` a second time to verify it reports the same ready state without adding duplicate rotation entries. Version 3 is additive: Phoenix appends entity-version, durable-draft, measurement-result, idempotency, and rotation-entry fields. It creates one active rotation entry for each existing non-archived workout, preserves existing rotation entries and custom values, and does not change historical prescription or set-log values.
7. Choose **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Only myself**
8. Open the deployment URL in Chrome on the Samsung Galaxy S25 Ultra while signed into the same Google account. Add it to the home screen if desired.

## In-app Program setup

Use **Program** to create, rename, duplicate, archive and order workouts; choose rotation membership/frequency; maintain stable exercise slots; and edit roles, ranges, rest, starting loads and progression defaults. Replacement search covers the full active exercise bank. Compatible choices are ranked first; incompatible choices require fresh calibration plus unit/dose review. Program changes affect future prescriptions only and never rewrite an active workout or completed history.

## Updating

Make a copy of the live Sheet first and exercise the update there. Run `clasp push --force`, run `setupProject()` once, then edit the existing web-app deployment to use a new version. Do not create a public deployment. The first installation archives old workouts and replaces rotation membership with A/B/C; it preserves the library and history and writes the old program/state to Audit. Running setup again does not replace subsequent edits. Reopening the new deployed version can also install the update automatically for an already-bound Sheet.

For the packaged update the existing `.clasp.json` Script ID is preserved. It has not been pushed or deployed by this local update.

In Settings, set starting loads once (barbell totals: 20, 30, 40 kg, etc.). In Exercise library → Edit, set actual dumbbell/cable increments; dumbbell values are per hand, not the pair. The initial dumbbell step is 2 kg, which must be checked against your rack. Then log weights/reps and effort, or tap Confirm 2+ reps left after logging when true. Phoenix supplies the next weights, rep targets and rest times. Missing reps-left information deliberately holds the load.

## Recovery and troubleshooting

- **Phoenix is not set up**: run `setupProject()` from the Sheet-bound Apps Script editor.
- **Schema missing**: rerun `setupProject()`. Do not manually rename tabs or columns.
- **Review conflict**: another tab changed the same entity. Keep the local draft, refresh the durable state, then review and retry the intended change.
- **Retry save**: tap the persistent sync status. Phoenix reuses the same operation IDs, so acknowledged operations are not applied twice.
- **Saving for more than 10 seconds**: Phoenix keeps the pending operation and changes the status to Retry; do not recreate the edit.
- **Workout interrupted**: reopen Phoenix on the same phone. The current draft is restored from local storage and the active session remains in Sheets.
- **Local data cleared**: the active prescription and last durable checkpoint remain in Sheets. Newer unacknowledged local edits cannot be recovered.

Before relying on Phoenix in the gym, make a copy of the live Sheet, run `setupProject()` twice on the copy, compare tab/row counts and representative historical JSON, then complete one throwaway strength session and one cardio session in the deployed app. Exercise Retry, correction, delete/restore, timer backgrounding, full-bank replacement, and Program reordering before inspecting the resulting Sheet rows.
