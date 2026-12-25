# Phoenix live gym acceptance — 23 September 2026

**NOT READY.** Manual testing of the user's open deployed Apps Script `/exec` in Chrome found a blocking workout-save failure. No source code or backend endpoints were inspected or invoked. All observations below came from visible UI actions, accessibility state, and screenshots through computer use.

## Baseline and test residue

- Initially Today showed Day B next. Rotation was Day A → Day B → Day C.
- Seven sessions existed: 23 Sept Day A complete/7 sets; 21 Sept C, B, A incomplete/0 sets; 18 Sept C complete/8; 16 Sept B complete/7; 15 Sept A complete/6.
- Test residue: one **New strength workout**, strength/0 items, created when Create workout was clicked. The attempted QA name and dose never saved. This workout was not added to rotation.
- Test residue: one **23 Sept Day B, Complete, 2 work sets**. OHP set 1 is **37.5 kg × 4, reps left 2**. OHP set 2 is **40 kg × 5, reps left blank**. Nine other prescribed sets remain Not logged. Today consequently now shows **Day C**. These are QA results, not an actual gym workout.
- No existing historical results were edited or deleted. No permanent replacement, starting-load change, or rotation edit was saved. No recovery/deletion was attempted because its effect on progression and rotation was not established.
- Temporary 390 × 844 viewport was reset to the normal size.

## Meaningful findings

### P1: Save workout does nothing; edited name and exercise disappear after reload

Reproduction:

1. Plan → Workouts → Create workout.
2. Name it `QA gym test 23 Sep`; Add exercise; choose Dumbbell curl (each).
3. Set 2 sets, 8–10 reps, 60 seconds rest, 5 kg each seed.
4. Click Save workout. The same editor remains visible. There is no loading state, confirmation preview, validation message, or error.
5. Wait, inspect the whole editor including its top, and click Save workout again. Same result.
6. Reload. Plan → Workouts shows **New strength workout / strength · 0 items**, not the entered QA workout.
7. Open that persisted empty workout, change only its name to `QA gym test 23 Sep`, and click Save workout. Again there is no visible response. Reload discards the rename.

Expected: save the valid draft and show the promised persisted preview, or visibly explain why it cannot save. This blocks the central requirement to change a workout and trust its future prescription. Scope: confirmed for new workout and rename-only edit of that new empty workout; saving original Day A/B/C was not tested.

### P2: Create immediately leaves an empty workout even though editing was abandoned

The initial Create workout click persisted `New strength workout / 0 items` before a successful Save. Reload after the failed draft did not remove it. A user trying to create or cancel a workout can accumulate empty records. There was no visible indication before the draft that creation itself had already committed.

### P2: Finish workout accepts a largely unlogged workout without review

Started Day B, logged only the two OHP sets above, and clicked Finish workout to inspect completion safeguards. It immediately entered Saving, then saved **Complete · 2 logged sets · 11 prescribed**, with no missing-set warning or review. Today advanced to Day C.

This is confirmed behavior, not proof of a progression calculation bug. Users can intentionally finish early, but a gym user can also mistakenly finish with nine unlogged sets and move to the next workout. A missing-set summary or explicit early-finish choice would make the consequence clear. The test could not be rolled back through an established safe UI flow.

### P2: Trends still gives insufficient context for week-to-week interpretation

The new explanatory text correctly says it uses logged completed sets and excludes starting loads/unlogged sets. However the visible strength summaries and bars do not identify whether the displayed load is latest, best, or another statistic, and the bars have no visible dates/reps/role context. Examples: incline bench summary is 50 kg while its current working load is 40 kg; split squat remains 0 kg. No calculation fault is established, but these outputs are hard to use to assess progression or identify which session needs correction.

## Verified working behavior

- Today displays introductory set notes. Day B preview matched the actual started prescription: OHP 2×5 at 40; squat 2×8 at 40; curl 1×8 at 10; pulldown 2×8 at 60; incline bench 2×8 at 40; dumbbell curl 2×10 at 10 each.
- Started Day B successfully; Start disabled itself as Starting during the server request.
- Edited actual OHP reps, decimal weight, and reps left. Logged target on the second set. The final displayed actual values were correct.
- Reload → Today In progress → Resume preserved both actual results and the prescription.
- Rest Start changed to Pause, counted down from 3:30, and continued after reload/resume (2:55 visible).
- Completed session details correctly show the two logged results and the other nine sets as **Not logged**, with 2 logged/11 prescribed summary. The blank-as-zero defect is fixed for this new session.
- Edit results gives exercise and set headings plus load, actual reps, and reps-left labels. Saved RIR 2 was visible in the editor. The editor was canceled without changes.
- Settings puts workout management above current working loads. Day B editor explains seed 20 versus current working load 40 for OHP and squat; seed 10/current60 for pulldown. This resolves the prior unexplained seed/current difference.
- Permanent replacement review of Seated leg curl → Side plank regression correctly shows seconds, bodyweight load 0 disabled, 2 sets, 30–30 range, 60s rest, and fresh calibration explanation. Change exercise returns to the candidate list. No replacement was applied.
- Exercise library search `leg curl` returned exactly four relevant curl variants.
- At 390×844 Settings management controls are reachable; the workout editor body scrolls to its final fields and Add exercise, while Cancel/Save remain in a separate footer. No footer overlap blocked fields. Normal viewport restored.

## Acceptance limits

The inert Save workout prevented constructing the intended isolated QA program and establishing persisted editor preview, reload confirmation, and next-session carryover. No permanent swap was committed. No successive-session progression, actual elapsed-week transition, rotation mutation, historical correction save, cardio logging, or offline recovery was certified. Local test claims were not treated as live evidence. Multi-week progression remains an open acceptance requirement.

The browser automation encountered a stuck JavaScript discard confirmation while leaving a dirty draft. The dialog API reported no dialog despite the tool interruption. Reload cleared it. This is recorded as a tooling limitation, not an app defect.

## Required next acceptance pass

After workout-save recovery, use an isolated named QA workout and verify: save → persisted preview → reload → next-session prescription; compatible and incompatible permanent replacement; active-session snapshot preservation; successive completion and failed-target progression; historical correction effects; and safe removal/reversal of QA sessions without changing the user's intended next workout. The two residual QA records above must be accounted for before ordinary training resumes.
