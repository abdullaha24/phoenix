# Status: read this first

The handover between sessions. It loads automatically. Rewrite it in place, keep it under 60 lines, and delete what is no longer true: Git holds the history.

**Updated:** 30 December 2026

## Now

- **Phoenix runs on Cloudflare and is up to date.** Check: `npm run cloud -- status`. How it works: [CLOUD.md](CLOUD.md).
- **He entered a new A/B/C plan himself on 30 December 2026.** Day B is next. Read the live plan before advising. His likes and dislikes: [RESEARCH.md](RESEARCH.md#his-preferences).
- The old Google app and its Sheet are frozen as a fallback. No work is in progress.

## Last done, 30 December 2026

- **"Goes up by (kg)"** for each exercise in each workout, in Plan. Behaviour: [PRODUCT.md](PRODUCT.md).
- **Old barbell weights corrected, at his request.** Until 13 October he counted the bar as 40 kg, not 20. 40 sets in 10 workouts, 15 September to 19 October, are now 20 kg lower. The old values are in the Audit table, and planned weights on those sets still show the old numbers. The 23 September Day B is test data and was left alone.
- **Trends stuck on an old copy: fixed.** If the history download was cut off once, the device never asked again. He confirmed his trends are right now.
- **Docs pruned.** The Google setup guide and the September training plan moved to `archive/docs/`.

## Decisions he made

Do not reopen these unless he does.

| Decision | Choice |
|---|---|
| New backend | Cloudflare, and it must stay free |
| Night mode | Ink black, not forest green |
| Headlines and big numbers | Inter semibold (600), not the weight 900 in `DESIGN.md` |
| Laptop and PC | Sidebar left, sets in the middle, timer and Finish on the right |
| Long explanations | Folded behind a small line. Safety and consequence notes always visible |
| Motion | Quick and subtle |
| Logging a missed set | Minus and plus on every set row. He chose this over a number strip |
| Reps left | Replaced by one "Too hard" switch per exercise |
| Rest timer | Starts by itself, slim bar, bottom menu hidden during a workout |

## Next

- Ask how the new plan and the logging felt in the gym, then fix what he hit.
- Found, not fixed: an abandoned session from September is still marked active in the database. `refreshSharedLoad_` takes the first active session it finds, so changing a weight in Plan during a workout may not reach that workout's remaining sets. It should use the active session id in Meta.
- Ask him about an automatic backup outside Cloudflare, for example a weekly file in his Google Drive. Cloudflare's own undo covers 7 days.

## Not tested

- "Goes up by" and the streamlined logging on a real phone. They passed the browser check at five widths in both themes.
- Delete session and Restore: covered only by a unit test with a stand-in server.
- Cloudflare's 10 ms limit for the finish summary: not measured on the live server.
- Why his phone could not reach Phoenix for a few minutes on 29 December 2026: not known. Start now works without a connection.

## To go back

`git revert` the commit, then `npm run cloud -- deploy`. The old Google app holds everything up to 25 December 2026 only.
