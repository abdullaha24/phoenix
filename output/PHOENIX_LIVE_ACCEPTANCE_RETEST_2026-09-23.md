# Phoenix live acceptance retest — 23 September 2026

**PASS / SHIP for ordinary gym use.** The core daily workflow passed on the freshly deployed live app. The previous workout-save, partial-finish, empty-draft, and trend-context issues are resolved in the paths exercised. Remaining findings are polish; no release blocker was found under the requested pragmatic usability standard.

## Evidence and scope

Tested the user's existing Chrome Phoenix `/exec` tab through visible UI and computer use, at normal desktop size and 390 × 844. No code, backend endpoints, local preview, or developer console was used. The deployment URL was the existing `script.google.com/macros/s/AKfycbz2Usu73kxRb5i0BMXIjd9jqDKYd8Wp9UPz79RBKXDvVWSWCPqUedoIBx2Q5Hfm238U/exec`.

The UI does not expose an Apps Script release number. Fresh deployment behavior was established directly: new local-draft creation copy, functioning saved-version preview, unfinished-set review, and expanded contextual Trends were present. This report certifies those live behaviors, not an inferred deployment version.

## End-to-end scenarios

| Journey | Actual result |
|---|---|
| Baseline | Today Day C next, rotation A → B → C. Existing `New strength workout` from earlier QA was still empty. |
| Edit/save a workout | Reused that empty artifact as `QA acceptance 23 Sep`; selected Side plank regression, 2 sets, 20–30 seconds, 60 s rest. Save showed Waiting for confirmation, then **SAVED · WORKOUT VERSION 2**, confirmed 2×20/20 seconds and explicit next-start effect. |
| Reload persistence | Reloaded. Named QA workout persisted; adding it to rotation exposed the same prescription in Today. |
| Rotation controls | Added, reordered, temporarily removed/re-added Day C, and repeated QA workout. Reordering preserved the current next-workout identity. Both QA rotation items were removed afterward. Reload verified original A → B → C and **Day C next**. |
| Start and actual logging | Started named QA session. Logged actual 25 seconds in first side-plank set; the card correctly said Target met. Started 60-second rest timer. |
| Future plan edit during active workout | Settings → QA Manage workout changed side plank to Glute bridge. Units changed from seconds to reps and progression changed to Double progression; saved dose 2 sets, 8–12 reps, 0 added kg, 60 s rest. **Saved version 3** preview confirmed 2×8/8 at 0 kg. |
| Active snapshot protection | Reloaded and resumed. Active workout still had the original side plank 2×20, actual 25 seconds, second set Not logged. The future Glute bridge edit did not rewrite it. Rest timer reached Rest complete across navigation/reload. |
| Partial completion safeguards | Finish with 1/2 sets logged showed **Review unfinished sets**, identified set 2, and explained Complete + advance. **Keep logging** returned without finishing. Reopening and selecting **Finish early and advance** completed the named QA session deliberately. |
| New-session carryover | Next repeated QA workout in Today and actual Start contained **Glute bridge 2×8/8 at 0 kg,60 s**, exactly the saved future prescription. |
| Phone-size normal logging | At390 × 844 logged first Glute bridge target 8, actual 7 on second set, and Confirm 2+ reps left. Actual7 was correctly Below target. Both sets logged allowed normal Finish. |
| History integrity | Two named QA sessions appeared: side plank1 logged/2 prescribed, and Glute bridge2 logged/2 prescribed. Glute history showed0 kg×8 and0 kg×7. Existing main-program history was not edited. |
| Historical correction | Edited only the newly created QA Glute bridge set 2 from7 to 8. Save completed with **Results updated; progression rebuilt**. Reopened details showed8 reps on both sets. |
| Trends | Latest logged set is now explicit; exercise role, progression method, date, workout and set are visible. Expandable recent-set table explains actual results versus current working load. Corrected QA Glute result 8 appeared; timed side plank showed Bodyweight×25 seconds. |
| Cancel new workout | Create workout explicitly says local draft until Save. Cancel returned to the same four-workout list; no additional empty workout appeared. |
| Final state | Normal viewport restored; no active session; Today left open at Day C. Day C preview loads/doses matched baseline. |

## Remaining polish

### P3 — Result correction has weak pending feedback

Steps: Progress → latest QA Glute bridge session → Edit results → change set 2 reps 7→8 → Save edits.

The editor and Save edits button initially stayed visually unchanged while the asynchronous save was pending. This appeared inert briefly, but it did succeed: dialog closed, status said Results updated; progression rebuilt, and reopening showed8 reps. Add the same Saving/disabled feedback used by workout saving. **Not a failed save or release blocker.**

### P3 — Timed-exercise copy uses repetition/load language

The side-plank session correctly accepted and displayed seconds, but the introduction text still said keep about 3 good reps left and loads stay the same. Settings described its bodyweight slot with a +5 kg increment. This is generic wording that does not fit a timed bodyweight exercise; no incorrect seconds value or functional logging failure was observed.

### P3 — Completed rest timer still offers Pause

After the 60-second rest elapsed and the session was resumed, the timer correctly read Rest complete while its control remained Pause. Minor control-label polish.

### P3 — Save completion can override interim navigation

If navigating to Progress while Finish is still completing, the late completion can return the content to Today. Another Progress click works. Waiting for workout-save completion avoids it; no data loss was observed.

## QA records and restoration

This retest added **two clearly named QA sessions**, both dated 23 Sept:

1. `QA acceptance 23 Sep`: side plank set 1 actual 25 seconds; set 2 unlogged; deliberately finished early.
2. `QA acceptance 23 Sep`: Glute bridge0 kg×8 for both sets, RIR 2 on both. Second set was originally 7 and corrected to 8 to test historical editing.

The prior empty `New strength workout` was renamed/reused as `QA acceptance 23 Sep`, currently containing Glute bridge 2 sets,8–12 reps,0 kg seed,60 s rest. It remains in the workout library **outside rotation**. Both temporary QA rotation entries were removed. **A → B → C and Day C next were verified after a full reload.** No main-program exercise or starting load was changed, and no history was deleted.

Earlier QA residue remains separate: the 23 Sept Day B Complete 2-set session from the previous run. This retest did not remove or change it. QA activity can still contribute to general session counts and the isolated side-plank/Glute progression/history; it is documented rather than silently deleted. Final Day C prescription was visibly unchanged from this retest's baseline.

## Acceptance limits

No actual elapsed weeks were simulated. Long-term overload, deload/recovery decisions, offline queue recovery, cardio logging, and the separate permanent-Swap commit flow were not exhaustively retested. The normal Manage workout exercise-change path, persisted confirmation, active-session protection, next-start carryover, history correction and rotation were tested end to end. These limits do not constitute a failure under the user's requested 90%-usable release threshold.

**Recommendation: ship/use this deployment.** Keep the remaining copy and pending-state feedback fixes for routine polish.
