# Phoenix: rules for agents

Phoenix is Abdullah's own gym logger (Google Apps Script + Google Sheet, used on a phone mid-workout). He is the only user. He gives the command; you build, test, release and push without asking him to do any step.

## Start of a session

1. Work on `main`: `git fetch origin main && git switch main && git merge --ff-only origin/main`. No feature branches or pull requests unless he asks. `npm run ship` releases from `main` only.
2. The start hook installs the tools and restores the Google login. If it says NOT restored, or `npm run live` says the login is missing, attach the private repo named in the `GOOGLE_LOGIN_REPO` environment variable with `add_repo` (read), then run `.claude/hooks/session-start.sh` again. Never ask him to sign in.
3. Run `npm run live`. [Status](docs/STATUS.md) is the handover from the last session and is already loaded with this file; if it is not in your context, read it first. Then read only what the task needs:

| Task | Read |
|---|---|
| Any code change | [Code map](docs/CODEMAP.md) |
| Behaviour or saving | [Product rules](docs/PRODUCT.md) |
| Look and layout | Design below, then [DESIGN.md](DESIGN.md) |
| Training content | [Research](docs/RESEARCH.md), [training plan](docs/fitness-plan-and-progression.html) |
| Releasing, undoing, login trouble | [Releasing](docs/RELEASE.md) |
| The Cloudflare version | [Cloud](docs/CLOUD.md), [why](docs/BACKEND-MOVE.md) |

`archive/` is history. Never take current facts from it.

## From request to live

1. Read the code involved. Check Apps Script, browser or training-science facts against current sources; do not rely on memory.
2. Make the change in `src/`, with a test in `tests/` that fails without it.
3. Run `npm run check`. Look at the changed screen yourself in dark and light: the check saves each main screen to `.artifacts/browser-check/` as `<screen>-390-dark.png`, and the same for `light` and `1440`.
4. Commit, then `npm run ship -- "what changed, in plain words"`. It tests again, tries the new code on Google against the real data, releases, verifies, and pushes `main`. If anything fails it puts the old version back.
5. Open the changed screen's screenshot in `.artifacts/live/`. Then hand over, as below.

A request to change the app includes permission to ship it. Changes to docs, tests or tools need only a commit and push. If he says not to release, stop after step 3 and push.

## Handing over

The next session knows only what is on `main`. After each finished piece of work, and before you stop mid-task:

1. Rewrite `docs/STATUS.md`: what is live, what was done, his decisions, what is next, what was not tested. If work is unfinished, say exactly where it stopped and the next step.
2. Put lasting facts in their one home and link to them: rules here, behaviour in `PRODUCT.md`, code locations and traps in `CODEMAP.md`.
3. Write only what you checked. Commit and push `main`.

## Never

- Never put a login, token, key, personal health detail or live-app screenshot in this repo. **It is public.** Do not name the private repo that holds the login.
- Never change, delete or add rows in the live Sheet, and never run `setupProject()` on it, unless he asks for exactly that. Never test with writes on the live app.
- Never release any other way (`clasp push`, `clasp deploy`, the editor). `npm run ship` is what keeps the address, owner-only access and data safe.
- Never change the deployment ID or widen access beyond "Only myself". Either would break or expose his app.
- Never `import --replace` on Cloudflare once he has logged real workouts there. It overwrites them.
- Never skip or weaken a test to get a release out.

## Code rules

- Fast first: read each Sheet tab once per request, write only changed rows, keep work in memory. No new runtime dependencies.
- Logged sets and finished workouts are history. No change may alter or lose them.
- Every save goes through the queued `applyMutations()` path, with operation IDs and versions, so gym signal drops lose nothing.
- Renaming or reordering Sheet columns, or changing seeds or migrations, lives in `Setup.gs` and `Config.gs`. Those releases need a fresh Sheet copy ([how](docs/RELEASE.md#changes-to-the-sheet)). Migrations must be safe to run twice.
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
