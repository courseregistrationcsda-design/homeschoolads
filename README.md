# Creative Digital Arts Program — Interactive Ad

Interactive web ad and privacy-gated enrollment intake for Cordillera School of Digital Arts’ Creative Digital Arts Program.

The browser UI is static, but submissions require the repository’s Vercel functions and a **new, isolated Apps Script web app** connected to a **separate Google Sheet**. The integration does not use or modify H01’s existing Apps Script, Sheets, triggers, or production email handlers.

## Safety status

Submissions fail closed. They remain disabled until authorized owners privately configure all delivery settings and explicitly approve both privacy gates:

```text
CDA_PRIVACY_APPROVED=true
CDA_SUBMISSIONS_ENABLED=true
```

Placeholders are not enough. `/api/config` reports the public readiness state, and the browser keeps both forms disabled until that endpoint confirms the complete configuration.

## Data flow

```text
Browser
  → Vercel validation, consent checks, strict Origin check and HMAC signing
  → new isolated Apps Script web app
  → separate Google Sheet
       ├─ enrollments
       └─ notifyme
```

### Enrollment

1. The browser sends a UUID request ID, student details, guardian contact details, guardian attestation, privacy-notice version, and the displayed program/price choices.
2. Vercel validates the request and signs a short-lived envelope with a dedicated secret.
3. Apps Script verifies the signature and consent configuration, applies shared rate limits, obtains a script lock, checks the request ID plus payload fingerprint, and appends the record to `enrollments`. Reusing an ID with changed details is rejected instead of returning a misleading receipt.
4. Only after the row is stored, Apps Script attempts:
   - a saved-request confirmation to the **parent/guardian**; and
   - a staff notification to the privately configured CSDA inbox.
5. Email outcomes are stored separately and can be retried by an owner-installed maintenance trigger.

A successful UI state requires `ok: true` **and** `stored: true`. A network failure, timeout, schema error, or unconfigured backend is never converted into local success. The browser does not cache submitted PII in `localStorage`.

Submitting is an enrollment request only. It does **not** hold, reserve, or confirm a seat.

### Program updates

The notify-me form collects only:

- parent/guardian name;
- parent/guardian phone;
- parent/guardian email; and
- the selected program/term interest.

It does not collect a child’s name. Apps Script stores the row in `notifyme` and sends **no immediate email**.

## Repository map

| Path | Purpose |
|---|---|
| `index.html` | Entire interactive UI, consent controls, readiness gating, and truthful success/error states. |
| `api/config.js` | Public non-secret readiness and approved-privacy metadata. |
| `api/enroll.js` | Validates enrollment, signs the webhook, and requires confirmed Sheet storage. |
| `api/notify.js` | Validates and durably saves a program-update request; no email. |
| `lib/config.js` | Fail-closed environment validation. |
| `lib/http.js` | Strict Origin/CORS and request helpers. |
| `lib/validation.js` | Server-side field, consent, UUID, and interest validation. |
| `lib/apps-script.js` | HMAC envelope, keyed abuse hashes, timeout, and storage confirmation. |
| `apps-script/Code.gs` | New isolated Sheet, idempotency, locking, rate limiting, email outcome, retry, and purge logic. |
| `apps-script/appsscript.json` | V8 runtime and least-purpose Apps Script scopes. |
| `apps-script/README.md` | Apps Script owner setup. |
| `PRIVATE-SETUP.md` | Authorized-owner Vercel, Apps Script, and preview checklist. |
| `server.js` | Dependency-free local server mirroring Vercel routes. |
| `tests/` | Node API, signing, validation, configuration, and integration tests. |
| `requirements-dev.txt` | Pinned Python driver for the optional headless browser suite. |
| `tools/tests/browser_integration.py` | Headless browser truthfulness and form-contract checks. |

There is no direct Resend, SMTP, app-password, or Nodemailer path in this integration.

## Run locally

Requirements: Node.js 18 or newer.

```bash
cp .env.example .env
npm run dev
```

Open `http://localhost:8000/?splash=0`.

The example configuration intentionally keeps submissions disabled. That is the expected local state unless a developer points the app at an authorized **local mock webhook**. Never place a live Apps Script URL, webhook secret, Gmail credential, or other secret in source control.

## Tests

Run the dependency-free Node suite:

```bash
npm test
```

Run the headless browser suite in the prepared development environment (or
install the pinned development driver first):

```bash
python3 -m pip install -r requirements-dev.txt  # if choreographer is not already available
CHROME=/path/to/chromium npm run test:browser    # CHROME is optional when auto-detected
```

The browser suite starts only local mock services and sends no live email or Sheet writes.

## Deployment

Vercel is required for the `/api/*` functions. A static-only host such as GitHub Pages can render the page but cannot provide the secure submission flow and must not be presented as a working enrollment deployment.

Authorized owners should follow [`PRIVATE-SETUP.md`](PRIVATE-SETUP.md). In summary:

1. Create a new separate Google Sheet and standalone Apps Script project under the authorized Course Registration CSDA account.
2. Add the private Sheet ID, then run `setupCdaSheets()` to create the exact `enrollments` and `notifyme` schemas.
3. Add Script Properties privately, deploy a new web app, and copy its `/exec` URL.
4. Add the matching Vercel variables—including the approved public contact email—privately for a Preview environment.
5. Keep both approval switches off while testing.
6. Obtain school approval for the public policy URL, notice version, and positive retention period.
7. Verify storage, idempotency, email outcomes, no-email notify behavior, and retention in Preview.
8. Enable Production only after owner approval.

Do not paste secret values into issues, commits, screenshots, chat, or documentation.

## Privacy and retention

- The separate Sheet records the approved notice version and consent time.
- Spreadsheet-formula prefixes are neutralized before values are appended.
- Raw client IP addresses are not stored; Vercel sends only keyed abuse hashes.
- A daily owner-installed trigger purges Sheet rows after the approved retention period, even while new collection is switched off.
- Gmail copies require their own approved mailbox retention process; deleting Sheet rows does not delete email.
- Operational logs use request IDs and delivery states, not submitted names or contact details.

## Existing H01 systems

The email workflow is modeled on H01’s confirmed-storage-first pattern, but this prototype is independently owned by Course Registration CSDA. Use a newly created Apps Script project, Sheet, sender account, staff inbox configuration, webhook secret, and deployment. Do not paste this code into an existing H01 project, reuse an H01 Sheet, or connect to H01 triggers, credentials, or production email handlers.
