# Isolated Creative Digital Arts Apps Script

This directory is an independent Course Registration CSDA integration modeled on H01’s email workflow. Do **not** paste it over or connect it to an existing H01 Apps Script project.

## Before deployment

1. Create a new standalone Apps Script project while signed in to the authorized Course Registration CSDA Google account.
2. Add `Code.gs` and replace the generated manifest with `appsscript.json`.
3. In **Project Settings → Script Properties**, add the properties below privately.
4. Configure the new separate spreadsheet ID, then run `setupCdaSheets()` once from the editor. Review the requested Mail/Sheets permissions.
5. Open the spreadsheet and confirm the function created tabs named exactly `enrollments` and `notifyme`.
6. Inspect the generated header rows without editing them. The webhook refuses to write if a header schema is missing or changed.
7. Only after the school approves the privacy notice and retention period, run `installCdaMaintenanceTriggers()`.
8. Deploy as a web app: execute as the project owner; access must allow the Vercel server to call it. The HMAC signature protects the public web-app URL.
9. Copy the `/exec` URL into Vercel as `CDA_APPS_SCRIPT_URL`. Never commit it.

## Script Properties

```text
CDA_SUBMISSIONS_ENABLED=false
CDA_PRIVACY_APPROVED=false
CDA_SPREADSHEET_ID=<new separate Sheet ID>
CDA_WEBHOOK_SECRET=<same dedicated 32+ character secret stored in Vercel>
CDA_STAFF_EMAIL=<approved Course Registration CSDA staff inbox>
CDA_SENDER_NAME=Creative Digital Arts
CDA_PRIVACY_POLICY_URL=<approved public HTTPS URL>
CDA_PRIVACY_NOTICE_VERSION=<approved version, for example 2027-01>
CDA_DATA_RETENTION_DAYS=<approved positive whole number>
```

Start with both switches set to `false`. Change them to `true` only after the director/privacy owner approves the notice, retention period, Sheet schema and preview test. `CDA_STAFF_EMAIL` is private to Apps Script; Vercel separately uses `CDA_PUBLIC_CONTACT_EMAIL` for the address visitors may see. They may match only when the inbox is approved for both purposes.

## Behavior

- `enrollment`: validates and appends the record to `enrollments`, then attempts a guardian confirmation and CSDA staff notification through the Apps Script owner’s Google identity.
- `notify`: appends guardian contact information and term interest to `notifyme`; it sends no immediate email.
- Every request is signed, timestamped and identified by a UUID.
- Script locking prevents concurrent duplicate appends.
- Duplicate request IDs with the same payload fingerprint return the existing record instead of sending duplicate email; changed details under the same ID are rejected.
- Shared rate counters are stored in Script Properties using keyed hashes; raw IP addresses are not stored.
- Values that could become spreadsheet formulas are neutralized before insertion.
- Failed enrollment emails are recorded separately and retried at most three times when the maintenance trigger is installed.
- The daily purge removes Sheet rows after the approved retention period even when new collection is switched off. The school must separately apply its approved retention policy to Gmail copies.

## Secret creation

An authorized owner can generate the dedicated secret locally, for example:

```bash
openssl rand -base64 48
```

Enter the value directly in Apps Script Properties and Vercel’s encrypted environment settings. Do not paste it into chat, source files, screenshots or issue comments.

## Safe rollout

1. Keep production disabled.
2. Configure an approved privacy URL/version/retention value in both systems.
3. Deploy Apps Script and configure a Vercel Preview environment.
4. Run controlled test requests using authorized test identities.
5. Verify the correct separate Sheet rows and both enrollment emails.
6. Verify notify-me creates a row and sends no email.
7. Review logs using request IDs only.
8. Enable production only after written owner approval.
