# Moving off Google Sheets: research and recommendation

**Status, 25 December 2026: proposed. Abdullah has not approved the move.** Nothing in the live app has changed.

## Why Phoenix is slow

Measured read-only on the live app from a cloud machine, three opens. His phone will differ.

| What | Time |
|---|---|
| Open the app until it is usable | 6.5 to 7.7 s |
| `bootstrapApp`, which runs on every open and again after most saves | 3.4 to 4.8 s |
| `previewWorkout`, a tiny reply | 2.6 to 4.0 s |

- Even a tiny reply takes over 2.5 s, so trimming data alone cannot make Apps Script fast.
- The start-up reply is 811 KB. Finished workouts are 692 KB of it. The cache accepts only 95 KB, so it never helps.
- The app shows nothing until that reply arrives. It keeps no local copy to open from.

## Options

Official pages read on 25 December 2026.

| | Cloudflare Workers + D1 | Firebase (Spark) | Supabase (Free) |
|---|---|---|---|
| Free allowance | [100,000 requests a day](https://developers.cloudflare.com/workers/platform/pricing/), [500 MB per database](https://developers.cloudflare.com/d1/platform/limits/) | [50,000 reads and 20,000 writes a day, 1 GiB](https://firebase.google.com/pricing) | [500 MB](https://supabase.com/pricing) |
| Sleeps when unused | No such rule found | No such rule found | [Yes, after about a week](https://supabase.com/docs/guides/platform/free-project-pausing) |
| Free undo for data | [7 days](https://developers.cloudflare.com/d1/platform/limits/) | [Needs the paid plan](https://firebase.google.com/docs/firestore/backups) | Not included |
| Hosts the page | Yes | Yes | [Not as HTML on the free address](https://supabase.com/docs/guides/functions/limits) |
| Runs our server code | Yes, tested below | [No server code on the free plan](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans), so the saving and progression rules would be rewritten for the browser | Yes, but the page needs another host |

**Recommendation: Cloudflare Workers + D1, plus a copy of the data on each device.** Firebase is second: its offline support is built in, but the rewrite puts progression at risk.

## What was tested

All five `src/*.gs` files ran unedited on Cloudflare's local runtime (`wrangler dev`) with a local D1 database and synthetic data. A small adapter replaced the storage functions: load the needed tables, run the existing synchronous code, then write every change in one `DB.batch` transaction.

| Synthetic workouts | Open | Save a starting weight |
|---|---|---|
| 30 | 16 ms | 20 ms |
| 150 | 18 ms | 19 ms |
| 500 | 21 ms | 18 ms |

The open reply was 42 KB, without finished workouts. Sending the same operation twice changed nothing. These times exclude the internet. Only `STARTING_WEIGHT_SET` was tested, not finishing a workout or the other changes.

## Traps for whoever builds it

- **The free plan allows 10 ms of processing per request.** `buildBootstrap_` unchanged takes about 9 ms at 30 workouts and 68 ms at 150. `completedExerciseExposures_` must become one SQL count, and finished workouts must load only when Progress opens. Confirm the real figure on Cloudflare.
- **Do not use Cloudflare Access for the login.** Its free plan [asks for a payment method](https://developers.cloudflare.com/changelog/post/2026-11-25-activate-pay-as-you-go-cli-mcp/). Build a small owner-only login in the Worker.
- Ask for the `apac` [location](https://developers.cloudflare.com/d1/configuration/data-location/) when creating the database.
- Drafts and timers live in browser storage, which does not follow him to a new address. Switch only when no workout is active and the save queue is empty.

## Build order, once approved

1. Worker, D1 and login at a private test address, with a copy of the Sheet data. The live app stays as it is.
2. Open from the device copy first, then refresh quietly. Keep the save queue.
3. Compare every workout, set, weight and next target between old and new. All must match.
4. He tries it on his phone. Then switch, and keep the Sheet untouched as the fallback.
5. Keep a regular export outside Cloudflare. Replace the release rules in `AGENTS.md` and `RELEASE.md`.

He needs to create a free Cloudflare account and give the cloud environment an API token. No card should be needed for Workers and D1; confirm at sign-up.
