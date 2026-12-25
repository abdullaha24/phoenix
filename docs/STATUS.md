# Status: read this first

The handover between sessions. It loads automatically. Rewrite it in place, keep it under 60 lines, and delete what is no longer true: Git holds the history.

**Updated:** 25 December 2026

## Now

- **Phoenix runs on Cloudflare.** He tried it on 25 December 2026, said it all works, and switched. Is it online and up to date: `npm run cloud -- status`. How it works: [CLOUD.md](CLOUD.md).
- The old Google app and its Sheet are frozen as a fallback. On switching day both held the same 30 finished workouts, sets, weights and targets.
- No work is in progress.

## Last done

- **ADHD reply rules, 25 December 2026.** The [i-have-adhd skill](../.claude/skills/i-have-adhd/SKILL.md) is copied from `ayghri/i-have-adhd` (commit `658a9d0`, MIT) and loads in every session through `CLAUDE.md`. Checked in a fresh session.
- **Cloudflare version, 25 December 2026.** Same screens and training rules, new database, passkey sign-in, opens from a copy on the device. [Measurements](BACKEND-MOVE.md#result).
- **Restyle, 25 December 2026.** Every screen redesigned from `DESIGN.md` for phone, laptop and PC, in day and night. Visual only. Abdullah saw it live and said it looks fine.
- **Repo and releases, 25 December 2026.** App code moved to `src/`; `npm run ship` tests, releases, verifies and pushes in one command.
- **Smart progression, 14 October 2026.** The current training behaviour ([report](../archive/reports/PHOENIX_SMART_PROGRESSION_2026-10-14.md)).

## Decisions he made

Do not reopen these unless he does.

| Decision | Choice |
|---|---|
| New backend | Cloudflare, and it must stay free |
| Night mode | Ink black, not forest green |
| Headlines and big numbers | Inter semibold (600). He chose this over the weight 900 that `DESIGN.md` asks for |
| Laptop and PC | Sidebar left, sets in the middle, timer and Finish on the right |
| Long explanations | Folded behind a small line. Safety and consequence notes always visible |
| Motion | Quick and subtle |

## Next

- Ask him about an automatic backup outside Cloudflare, for example a weekly file in his Google Drive. Cloudflare's own undo covers 7 days.

## Not tested

- A whole real workout in the gym on the new app. He started and discarded one on his phone. A full workout, lost signal and two devices pass in the browser check.
- Starting a new session needs signal. Opening the app, logging sets and finishing do not; finishing is saved when signal returns.
- Restoring the database with Cloudflare's undo.

## To go back

He opens the old Google app: it holds everything up to 25 December 2026. Workouts logged since then are only in the new one.
