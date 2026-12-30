# Status: read this first

The handover between sessions. It loads automatically. Rewrite it in place, keep it under 60 lines, and delete what is no longer true: Git holds the history. **Updated:** 30 December 2026

## Now

- **Phoenix runs on Cloudflare.** Is it online and up to date: `npm run cloud -- status`. How it works: [CLOUD.md](CLOUD.md).
- **The streamlined version is live** (released 25 December 2026). He started a real workout on it on 29 December 2026: ask how it felt before changing more.
- The old Google app and its Sheet are frozen as a fallback. No work is in progress.

## Last done

- **Old trends stayed on a device, fixed 30 December 2026.** He still saw wrong trends after the correction below. The server was right. If the history download was cut off once, the device never asked again. That this happened on his phone is likely, not proven.
- **Weight step per workout, 30 December 2026, at his request.** The workout editor in Plan has "Goes up by (kg)" for each exercise. Behaviour is in [PRODUCT.md](PRODUCT.md).
- **Old barbell weights corrected, 30 December 2026, at his request.** Until 13 October he counted the bar as 40 kg, not 20. 34 barbell sets in the 9 workouts from 15 September to 11 October, and squat and overhead press on 19 October (6 sets, now 40 and 35), are 20 kg lower, saved with the app's own `correctSession`. Rehearsed on a copy first: no next target moved. Left alone: the 23 September Day B, which is test data. Planned weights on those old sets still show the old numbers.
- **Training review, 30 December 2026.** Plan he chose: Day A glute press becomes leg press 3 x 8–12; Day B assisted chin-up becomes seated leg curl 3 x 8–12, squat 4 sets; Day C split squat 4 sets, glute press becomes dumbbell curl 3 x 10–15 (suggested, he has not confirmed). He keeps bench and both overhead presses as they are. He dislikes glute press, glute bridge, assisted chin-ups and lateral raises. His gym has a leg press.
- **Start without a connection, 29 December 2026.** In the gym, Start failed with "No connection to Phoenix". The server was healthy and nothing had been released since the 25th, so his phone's network could not reach it; which network, and why, is not known. Start now works from the copy on the phone and is sent later, like a logged set.
- **Streamlining, 25 December 2026.** He used the app, was interviewed, and approved every part below. Behaviour is in [PRODUCT.md](PRODUCT.md).
  - Set row: weight, minus, reps, plus, Log. A hit is 1 tap, one rep short is 2, no keyboard. Tap the weight to change it; the change carries to later unlogged sets.
  - Reps left is gone from the workout. One switch per exercise, "Too hard, keep this weight next time", uses the existing hold rule. `src/Domain.gs` did not change.
  - The rest timer starts when a set is logged. One slim bar with −15 and +15; tap the time to pause. The bottom menu hides during a workout.
  - Exercise card: name and one line. Menu: Replace exercise, Change targets, Report pain.
  - One Finish button, one sheet, then a summary of what was done and what changes next time. Cardio is an optional line on that sheet. Nothing logged asks "Skip this day?".
  - Plan is the only place to edit workouts, exercises and weights. Settings holds gym equipment and restarting an exercise paused after pain.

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

- Ask how the new logging felt in the gym, then fix what he hit.
- Found, not fixed: an abandoned session from September is still marked active in the database. `refreshSharedLoad_` takes the first active session it finds, so changing a weight in Plan during a workout may not reach that workout's remaining sets. It should use the active session id in Meta.
- He is putting that plan into the app himself. Do not enter it for him; read the live plan before advising.
- Ask him about an automatic backup outside Cloudflare, for example a weekly file in his Google Drive. Cloudflare's own undo covers 7 days.

## Not tested

- The new version on a real phone, with a real on-screen keyboard, in a real workout. It passed the browser check at five widths in both themes, and was looked at by eye at 320, 350, 360, 390 and 1440 px.
- The live screens after this release: opening them needs his passkey. `status` confirmed the page online matches the repo.
- Delete session and Restore: covered only by a unit test with a stand-in server.
- Cloudflare's 10 ms limit for the new finish summary. It is a small calculation per exercise with no extra reads, but it was not measured on the live server.
- Why his phone could not reach Phoenix on 29 December 2026, on strong Wi-Fi. It reached it minutes later, at 13:57 UTC, and saved a start. Eight test connections inside Pakistan all reached `workers.dev`, so a general block is unlikely. Cloudflare's status page listed its Karachi and Lahore data centres as under maintenance, which can send traffic a longer way round: likely, not proven.

## To go back

A bad release: `git revert` the streamlining commits, then `npm run cloud -- deploy`. His data is not changed by this release. The old Google app holds everything up to 25 December 2026 only.
