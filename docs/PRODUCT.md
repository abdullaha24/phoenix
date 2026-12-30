# Phoenix: product rules and architecture

Phoenix is a single-user, mobile-first training logger that runs on Cloudflare ([how](CLOUD.md)). It was built for Google Apps Script and Google Sheets, and still uses that code. It uses an ordered rotation of stable workout IDs instead of weekdays and opens directly on the next session.

## Product scope

- Approved Day A → Day B → Day C strength rotation, intended for three nonconsecutive days per week. Seated leg curls follow supported split squats on Day A and back squats on Day B; Day C stays unchanged. Walking is guidance outside the rotation.
- Your selected sets, rep range, load and progression path apply from the first session. There is no programme introduction, exercise exposure ramp, or calibration graduation.
- Strength progression adds the configured load increment after all selected targets are met; double progression builds each set toward the upper range, then adds load and returns to the lower range. The configured exposure frequency is respected. Fixed progression repeats the selected work.
- The same exercise, role and progression path share working load and rep progress across workout days. Primary and secondary work remain separate. Each workout keeps its own selected set count and range.
- Barbell: 20 kg default bar and 2.5 kg minimum plates per side, giving a 5 kg total increase. Dumbbell increments remain per hand and independently editable. Manual loads are preserved exactly; they are never silently rounded.
- Starting-load saves take effect immediately for shared future progression and matching unlogged active sets. Logged sets retain their original targets, actual results and effort. Workout target edits update remaining active work as well as the future plan.
- Change targets can be used repeatedly, including after logging sets. Future progression is enabled by default; an explicit today-only option leaves the future plan unchanged. Reducing sets retains already logged work.
- Actual load and rep overrides count. Uniform working-set loads can earn another automatic increase; mixed working-set loads carry the heaviest logged work-set load forward without an extra automatic increase. Higher actual reps can advance rep targets immediately. Missed targets suggest repeating/reviewing the plan rather than forcing a deload.
- One set is one row: weight, minus, reps, plus, Log. Log records what the row shows, so a hit is one tap and one rep short is two. Seconds and metres step by 5. The weight steps by the step set for that workout, and a new weight carries on to the later sets that are not logged. Both numbers can also be typed. A logged set is green when the target was met and amber when not; its tick undoes it and keeps the number.
- "Too hard, keep 20 kg next time" is one switch per exercise. The next workout repeats the saved weight and targets. It survives reload and can be switched off until the workout is finished.
- Reps left is no longer asked. Values on old sets stay and still count when history is rebuilt: below 2 held the increase, blank did not.
- The behavior migration preserves current loads, custom workouts, rotation and completed history. It removes obsolete ramp metadata, updates equipment increments, and records progression baselines in Audit. It does not reinstall or reseed the live programme.
- Measurement-driven logging supports reps, seconds, and metres without relabelling every result as reps.
- The silent rest timer starts by itself when a set is logged, at that exercise's rest time. Undo does not start or stop it. Tapping the time pauses and resumes; −15 and +15 change it. "Rest complete" stays until the next set. While idle it follows the exercise he touches.
- Plan is the only place to edit workouts, exercises and weights: creation, duplication, archiving, rotation order, sets, reps, weight, weight step, role, rest and progression. Settings holds gym equipment and restarting an exercise paused after pain.
- "Goes up by (kg)" in the workout editor is how much weight that exercise gains, in that workout, when its targets are met. Until he changes it, it follows the exercise's step in the library. Days that share a weight still share it: each day adds its own step. Changing only the step never resets weight or reps. A bodyweight exercise has none.
- Touch/pointer insertion reordering retains stable identities, with Move actions as the accessible alternative.
- Full-bank replacement search ranks compatible choices first but permits any exercise. New choices require unit/dose review and start from the reviewed load and targets immediately.
- One Finish button ends a workout. It says how many sets are logged and offers optional cardio. With nothing logged it asks to skip the day: the rotation advances and nothing is credited. Discard is behind the workout's top menu.
- After saving, a summary shows what was done and, per exercise, what changes next time. Those numbers are the server's own progression result. With no signal the summary shows what was done at once, and the next targets show on Today after the save goes through.
- Historical corrections, soft deletion, and restoration retain audit entries and deterministically rebuild progression without rewinding rotation.
- Cardio records only activity, minutes, and easy/moderate effort, including the recommended 8–10 minute easy finish after strength, added while finishing.
- Progress shows strength trends and weekly cardio minutes.
- Dark and light themes, optimistic local interaction, and persistent active-workout/mutation recovery on the current browser.
- A whole workout, from Start to Finish, works without a connection and is sent when it returns. If another device already has a workout with logged sets, he is asked which to keep.
- Visible Saved, Saving, Retry, and conflict states. Pending writes are serialized, idempotent, and retained through reload; reopening Phoenix is required to resume sync after the tab is closed.
- No nutrition, body measurements, reminders, notes, plate calculator, Smith-machine work, or fixed-path resistance machines.

## Architecture

The app is deliberately dependency-free at runtime. `Client.html` keeps the responsive session store and a serialized localStorage mutation queue. Ordinary edits use `applyMutations()` with operation IDs and entity versions; draft checkpoints return compact patches. Settings/program edits refresh the canonical bootstrap after acknowledgement. The D1 database is the durable source of record; each device keeps a copy so the app opens at once. `Domain.gs` contains the pure prescription and progression rules. Target edits merge into matching unlogged active sets. Logged targets and completed history are preserved.

Tables keep the names and columns of the old Sheet tabs.

## Safety boundary

Phoenix is a training logger, not a diagnostic or clinical clearance tool. Back squat and standing overhead press are the user's preferred movements, not guaranteed safe choices. A tolerable return to back squats should be established with qualified assessment; use an appropriate replacement meanwhile. No loaded deadlift is programmed.

Reported pain that is sharp, electric or spreading, or recorded ratings of at least five, create a persistent progression hold. The next prescription marks that exercise skipped and gives a visible warning. These thresholds are app rules, not medical clearance; other worsening can also matter. Settings can explicitly restart a held exercise at its current load, resuming the selected progression immediately. The app does not implement urgent clinical screening.
