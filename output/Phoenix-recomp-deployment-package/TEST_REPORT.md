# Recomp ABC test report

2026-09-15: local tests pass. Live deployment and real Google Sheet migration are not verified.

## Verified

- `npm test`: 87 passed, zero failures.
- Server and client compilation, append-only schema changes, one-time program replacement, backup/audit records, retained history/library, and idempotent installation.
- Exact ABC workouts, introductory doses, separate strength/hypertrophy progression, per-set rep targets, large-jump strength bridge, available-load reductions, missing-effort exclusions, and persistent discomfort holds.
- Barbell loads use a 20 kg bar and 10 kg total increments. Dumbbell increments are independent and configurable per hand.
- Starting-weight changes reset only the matching progression state. Replacements do not inherit the previous exercise's load. Custom library exercises and permanent replacements survive preview reload.
- Twelve simulated preview sessions exercise the introductory phase, ABC rotation, strength bridge and automatic load increase.
- Targeted headed Chromium at 390 x 844: saved bench starting weight 30 kg survives reload; introductory prescription shows 2 x 5 at 30 kg; logging and explicit 2-RIR confirmation persist; strength rest timer is 210 seconds. Body width 375 px does not exceed the 390 px viewport.

## Limits and release checks

The preview uses the actual progression engine but simulated storage. Automated migration tests use an in-memory Sheet repository. These checks do not prove Google authorization, production locks/quotas, two-tab behavior, physical-phone input, or actual Sheet migration.

Before production release, copy the live Sheet and run `setupProject()` twice on the copy. Verify program backup records, retained historical logs and active prescription, three active ABC workouts, and an unchanged second installation. Exercise starting-weight saves, library creation, replacements, session completion and progression in the deployed copy.

No Apps Script push or deployment was performed for this update.
