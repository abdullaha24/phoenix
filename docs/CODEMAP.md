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
| Logging or undoing a set | `toggleTargetAttempt`, `commitAttempt` |
| Rest timer | `timerMarkup`, `patchTimerUI`, `tickTimer`, `toggleTimer`. Size and look: the `.timer` rules in `src/Styles.html`, base first, then each width |
| Finishing | `finishStrength`, `reviewEarlyFinish`, then `completeSession` on the server |
| Plan tabs | `renderRotation`, `renderWorkouts`, `renderLibrary`, `editWorkout` |
| Progress | `renderSessions`, `renderTrends`, then `progressSummary_` on the server |
| Settings | `renderSettings`, `saveQuickWeights` |
| Popups, messages, folded text | `openSheet`, `closeSheet`, `toast`, `more` |
| Next session's weights and reps | `buildPrescription_`, `progressExerciseState_`, `progressManagedState_` |
| Saving | `Sync` and `saveDraft` in the browser, `applyMutationOperation_` on the server |

## Easy to get wrong

- **The workout redraws on every tap.** `renderWorkout` replaces its HTML, so state kept only in the page is lost. Keep it in `App.workout` and call `saveDraft`. One-off effects are added after the redraw, as `popSet` does.
- **New server calls need the fake server too.** Add them to `tools/preview-server.mjs`, or the browser check cannot use them.
- **Popup footers are automatic.** `openSheet` pins the last `.dialog-actions` or `.finish-actions` to the bottom and scrolls the rest.
- **Phone timer buttons show icons, but keep their words** for screen readers. The icon follows `data-state` on `.timer`.
- **The set number opens the set's details.** Its control is an invisible strip over the number, at least 44 px wide.
- **Main layout changes are at 350, 720 and 1024 px**, with small adjustments at 390, 480 and 1199. The phone timer reflows at 350, although a test in `tests/client-v3.test.mjs` reads as if it were 390. From 1024 px the header becomes the sidebar.
- **Browser-check pictures use a fallback font**, because the check blocks the internet. Judge layout there, and lettering in `npm run preview` or the live pictures.
- **Measure popups after their opening animation.** Mid-animation, a 44 px button reads as 43.
- **`src/*.gs` still talks to a Google Sheet.** On Cloudflare that is a stand-in over the database: see [CLOUD.md](CLOUD.md).
