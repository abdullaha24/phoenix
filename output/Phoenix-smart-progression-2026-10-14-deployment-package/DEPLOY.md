# Phoenix smart progression — 14 October 2026

Already deployed as immutable Apps Script version 15 at the existing owner-only Phoenix web-app URL:

https://script.google.com/macros/s/AKfycbz2Usu73kxRb5i0BMXIjd9jqDKYd8Wp9UPz79RBKXDvVWSWCPqUedoIBx2Q5Hfm238U/exec

Refresh the app once while connected. No setupProject() run, programme reinstall, or manual Sheet editing is needed. The live behavior migration has already been verified.

This complete package preserves the existing `.clasp.json` Script ID, `.claspignore`, manifest, and all nine runtime files. It contains no temporary native acceptance or verification routes.

For a future authorized redeployment from this extracted folder:

```
npx @google/clasp push --force
npx @google/clasp version 'Phoenix smart progression update'
npx @google/clasp deploy -i AKfycbz2Usu73kxRb5i0BMXIjd9jqDKYd8Wp9UPz79RBKXDvVWSWCPqUedoIBx2Q5Hfm238U -V NEW_VERSION -d 'Phoenix smart progression update'
npx @google/clasp deployments
```

Replace NEW_VERSION with the immutable version returned by the preceding command. Preserve this deployment ID, its existing URL, and owner-only access.

Validation: 142 automated checks in both source mirrors, 19 native Apps Script checks on a separate Sheet, phone-size preview checks at 320 and 390 px, and live before/after preservation checks. Actual physical-phone gym reception remains a field check.
