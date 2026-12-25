# Status: read this first

The handover between sessions. It loads automatically. Rewrite it in place, keep it under 60 lines, and delete what is no longer true: Git holds the history.

**Updated:** 25 December 2026

## Now

- Phoenix is live and working. Version number and date: `live.json`. Whether the phone matches this repo: `npm run live`.
- No work is in progress. Everything finished is released and on `main`.

## Last done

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

- Nothing agreed. Ask him what he wants.

## Not tested

- Saving a set on the live app since the restyle. Checks on the live app are read-only on purpose. Locally, the same workout through the old and new versions saved identical sets, weights and targets.
- The restyle on his physical phone, and real gym signal.
- `npm run ship` looks at the live app at phone size only. PC size is covered by the local browser check, and was looked at once on the live app after the restyle.

## To go back

`npm run rollback -- 16` restores the look from before the restyle. The data is not affected.
