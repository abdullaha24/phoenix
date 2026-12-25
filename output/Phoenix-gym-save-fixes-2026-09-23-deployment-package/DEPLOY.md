# Phoenix gym save fixes — deployment handoff

This folder contains the tested Apps Script files. Its `.clasp.json` is configured for the existing Phoenix script.

From this folder:

```sh
clasp push --force
```

Then create a new immutable Apps Script version and update the **existing** web-app deployment to that version (Deploy → Manage deployments → Edit → Version: New version). Keep the existing access settings. Do not deploy `@HEAD`.

Push the complete package together: `Client.html` and `App.gs` share the early-finish confirmation contract. No schema migration or `setupProject` run is required for these fixes.

Local verification: 115 tests and the preview build passed in each mirrored source package. Isolated browser checks passed at desktop and phone widths. Production save, reload, and next-session carryover still need acceptance after deployment.

The live QA residue from the earlier manual test remains untouched. See `../PHOENIX_GYM_SAVE_FIXES_2026-09-23.md` for details.
