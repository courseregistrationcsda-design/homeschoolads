# Authorized-owner setup — isolated Creative Digital Arts intake

This guide contains no secret values. Complete it privately in the authorized Course Registration CSDA Google and Vercel accounts. The email workflow is modeled on H01, but this prototype uses no H01 account, Sheet, script, trigger, credential, or inbox. Do not paste deployment URLs, webhook secrets, Google credentials, Vercel tokens, or test-family data into chat, commits, issues, or screenshots.

## 1. Confirm approvals and ownership

Before enabling any real collection, record the owners who approve:

- the public privacy-policy URL;
- the privacy-notice version;
- the positive Sheet retention period;
- the Course Registration CSDA account allowed to own the data and send guardian/staff emails;
- the approved public contact email; and
- the approved CSDA staff inbox.

Production must remain disabled until these items are approved.

## 2. Create a separate Sheet

While signed in to the authorized Course Registration CSDA Google account:

1. Create a new blank Google Sheet specifically for this Creative Digital Arts intake.
2. Do not reuse an enrollment, marketing, or operational Sheet.
3. Copy the spreadsheet ID from its URL and store it privately.
4. Restrict Sheet sharing to approved Course Registration CSDA staff.
5. Do not manually invent the column headers; the setup function writes the exact schemas.

The integration writes only to tabs named exactly:

```text
enrollments
notifyme
```

## 3. Create a new Apps Script project

1. Create a **new standalone Apps Script project** under the same authorized Course Registration CSDA account.
2. Do not open, edit, copy over, or deploy an existing H01 script.
3. Copy `apps-script/Code.gs` into the new project.
4. Enable manifest editing and replace the generated manifest with `apps-script/appsscript.json`.
5. Confirm the project time zone is `Asia/Manila`.

### Script Properties

In **Project Settings → Script Properties**, add these values directly:

```text
CDA_SUBMISSIONS_ENABLED=false
CDA_PRIVACY_APPROVED=false
CDA_SPREADSHEET_ID=<new separate spreadsheet ID>
CDA_WEBHOOK_SECRET=<dedicated random value, at least 32 characters>
CDA_STAFF_EMAIL=<approved CSDA staff inbox>
CDA_SENDER_NAME=Creative Digital Arts
CDA_PRIVACY_POLICY_URL=<approved public HTTPS URL>
CDA_PRIVACY_NOTICE_VERSION=<approved immutable version>
CDA_DATA_RETENTION_DAYS=<approved positive whole number>
```

Generate the dedicated secret on an authorized device, for example:

```bash
openssl rand -base64 48
```

Use that value only in Apps Script Properties and Vercel’s encrypted Environment Variables. It is not a Gmail password and must not be reused by another integration.

### Initialize the schema

1. Leave both switches set to `false`.
2. Run `setupCdaSheets()` from the Apps Script editor.
3. Approve only the requested Sheets, Mail, Properties, and trigger permissions.
4. Open the separate spreadsheet.
5. Confirm the `enrollments` and `notifyme` tabs exist and their generated header rows are unchanged.
6. Remove the default blank `Sheet1` tab if it is not needed.

The webhook refuses to write if either required tab is missing or if its header schema changes.

## 4. Deploy the new web app

1. Select **Deploy → New deployment → Web app**.
2. Execute as the authorized Course Registration CSDA project owner.
3. Choose the narrowest access setting that still permits the Vercel server to call the endpoint without interactive Google login. In standard Apps Script deployments this is commonly **Anyone**.
4. If Course Registration CSDA policy prohibits that access setting, stop and request an authenticated server-to-server design; do not modify the code to bypass the HMAC check.
5. Deploy and copy the URL ending in `/exec` privately.

The web-app URL is reachable publicly by design, but writes still require a fresh HMAC-signed envelope. Treat the URL as operationally sensitive anyway.

## 5. Configure Vercel Preview

In the Vercel project’s **Preview** environment, add:

```text
ALLOWED_ORIGIN=<exact HTTPS Preview origin>
CDA_APPS_SCRIPT_URL=<new /exec URL>
CDA_WEBHOOK_SECRET=<same dedicated secret>
CDA_PUBLIC_CONTACT_EMAIL=<approved public CSDA contact email>
CDA_PRIVACY_POLICY_URL=<approved public HTTPS URL>
CDA_PRIVACY_NOTICE_VERSION=<same approved version>
CDA_DATA_RETENTION_DAYS=<same approved positive whole number>
CDA_PRIVACY_APPROVED=false
CDA_SUBMISSIONS_ENABLED=false
```

