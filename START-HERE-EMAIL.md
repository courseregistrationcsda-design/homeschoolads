# Turn on enrollment emails — your setup (Gmail only, no domain)

**Your situation:** one Gmail account, `horizonenrollments.csda@gmail.com`, and
**no domain**.

That used to mean two email services, because Resend cannot send to a stranger
without a verified domain. It doesn't any more, and the split was worse than it
looked: two channels meant two chances to fail, and mail from Resend on a shared
IP was the mail that kept landing in Spam.

**Everything now goes out through the school's own Gmail account.**

| What | Sent via | Why it matters |
|---|---|---|
| Enrollment alert to **you** | Gmail SMTP | Reply-To is set to the parent, so **Reply** reaches them |
| Confirmation to the **parent** | Gmail SMTP | Same account, so it is signed by Google and keeps your reputation |

One submit sends both, at the same time, with the same reference number. You
do not need to change anything in Resend. If you have `RESEND_API_KEY` set from
before, leave it — it is ignored while the Gmail password is present.

**Time:** about 10 minutes. You'll need your Gmail password and your phone.

---

## What you need from Google (5 minutes)

Gmail is the whole channel now, so this is the only credential you need.

> **Why you couldn't find App Passwords before:** Google hides that page until
> 2-Step Verification is on. That's the only reason.

### a) Turn on 2-Step Verification
1. **`myaccount.google.com`** — check you're signed in as `horizonenrollments.csda@gmail.com`
2. Left sidebar → **Security**
3. Scroll to **"How you sign in to Google"** → click **2-Step Verification**
4. **Get started** → enter password → add your phone → enter the texted code → **Turn on**

### b) Create the App Password
1. Go to **`myaccount.google.com/apppasswords`**
2. App name: **`CSDA website`** → **Create**
3. Copy the 16-character password and **delete the 3 spaces**:

   ```
   abcd efgh ijkl mnop     ← as shown
   abcdefghijklmnop        ← what you paste
   ```

4. Click **Done**

---

## Put four variables into Vercel

Vercel → your project → **Settings** tab → **Environment Variables**.
Add each Key, paste the Value, click **Save**:

| Key | Value |
|---|---|
| `SMTP_USER` | `horizonenrollments.csda@gmail.com` |
| `SMTP_PASS` | the 16 characters, no spaces |
| `SCHOOL_EMAIL` | `horizonenrollments.csda@gmail.com` |
| `EMAIL_DRY_RUN` | `false` |

Four rows. `SMTP_HOST`, `SMTP_PORT` and `SMTP_SECURE` already default to Gmail's
settings, so they are only needed if you switch providers.

> **Do not set `EMAIL_PROVIDER`.** Leaving it unset is what lets the code prefer
> Gmail. Setting it to `resend` forces the channel that cannot reach parents.

---

## Redeploy (required)

1. Project → **Deployments** tab
2. Newest deployment (top, `main`) → **⋯** → **Redeploy** → confirm
3. Wait for **Ready** (~60 seconds)

Environment variables are only read at deploy time. Skip this and nothing changes.

---

## Test it

**First, without sending anything** — visit your site and add `/api/status`:

```
https://your-site.vercel.app/api/status
```

You want:

```json
{ "emailLive": true, "provider": "smtp", "schoolInbox": "horizonenrollments.csda@gmail.com" }
```

If `emailLive` is `false`, the `problems` list names exactly what to fix. That is
faster than reading logs.

**Then send one for real.** On your computer, in the project folder:

```bash
npm install
npm run check-email -- --send
```

Finally, on the live site: **Term 1** → fill the form with your own email →
**Reserve My Slot ✦**. You should get **two** emails at the same moment:

- *"New Enrollment — <name> (Grade 5) · CSDA-XXXXX-XXXX"* → your inbox
- *"Enrolled · CSDA-XXXXX-XXXX · Term 1: Graphic Design"* → the parent's

Same reference number in both. Hit **Reply** on the first: it should address the
parent, not you. Look in **Spam** too — once, to know. See
[EMAIL-SETUP.md §4](EMAIL-SETUP.md) for what actually moves mail out.

---

## If something fails

Vercel → project → **Logs**. The log line tells you which half broke:

| Log line | Meaning | Fix |
|---|---|---|
| `[email:sent:smtp]` twice | Both sent | — |
| `[email:failed:smtp] Invalid login` | Wrong app password | Recreate it; 16 chars, no spaces |
| `[email:failed:smtp] ETIMEDOUT` | Port 465 blocked | Add `SMTP_PORT=587`, `SMTP_SECURE=false`, redeploy |
| `[email:failed:smtp] NODEMAILER_MISSING` | Dependency not installed | `npm install`, commit `package-lock.json`, redeploy |
| Only one `[email:...]` line | Half delivered | The response has `emailSent` and `schoolSent`; the page already handles it |
| No `[email:...]` lines at all | Didn't redeploy | Redo the redeploy step |

**Nothing here ever shows a raw error to a parent.** If sending fails they still
get a reference number and an "Also send this by email" button.

---

## The trade-offs, honestly

**Gmail, on all mail**
- ✅ Free, instant, no domain
- ✅ SPF and DKIM are Google's own — the reason this beats Resend-on-shared-IP
- ✅ One account, one reputation, one place to look
- ⚠️ Placement is **not guaranteed**. A brand-new account, a burst of identical
  sends, or one parent marking Spam all move the needle. §4 of
  [EMAIL-SETUP.md](EMAIL-SETUP.md) is about that, and it is the part worth reading
- ⚠️ ~500 messages/day (≈250 enrollments — not a concern)
- ⚠️ The "From" shows your Gmail address

**If CSDA ever gets a domain** (~₱500/year), the domain version is genuinely
better: `enrollments@csda.edu.ph` with SPF, DKIM and DMARC. That means setting
three DNS records *before* sending from it. Until then, Gmail is the strongest
option available.

---

## Quick reference

```
Resend key:      resend.com/api-keys        → re_…
Gmail password:  myaccount.google.com/apppasswords
Vercel vars:     RESEND_API_KEY, RESEND_FROM, EMAIL_PROVIDER,
                 SMTP_USER, SMTP_PASS, SCHOOL_EMAIL
Check:           npm run check-email
Redeploy:        Deployments → ⋯ → Redeploy
Secrets belong in Vercel only — never in a file in the repo.
```
