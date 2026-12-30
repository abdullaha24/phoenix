# First-time setup and troubleshooting

Phoenix is already set up. To change or release it, see [CLOUD.md](../../docs/CLOUD.md). This page is for a brand-new copy in another Google account, and for fixing problems.

## A brand-new copy

1. Create a blank Google Sheet. In it, open **Extensions → Apps Script** and copy the Script ID from **Project Settings**.
2. Put that ID in `.clasp.json`, then run `npm ci`, `npx clasp login` and `npx clasp push --force`.
3. In the Apps Script editor run `setupProject` once and approve access. It creates every tab and the A/B/C rotation. Running it again is safe.
4. Choose **Deploy → New deployment → Web app**, execute as **Me**, access **Only myself**. Put the deployment ID in `live.json`.
5. Open the address on the phone, signed in to the same Google account, and add it to the home screen.

## In-app Program setup

Use **Program** to create, rename, duplicate, archive and order workouts; choose rotation membership/frequency; maintain stable exercise slots; and edit roles, ranges, rest, starting loads and progression defaults. Replacement search covers the full active exercise bank. Compatible choices are ranked first; incompatible choices require unit/dose review. Target changes apply to remaining active work and future sessions while preserving logged results.

## Recovery and troubleshooting

- **Phoenix is not set up**: run `setupProject()` from the Sheet-bound Apps Script editor.
- **Schema missing**: rerun `setupProject()`. Do not manually rename tabs or columns.
- **Review conflict**: another tab changed the same entity. Keep the local draft, refresh the durable state, then review and retry the intended change.
- **Retry save**: tap the persistent sync status. Phoenix reuses the same operation IDs, so acknowledged operations are not applied twice.
- **Saving takes longer than expected**: Phoenix keeps the pending operation and retries after a failed or timed-out request; do not recreate the edit.
- **Workout interrupted**: reopen Phoenix on the same phone. The current draft is restored from local storage and the active session remains in Sheets.
- **Local data cleared**: the active prescription and last durable checkpoint remain in Sheets. Newer unacknowledged local edits cannot be recovered.