`CDA_PUBLIC_CONTACT_EMAIL` is intentionally returned by `/api/config` and shown to visitors. It may match `CDA_STAFF_EMAIL` only when that inbox is approved for both public contact and private staff alerts. Do not put a private-only inbox there.

Do not set `CDA_ALLOW_INSECURE_WEBHOOK` in Vercel.

Use a stable Preview alias if the team has one. `ALLOWED_ORIGIN` is an exact-origin control; a different generated Preview hostname will be rejected until the Preview value is updated.

Confirm that `/api/config` reports `submissionsEnabled: false` and that both browser forms visibly remain disabled.

## 6. Approved Preview verification

After the privacy owner approves the URL, version, retention period, and test procedure:

1. In **Preview only**, set both Vercel approval switches to `true`.
2. Set both matching Apps Script properties to `true`.
3. Redeploy/reload Preview and confirm `/api/config` reports readiness.
4. Use authorized fictional or designated test identities; do not use an actual child’s data for engineering tests.
5. Submit one enrollment request.
6. Confirm:
   - one row exists in `enrollments`;
   - the displayed request ID/reference matches the row;
   - the row existed before the browser showed success;
   - `guardian_attestation` is true;
   - the approved notice version and consent time are present;
   - no student-email column or value exists;
   - the guardian receives the saved-request message;
   - the privately configured CSDA staff inbox receives the staff message; and
   - the message correctly states that no seat is reserved or confirmed.
7. Repeat the same request ID and unchanged payload through the controlled test harness; confirm there is still one row and no duplicate mail. Then change the payload under that same ID and confirm it is rejected as an idempotency conflict.
8. Submit one notify-me request and confirm:
   - one row exists in `notifyme`;
   - it contains guardian contact plus program/term interest;
   - it contains no child name; and
   - no immediate email is sent.
9. Exercise controlled partial email failure and confirm the row remains saved while parent/staff delivery states are separate.
10. Confirm rate limiting, signature rejection, stale-signature rejection, schema failure, and formula neutralization with the local/mock suite rather than attacking the live web app.

After verification, set the Preview switches back to `false` unless the approved test window remains open.

## 7. Install maintenance triggers

Only after retention and email-retry behavior are approved:

1. Run `installCdaMaintenanceTriggers()` once from the Apps Script editor.
2. Confirm exactly one hourly `retryFailedCdaEmails` trigger exists.
3. Confirm exactly one daily `purgeExpiredCdaRecords` trigger exists.
4. Review Apps Script execution logs after the first run.

Email attempts are capped. The Sheet records parent and staff outcomes separately. Sheet purging does not remove Gmail copies; configure an approved mailbox retention process separately.

## 8. Production enablement

Configure the same variable names in Vercel **Production**, using the exact Production HTTPS origin. Keep both Production switches false until all owners sign off.

Final checklist:

- [ ] new Apps Script project, not an existing H01 project
- [ ] new separate Sheet with exact schemas
- [ ] approved CSDA staff inbox configured in Script Properties
- [ ] approved public contact email configured in Vercel
- [ ] approved public privacy URL
- [ ] matching immutable notice version in both systems
- [ ] matching positive retention period in both systems
- [ ] dedicated matching webhook secret
- [ ] exact Production origin
- [ ] Preview tests passed
- [ ] Gmail/Apps Script quotas reviewed
- [ ] Sheet and mailbox access reviewed
- [ ] maintenance triggers reviewed
- [ ] rollback owner named

Then set Apps Script and Vercel Production values to:

```text
CDA_PRIVACY_APPROVED=true
CDA_SUBMISSIONS_ENABLED=true
```

## 9. Emergency stop and secret rotation

To stop new collection immediately, set `CDA_SUBMISSIONS_ENABLED=false` in either Vercel or Apps Script; setting it in both is preferred. This does not alter existing H01 flows, and the Sheet-retention purge remains able to delete expired rows while collection is off.

To rotate the webhook secret:

1. Disable submissions in both systems.
2. Generate a new dedicated secret.
3. Replace it privately in Apps Script and Vercel.
4. redeploy/reload and run a controlled Preview test.
5. Re-enable only after verification.

Never troubleshoot by placing secrets in source files or by weakening signature, Origin, consent, schema, or storage-confirmation checks.
