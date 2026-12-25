# Moving off Google Sheets: research and recommendation

**Status: built and online as a test copy. The live Google app has not changed.** How it works: [CLOUD.md](CLOUD.md). Progress: [STATUS.md](STATUS.md).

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
| Runs our server code | Yes | [No server code on the free plan](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans), so the saving and progression rules would be rewritten for the browser | Yes, but the page needs another host |

**Recommendation: Cloudflare Workers + D1, plus a copy of the data on each device.** Firebase is second: its offline support is built in, but the rewrite puts progression at risk.

## Result

Measured on 25 December 2026 at the real address, from a cloud machine in the US, with a copy of his data. His phone will differ.

| What | Google | Cloudflare |
|---|---|---|
| Open the app until it is usable | 6.5 to 7.7 s | 0.05 s from the copy on the device, then a 0.25 s check |
| Save a set, in the background | not measured | 0.4 s |
| Start a workout | not measured | 1.1 s |
| Finish a workout | not measured | 0.9 s |

120 rapid requests all succeeded on the free plan.

Cloudflare Access was not used for sign-in: its free plan [asks for a payment method](https://developers.cloudflare.com/changelog/post/2026-11-25-activate-pay-as-you-go-cli-mcp/).
