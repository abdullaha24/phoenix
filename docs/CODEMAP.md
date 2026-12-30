# Code map

Where things are and what catches people out. Search for the names; line numbers move. `tests/docs.test.mjs` fails if a name here no longer exists.

## Files

| File | Job |
|---|---|
| `src/Index.html` | Page shell: header, five views, bottom nav, toast, two dialogs |
| `src/Styles.html` | All styling. Colours are variables at the top, dark first, then light |
| `src/Client.html` | Everything in the browser: screens, local drafts, save queue, timer |
| `src/App.gs` | What the browser can call, and every change to the data |
| `src/Domain.gs` | Pure training rules: prescriptions and progression. No database access |
| `src/Storage.gs` | Reading and writing tables, revision numbers |
| `src/Setup.gs`, `src/Config.gs` | Tables, columns, seeds. Changing these needs a tested migration |
| `tools/preview-server.mjs` | Local app with sample data. Its fake server is separate code from `App.gs` |
| `tools/browser-check.mjs` | Drives the app in Chromium: flows, then layout at five widths in both themes |

## Where to change what

| To change | Look at |
|---|---|
| Today | `renderToday`, `dosePreview` |
| Workout screen, one set | `renderWorkout`, `exerciseMarkup`, `attemptMarkup` |
| Logging or undoing a set | `toggleSet` |
| The minus, plus and weight steppers | `stepReps`, `stepWeight`, `typeSetValue`, `patchSetRows` |
| Too hard | `tooHardLabel`. It sets the hold flag on the exercise, read by `classifyExposure_` |
| Rest timer | `startRest`, `timerMarkup`, `patchTimerUI`, `tickTimer`, `toggleTimer`. Size and look: the `.timer` rules in `src/Styles.html`, base first, then each width |
| Starting a workout | `startSession`, `restoreLocalStart`, `discardLocalStart` in the browser, `SESSION_START` in `applyMutationOperation_` |
| Finishing | `openFinish`, `finishStrength`, then `completeSession` on the server |
| Summary after a workout | `openSummary`, `patchSummary`, `outcomeText`; the numbers come from `exerciseOutcome_` on the server |
| Plan tabs | `renderRotation`, `renderWorkouts`, `renderLibrary` |
| The one place to edit a workout | `editWorkout`, `slotMarkup`, `saveWorkoutEditor`, `resetWeights` |
| Progress | `renderSessions`, `viewSession`, `setsLine`, `renderTrends`, then `progressSummary_` on the server |
| Settings | `renderSettings`, `restartExercise` |
| Popups, messages, folded text | `openSheet`, `closeSheet`, `toast`, `more` |
| Next session's weights and reps | `buildPrescription_`, `progressExerciseState_`, `progressManagedState_` |
| Saving | `Sync` and `saveDraft` in the browser, `applyMutationOperation_` on the server |

## Easy to get wrong

- **The workout redraws on every tap.** `renderWorkout` replaces its HTML, so state kept only in the page is lost. Keep it in `App.workout` and call `saveDraft`. One-off effects are added after the redraw, as `popSet` does. Steppers and typing are the exception: they change the numbers in place with `patchSetRows`, because a redraw while he types swallows the tap on Log.
- **New server calls need the fake server too.** Add them to `tools/preview-server.mjs`, or the browser check cannot use them.
- **Popup footers are automatic.** `openSheet` pins the last `.dialog-actions` or `.finish-actions` to the bottom and scrolls the rest.
- **On a phone the timer sits exactly where the bottom menu is**, and the menu is hidden while the workout is open. Same height variable, so messages (`.toast`) clear both.
- **An unlogged set has no result.** The number on its stepper is kept as "picked reps" on the draft, apart from the result, so an unlogged set can never reach history with a value.
- **A workout's own weight step is the "increment" on its item (read by `weightStep`), and is absent when it equals the library step.** It is copied into the prescription at Start (0 means the library step), so finishing and replaying history use the step that workout had. A replaced exercise must drop it.
- **`WORKOUT_UPDATE` compares with the weight the plan started from, not the current one.** Going back to that first weight looks unchanged, so `resetWeights` sends it as `STARTING_WEIGHT_SET`.
- **Main layout changes are at 350, 720 and 1024 px**, with small adjustments at 390, 480 and 1199. Set rows wrap to two lines at 350, and get tighter at 374. From 1024 px the header becomes the sidebar.
- **Browser-check pictures use a fallback font**, because the check blocks the internet. Judge layout there, and lettering in `npm run preview` or the live pictures.
- **Measure popups after their opening animation.** Mid-animation, a 44 px button reads as 43.
- **`src/*.gs` still talks to a Google Sheet.** On Cloudflare that is a stand-in over the database: see [CLOUD.md](CLOUD.md).
