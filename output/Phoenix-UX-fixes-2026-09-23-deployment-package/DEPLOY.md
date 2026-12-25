# Phoenix UX fixes — deployment handoff

This folder contains the current tested Apps Script files. Its `.clasp.json` is configured for the existing Phoenix script.

From this folder:

```sh
clasp push --force
```

Then create a new immutable Apps Script version and update the **existing** web-app deployment to that version (Deploy → Manage deployments → Edit → Version: New version). Keep the existing access settings. Do not deploy `@HEAD`.

`Client.html` calls the new `previewWorkout` endpoint in `App.gs`, so push them together. No schema migration or `setupProject` run is required for these UX fixes.

Local verification: 103 tests passed in each mirrored source package. Live save/start carryover still needs acceptance after deployment.
