# Phoenix live UX audit — 23 September 2026

## Scope and evidence

Tested the open production `/exec` app in Chrome as a user, at the normal desktop size and a 390 × 844 mobile viewport. I visited Today; Program > Rotation, Workouts, and Exercise library; Progress > Sessions and Trends; and Settings. I opened workout editing, permanent replacement, exercise editing/creation, completed-session details, and result editing. The observations below come from the visible app, not source code.

I did not save a production workout replacement or start a new session. A draft substitution was discarded, and a reload confirmed Today still showed the original Day B exercise. Therefore **persistence and the next-session effect of a saved exercise change remain unverified**. The header's “Saved” label is not proof of this behavior. No production records were intentionally changed by this audit.

## Findings, in priority order

### P1 — Workout editor keeps incompatible dose when exercise changes

**Steps:** Settings > Day B > Manage workout. In the Seated leg curl slot, choose “Side plank regression (seconds).”

**Observed:** The slot still shows accessory, Double progression, 3 sets, **reps range 8–12**, 120 seconds rest, and the former starting load. “Save workout” remains available. The selected exercise is explicitly measured in seconds, so the form is internally contradictory before save. No visible review explains which inherited values will carry over or be recalibrated. I discarded the draft; I did not establish whether saving is rejected or would persist these values.

**User impact:** A normal edit appears ready to save even though the dose and unit do not describe the selected exercise. This is the most direct source of uncertainty about exercise changes.

### P1 — Session details display blank reps as zero

**Steps:** Progress > Sessions > View the completed Day A session dated 23 Sept 2026 > Edit results, then compare with session details.

**Observed:** The detail view lists Bench press sets 1–3, Supported split squat sets 1–3, and Seated leg curl sets 1–3 as “0 reps.” In Edit results, the corresponding rep fields are blank. The session summary says “Complete · 7 work sets,” while the detail view lists 16 prescribed set rows, including the blank ones rendered as zero.

**User impact:** A blank/unlogged set reads as an attempted zero-rep set. The detail view does not clearly distinguish prescribed, skipped, and completed sets, so it can undermine trust in history and progression.

### P1 — Saved-change carryover has no clear proof in the UI

**Steps:** Compare Settings > Starting weights, Settings > Manage workout, and Today’s Day B preview.

**Observed:** Today shows Standing barbell overhead press at **40 kg**. Settings > Starting weights also shows **40 kg**, but the Day B workout editor shows **20** in that slot’s “Starting load” field. The workout editor says changes affect future sessions, yet its starting-load field is neither identified as the original seed nor related visibly to the current 40 kg prescription. The user has no post-save preview, version, or explicit effective-date summary for a changed exercise. A compatible permanent replacement offers a review screen; the general workout editor does not.

**Limit:** The 20/40 difference may be intentional historical seed versus current progressed load. The finding is the unexplained discrepancy and missing carryover proof, not a confirmed calculation error.

### P2 — Result editor lacks context for each row and column

**Steps:** Progress > Sessions > View completed Day A > Edit results.

**Observed:** The top of the editor shows repeated set numbers and three numeric columns, but no visible exercise names or column headings. Blank numeric fields have no on-screen meaning. The accessibility view likewise exposes many unlabeled steppers. The fixed footer occupies the bottom while rows continue inside a scroll area.

**User impact:** It is easy to edit the wrong exercise or confuse load, reps, and reps-left values, especially on a phone.

### P2 — Replacing through Settings has no back path to the candidate list

**Steps:** Settings > Day B > Swap > Seated leg curl > Choose Lying leg curl.

**Observed:** The review screen has Cancel and Apply replacement, but no Back to results or Change exercise action. Cancel exits to Settings, so trying another candidate requires restarting the Day B swap flow and selecting the slot again. The same flow does provide a helpful review of load, sets, range, and rest for this compatible choice.

### P2 — Introductory dose versus configured dose is not explained at point of use

**Steps:** Compare Today’s Day B preview with Settings > Manage workout for Day B.

**Observed:** Today presents 2 × 5 overhead press, 2 × 8 squat, and 1 × 8 leg curl. The editor shows 3, 3, and 3 sets respectively, with wider configured rep ranges. Today gives no visible stage label or explanation of when these values reach the configured dose. A user editing the plan cannot tell whether the edit took effect or whether an introduction rule overrode it.

### P2 — Progress trend conflicts with other visible load values

**Steps:** Progress > Trends; compare Supported split squat with Settings and the 23 Sept Day A session.

**Observed:** Strength trends shows Supported split squat at **0 kg**. Settings shows a **10 kg** starting weight, and the session detail has 10 kg for its prescribed split-squat rows (with blank reps). This may reflect a rule that excludes uncompleted sets, but the trend does not explain why zero appears instead of “no completed result.”

### P3 — Workout management is buried and split across two places

**Steps:** Open Settings on a phone and look for exercise changes; compare Program > Workouts.

**Observed:** Settings begins with 19 starting-weight inputs across Day A/B/C before Workouts. The workout cards in Program show only name and item count; tapping the Day B title has no effect, while the “•••” button opens the edit/duplicate/archive actions. Settings offers both Manage workout and Swap, while Program exposes management through the ellipsis. The two paths do not explain which edit method to choose.

**User impact:** The route to changing an exercise is difficult to discover and the parallel edit paths appear to have different review safeguards.

## Route coverage and limits

| Surface | Checked | Result |
|---|---|---|
| Today | Next-workout preview, desktop/mobile layout | Day B preview loads; original Seated leg curl remained after draft discard and reload. Start-session flow not exercised to avoid creating a real record. |
| Program > Rotation | Current A/B/C order and controls | Displayed correctly; reorder/remove/add mutations not saved. |
| Program > Workouts | Cards, action menu, editor | Actions open; Day B title itself is inert; edit draft exposed unit/dose issue. Create/duplicate/archive not saved. |
| Program > Exercise library | List, search empty state, filters, edit form | Search gave a clear “No exercises match” state and Clear filters worked. Exercise creation/edit forms opened; no item saved. |
| Progress > Sessions | List, completed detail, result editor | Found blank-as-zero and editor-context issues. Existing results were not modified. |
| Progress > Trends | Strength and cardio summaries | Noted split-squat 0 kg ambiguity; no chart interaction needed. |
| Settings | Starting weights, equipment copy, workout editor, swap, library entry, appearance | Major edit-flow issues above. Starting weights and theme were not intentionally saved as a test. |
| Mobile | Today and Program at 390 × 844 | Main navigation and Today Start session remained reachable; Settings requires substantial scrolling to reach workout management. Full mobile dialog edge-case sweep remains open. |

## What would establish carryover confidence

Use a disposable test workout or a deliberately approved live change, then record the visible values at four checkpoints: immediately after Save, after a full reload, in Today’s next-workout preview, and inside the newly started session. Also verify whether the old and new exercise histories and progression remain separate. This audit did not cross that save/start boundary in the live account, so it cannot certify those outcomes.
