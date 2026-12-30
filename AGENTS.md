# Phoenix: rules for agents

Phoenix is Abdullah's own gym logger (Cloudflare Workers + D1, used on a phone mid-workout). He is the only user. He gives the command; you build, test, release and push without asking him to do any step.

## Start of a session

1. Work on `main`: `git fetch origin main && git switch main && git merge --ff-only origin/main`. No feature branches or pull requests unless he asks. Releases are made from `main` only.
2. Run `npm run cloud -- status`. [Status](docs/STATUS.md) is the handover from the last session and is already loaded with this file; if it is not in your context, read it first. Then read only what the task needs:

| Task | Read |
|---|---|
| Any code change | [Code map](docs/CODEMAP.md) |
| Behaviour or saving | [Product rules](docs/PRODUCT.md) |
| Look and layout | Design below, then [DESIGN.md](DESIGN.md) |
| Training content | [Research and his preferences](docs/RESEARCH.md). His plan itself is only in the app: read it live |
| Server, database, sign-in, releasing, undoing | [Cloud](docs/CLOUD.md), [why Cloudflare](docs/BACKEND-MOVE.md) |
| The old Google app, kept as a fallback | [Old releases](docs/RELEASE.md) |

`archive/` is history. Never take current facts from it.

## From request to live

1. Read the code involved. Check Cloudflare, browser or training-science facts against current sources; do not rely on memory.
2. Make the change in `src/` or `cloud/`, with a test in `tests/` that fails without it.
3. Run `npm run check`. Look at the changed screen yourself in dark and light: the check saves each main screen to `.artifacts/browser-check/` as `<screen>-390-dark.png`, and the same for `light` and `1440`.
4. Commit, then `npm run cloud -- deploy`. It tests again, publishes, checks the address answers and strangers get nothing, and pushes `main`.
5. Then hand over, as below. A new version shows the second time he opens the app: tell him.

A request to change the app includes permission to ship it. Changes to docs, tests or tools need only a commit and push. If he says not to release, stop after step 3 and push.

## Handing over

The next session knows only what is on `main`. After each finished piece of work, and before you stop mid-task:

1. Rewrite `docs/STATUS.md`: what is live, what was done, his decisions, what is next, what was not tested. If work is unfinished, say exactly where it stopped and the next step.
2. Put lasting facts in their one home and link to them: rules here, behaviour in `PRODUCT.md`, code locations and traps in `CODEMAP.md`.
3. Write only what you checked. Commit and push `main`.

## Never

- Never put a login, token, key, personal health detail or live-app screenshot in this repo. **It is public.** Do not name the private repo that holds the login.
- Never change or delete rows in the online database by hand, and never test with writes on the live app. His data is only there and on his devices.
- Never erase his workouts by copying the old Sheet in again. `import` refuses; do not work around it.
- Never touch the old Google app or its Sheet: no release, no edits, no deletion. They are the fallback from the day he switched.
- Never open data to anyone without a passkey. Give a setup link only to him.
- Never skip or weaken a test to get a release out.

## Code rules

- Fast first: read only the rows a request needs, once, and write only changed rows. Cloudflare's free plan allows 10 ms of processing per request. No new runtime dependencies.
- Logged sets and finished workouts are history. No change may alter or lose them.
- Every save goes through the queued `applyMutations()` path, with operation IDs and versions, so gym signal drops lose nothing.
- Tables and columns are listed in `src/Config.gs`. The online database does not change by itself when that list changes: write and test the migration first, and make it safe to run twice.
- Errors must say what happened and what to do next, in plain English.
- Keep it simple. This is a one-person app: no abstractions, settings or features he did not ask for.

## Design

It should feel like Apple made it: calm, obvious, thumb-friendly, no clutter. 44 px touch targets, no sideways scrolling at 320 px, dark and light both correct. The look follows `DESIGN.md` with his choices of 25 December 2026: sage day mode, ink-black night mode, lime as the only accent, Inter semibold (600, not 900) for headlines and numbers, a sidebar with the timer on the right from 1024 px, long explanations folded, quick subtle motion. Safety and consequence notes are never folded. Colours are the variables at the top of `src/Styles.html`.

## Training content

Act as an experienced strength coach. Base programme changes on current sports science with links, note them in `docs/RESEARCH.md`, and follow the safety boundary in `docs/PRODUCT.md`. His selected sets, reps and loads always win over the algorithm.

## Talking to Abdullah

He has ADHD. Every reply, in every session, follows the [i-have-adhd skill](.claude/skills/i-have-adhd/SKILL.md). `CLAUDE.md` loads it, so it is already on: he never has to type a command. If its text is not in your context, read it before your first reply. It turns off only when he says "stop adhd mode", and only for that session.

For a big visual change he likes to be interviewed first: one question at a time in pop-ups, with pictures and your recommendation, then a final plan to approve.

Short, plain English: what changed, whether it is live and checked, and anything he must decide. Say plainly when something failed or was not tested. Do not guess.

His original brief is kept word for word in `docs/brief/`. Where it describes manual steps (pasting a script ID, deploying by hand, an `output` folder), this file replaces it.
