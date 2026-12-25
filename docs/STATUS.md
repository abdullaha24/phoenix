# Status: read this first

The handover between sessions. It loads automatically. Rewrite it in place, keep it under 60 lines, and delete what is no longer true: Git holds the history.

**Updated:** 25 December 2026

## Now

- Phoenix is live and working. Version number and date: `live.json`. Whether the phone matches this repo: `npm run live`.
- No code is in progress. Everything finished is released and on `main`.
- **Going ahead with the Cloudflare move**, because the app is too slow. It must stay free. He created his Cloudflare account and was given steps for an API token (Workers Scripts edit, D1 edit, Account Settings read). Nothing is built yet. Measurements and build order: [BACKEND-MOVE.md](BACKEND-MOVE.md).

## Last done

- **ADHD reply rules, 25 December 2026.** The [i-have-adhd skill](../.claude/skills/i-have-adhd/SKILL.md) is copied from `ayghri/i-have-adhd` (commit `658a9d0`, MIT) and loads in every session through `CLAUDE.md`. Checked in a fresh session.
- **Backend research, 25 December 2026.** Research and a local test only. The app was not changed.
- **Restyle, 25 December 2026.** Every screen redesigned from `DESIGN.md` for phone, laptop and PC, in day and night. Visual only. Abdullah saw it live and said it looks fine.
- **Repo and releases, 25 December 2026.** App code moved to `src/`; `npm run ship` tests, releases, verifies and pushes in one command.
- **Smart progression, 14 October 2026.** The current training behaviour ([report](../archive/reports/PHOENIX_SMART_PROGRESSION_2026-10-14.md)).

## Decisions he made

Do not reopen these unless he does.

| Decision | Choice |
|---|---|
| Night mode | Ink black, not forest green |
| Headlines and big numbers | Inter semibold (600). He chose this over the weight 900 that `DESIGN.md` asks for |
| Laptop and PC | Sidebar left, sets in the middle, timer and Finish on the right |
| Long explanations | Folded behind a small line. Safety and consequence notes always visible |
| Motion | Quick and subtle |

## Next

- When the token exists, collect it with the secure credential form (host `api.cloudflare.com`), never in chat. Then start step 1 of the build order in [BACKEND-MOVE.md](BACKEND-MOVE.md).

## Not tested

- Saving a set on the live app since the restyle. Checks on the live app are read-only on purpose. Locally, the same workout through the old and new versions saved identical sets, weights and targets.
- The restyle on his physical phone, and real gym signal.
- `npm run ship` looks at the live app at phone size only. PC size is covered by the local browser check, and was looked at once on the live app after the restyle.

## To go back

`npm run rollback -- 16` restores the look from before the restyle. The data is not affected.
