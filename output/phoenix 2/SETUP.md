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

Use **Program** to create, rename, duplicate, archive and order workouts; choose rotation membership/frequency; maintain stable exercise slots; and edit roles, ranges, rest, starting loads and progression defaults. Replacement search covers the full active exercise bank. Compatible choices are ranked first; incompatible choices require unit/dose review. Target changes apply to remaining active work and future sessions while preserving logged results.

## Updating the existing Phoenix app

Use the latest deployment package and its existing `.clasp.json`. The 14 October update uses a separate idempotent behavior migration; do not rerun `setupProject()` or reinstall the programme for this update.

1. Back up the live Sheet and cloud source.
2. Run the local checks and the separate native acceptance runner.
3. Push the nine runtime files, create an immutable Apps Script version, and update the existing web-app deployment. Keep its current owner-only access and URL.
4. Refresh Phoenix. The first bootstrap installs the behavior update once, keeping current loads, workout edits, rotation and history.

Starting loads can be changed whenever needed. Barbell increments are 5 kg total (2.5 kg each side); manually entered weights remain exact. Dumbbell increments are per hand. Reps left is optional; the 2+ button applies to logged sets and visibly confirms the affected count. Adjust targets can change sets, range and weight repeatedly during a workout, with future progression on by default and an explicit today-only choice.

## Recovery and troubleshooting

- **Phoenix is not set up**: run `setupProject()` from the Sheet-bound Apps Script editor.
- **Schema missing**: rerun `setupProject()`. Do not manually rename tabs or columns.
- **Review conflict**: another tab changed the same entity. Keep the local draft, refresh the durable state, then review and retry the intended change.
- **Retry save**: tap the persistent sync status. Phoenix reuses the same operation IDs, so acknowledged operations are not applied twice.
- **Saving takes longer than expected**: Phoenix keeps the pending operation and retries after a failed or timed-out request; do not recreate the edit.
- **Workout interrupted**: reopen Phoenix on the same phone. The current draft is restored from local storage and the active session remains in Sheets.
- **Local data cleared**: the active prescription and last durable checkpoint remain in Sheets. Newer unacknowledged local edits cannot be recovered.

Before relying on Phoenix in the gym, make a copy of the live Sheet, run `setupProject()` twice on the copy, compare tab/row counts and representative historical JSON, then complete one throwaway strength session and one cardio session in the deployed app. Exercise Retry, correction, delete/restore, timer backgrounding, full-bank replacement, and Program reordering before inspecting the resulting Sheet rows.
