# Phoenix gym saving repair, 30 September 2026

Live release: immutable version 14 at the existing Phoenix URL. Previous release: version 13.

## Verified causes

- Production execution logs repeatedly showed `Active session was not found` in `ACTIVE_DRAFT_CHECKPOINT`. A queued checkpoint for an already closed workout blocked every newer operation in its batch. These late checkpoints are now acknowledged as obsolete without changing closed history.
- The client abandoned an outstanding mutation after 10 seconds, had no automatic retry, and used a 12-second drain limit before Finish. Requests now have a 60-second transport limit, with persisted operation IDs and automatic retry with increasing delays. Reconnection and returning to the page trigger retry.
- Finish used to be a transient request. It is now a locally persisted, frozen completion request, queued behind outstanding changes. A retry uses the same completion key. Closing and reopening the browser preserves the request, although a connection is required to load the app again.
- Adjusting one prescription cloned every exercise from the server snapshot, replacing locally logged results for other exercises. The client now waits for pending changes, replaces only the adjusted exercise, and preserves the remaining draft. Server adjustments also advance the session entity version.
- A successful save followed by a failed view refresh could display a save failure. Confirmed saves now remain confirmed.
- Full programme volume was coupled to exercise calibration. Missing RIR, manual holds, and starting-load resets kept the exercise dose introductory even after six programme workouts. Programme volume and load calibration are now separate. Load increases still require the existing progression evidence.

## Programme result

The real completed workouts are A on 15 and 22 September, B on 16 and 25 September, and C on 18 and 28 September. An additional Day B record on 23 September is prior QA residue, with two logged sets. Incomplete attempts and two separately named QA workouts are also present. No production history was modified during this repair.

The live Day A now shows bench 3×5 at 70 kg, supported split squat 3×8 at 10 kg, seated cable row 3×8 at 60 kg, lateral raise 2×12 at 4 kg each, and triceps pressdown 2×10 at 18 kg. Seated leg curl remains 1×8 at 18 kg because there are no completed seated-leg-curl sets in the authoritative saved set history. Its separate dose ramp is 1/1/1/2/2/2 sets, then 3 from the seventh logged exposure.

Some older completed workouts contain fewer saved sets than their prescription. In particular, the 22 September Day A has no logged bench sets. Missing historical results were not invented or retroactively changed.

## Validation

- 127 automated checks passed in both source mirrors, including offline queue retention, reconnect retry, lost-response replay, edits during an in-flight save, completion restoration after browser restart, post-save refresh failure, conflicts, obsolete checkpoints, and programme-volume reset regressions.
- Browser preview: log bench, adjust a different exercise, confirm bench remains logged, log remaining sets, Finish, and advance to Day B.
- Real Apps Script server acceptance used a separate synthetic Sheet: [Phoenix save acceptance](https://docs.google.com/spreadsheets/d/1DNLb50ouYOyaAHHVuLZW7I-Frpbo6Lt0JPl2EvsKAqs/edit). Full volume, draft save, adjusted prescription/version, complete workout, duplicate completion replay, obsolete checkpoint acknowledgement, and durable next-workout state all passed. Execution completed at 10:57:05 AM Asia/Karachi.
- The temporary server test runner was removed before publishing version 14. Its source remains locally in the ignored tests folder.
- Live production bootstrap verified Saved, Day A, corrected full volume, and the explanatory introduction message.
- Production Meta remains appRevision 177, rotationIndex 0, and no active session. Both source mirrors match. The previous cloud source is backed up in `phoenix-backup-2026-09-30`.
- Actual gym cellular conditions have not been reproduced. Network failure/reconnect behavior was tested through controlled client failures; the real server workflow was tested with Google Sheets.

## Use on the phone

Refresh once with a connection to load the update. Open/start a session while connected. Once loaded, logging and Finish are saved on the device and retried automatically when the page has a working connection. A closed/backgrounded browser cannot guarantee active network syncing; returning to the page resumes it. `On device · retrying` means local persistence; `Saved` means Google acknowledged the save. Do not clear browser storage while changes are pending.

## Research applied

- [Google Apps Script best practices](https://developers.google.com/apps-script/guides/support/best-practices): reduce service calls and batch reads/writes. The spreadsheet handle is reused within each execution, and existing batched writes are retained.
- [Apps Script client/server communication](https://developers.google.com/apps-script/guides/html/communication): asynchronous calls are not ordered automatically. Changes and Finish are serialized.
- [web.dev offline data](https://web.dev/learn/pwa/offline-data): persist changes on the device before synchronization. Phoenix retains its existing local persistence and now includes completion intent and automatic recovery.

Evidence: `phoenix-server-acceptance-2026-09-30.jpg`, `phoenix-live-fixed-2026-09-30.jpg`.
