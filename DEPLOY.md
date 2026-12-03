# Deployment overview

This repository has no build step. Vercel serves `index.html` and executes the three functions under `/api`.

Production deployment must be performed by authorized Course Registration CSDA, GitHub, and Vercel owners. Do not deploy from an unapproved account. The workflow is modeled on H01, but it must not change or connect to H01’s existing Apps Script projects or email flows.

## Required architecture

- New isolated Apps Script project under the authorized Course Registration CSDA Google account
- New separate spreadsheet
- Tabs named exactly `enrollments` and `notifyme`
- Dedicated HMAC secret shared only by Vercel and the new Apps Script project
- Approved public contact email, privacy-policy URL, notice version, and positive retention period
- Vercel Preview verification before Production

See [`PRIVATE-SETUP.md`](PRIVATE-SETUP.md) for the full owner checklist.

## Vercel project settings

- Framework preset: **Other**
- Build command: none
- Output directory: `./`
- Node.js: 18 or newer

Add environment variables separately for Preview and Production. `ALLOWED_ORIGIN` must exactly match the HTTPS origin for that environment.

Start with:

```text
CDA_PRIVACY_APPROVED=false
CDA_SUBMISSIONS_ENABLED=false
```

Do not turn either value on until the privacy owner approves the notice and retention settings and the delivery owner verifies the isolated Sheet and web app.

## Preview verification

Use authorized test identities and verify all of the following:

1. `/api/config` returns `submissionsEnabled: true` only when every required setting is valid.
2. Enrollment appends one row to `enrollments` before the UI shows success.
3. Repeating the same request ID with unchanged details returns the same reference and does not append or email twice; changed details under that ID return a conflict.
4. Guardian confirmation goes only to the guardian; the staff alert goes to the privately configured CSDA inbox.
5. Partial email failure still reports durable storage and records separate delivery states.
6. Notify-me appends to `notifyme`, contains no child name, and sends no immediate email.
7. Wrong signatures, stale envelopes, bad consent versions, changed headers, and rate-limit excesses are rejected.
8. Values beginning with spreadsheet formula characters are stored as text.
9. Disabled or unreachable storage never produces a success screen.
10. Buttons remain legible in default, hover, focus, active, sending, and disabled states.

## Static-only hosts

GitHub Pages and similar static hosts cannot run `/api/config`, `/api/enroll`, or `/api/notify`. They may display the ad, but submissions will remain unavailable. Do not describe a static-only deployment as a functioning enrollment intake.

## Rollback

To stop collection without changing code, set either Vercel or Apps Script `CDA_SUBMISSIONS_ENABLED=false`. The browser will fail closed after `/api/config` refreshes, and Apps Script independently rejects signed writes. Existing H01 production flows remain separate.
