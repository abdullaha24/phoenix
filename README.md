# Phoenix

A fast, phone-first gym logger for one person. It opens on today's workout, records sets as you train, and works out the next session's weights. Built with Google Apps Script; the data lives in a private Google Sheet.

**Using it:** open Phoenix on your phone as usual. New versions appear at the same address after a refresh.

**Changing it:** open a Claude Code session on this repo and say what you want, for example "make the rest timer bigger". Claude builds it, tests it, releases it and pushes to `main`. You do not sign in, deploy or run anything.

| Folder | What is in it |
|---|---|
| `src/` | The app. Exactly these files run on Google. |
| `cloud/` | What the Cloudflare version adds ([how it works](docs/CLOUD.md)). |
| `tests/`, `tools/` | Automatic tests, local preview and the release command. |
| `docs/` | [Product rules](docs/PRODUCT.md), [releasing](docs/RELEASE.md), [status and handover](docs/STATUS.md), [code map](docs/CODEMAP.md), [first-time setup and troubleshooting](docs/SETUP.md), [research](docs/RESEARCH.md), [training plan](docs/fitness-plan-and-progression.html), [original brief](docs/brief/). |
| `archive/` | Old releases, reports and screenshots. History only. |
| `AGENTS.md` | The rules Claude follows here. |

| Command | Does |
|---|---|
| `npm run check` | All tests, including the app in a real browser. Never touches Google. |
| `npm run preview` | The app with sample data at http://127.0.0.1:4173 |
| `npm run live` | Which version your phone runs, and whether it matches this repo. |
| `npm run live:check` | Opens the real app at phone size, read-only. |
| `npm run ship -- "what changed"` | Test, release, verify, push. |
| `npm run rollback` | Puts the previous version back. |
