# Turn on enrollment emails — your setup (Gmail only, no domain)

**Your situation:** one Gmail account (`horizonenrollments.csda@gmail.com`), a Resend
account on that same address, and **no domain**.

That combination has one hard constraint, so the system uses **both channels**:

| What | Sent via | Why |
|---|---|---|
| Enrollment alert to **you** | **Resend** | Reliable, lands in the inbox, no spam folder |
| Confirmation to the **parent** | **Gmail SMTP** | Resend cannot email strangers without a verified domain |

This is the recommended setup for a Gmail-only account. You get the best of each.

**Time:** about 10 minutes. You'll need your Gmail password and your phone.

---

## What you need from Resend (5 minutes)

1. Go to **`resend.com`** → sign in as **`horizonenrollments.csda@gmail.com`**
2. Left sidebar → **API Keys** → **+ Create API Key**
3. Name: `CSDA website` · Permission: **Sending access**
4. Click **Add**
5. **Copy the key now** — it starts with `re_` and is shown only once

That's all you need from Resend. **Do not** bother adding a domain — skip that page.

---

## What you need from Google (5 minutes)

Resend can't email parents, so Gmail does it with an App Password.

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

## Put all five variables into Vercel

Vercel → your project → **Settings** tab → **Environment Variables**.
Add each Key, paste the Value, click **Save**:

| Key | Value |
|---|---|
| `RESEND_API_KEY` | `re_…` from Resend |
| `RESEND_FROM` | `CSDA Registrations <horizonenrollments.csda@gmail.com>` |
| `EMAIL_PROVIDER` | `resend` |
| `SMTP_USER` | `horizonenrollments.csda@gmail.com` |
| `SMTP_PASS` | the 16 characters, no spaces |
| `SCHOOL_EMAIL` | `horizonenrollments.csda@gmail.com` |

Six rows. The presence of **both** `RESEND_API_KEY` and `SMTP_PASS` is what switches
on split mode — that's the important part.

---

## Redeploy (required)

1. Project → **Deployments** tab
2. Newest deployment (top, `main`) → **⋯** → **Redeploy** → confirm
3. Wait for **Ready** (~60 seconds)

Environment variables are only read at build time. Skip this and nothing changes.

---

## Test it

On your computer, in the project folder:

```bash
npm install
npm run check-email
```

You should see:

```
  Mode: SPLIT — you have no verified domain, so:
    • school alerts  → Resend  (lands in the inbox)
    • parent email   → Gmail SMTP (Resend cannot reach them)
```

Then test each channel for real:

```bash
npm run check-email -- --send                    # Resend test (to yourself)
EMAIL_PROVIDER=smtp npm run check-email -- --send   # Gmail test
```

Finally, on the live site: **Term 1** → fill the form with your own email →
**Reserve My Slot ✦**. You should get **two** emails:
- a *"New Enrollment — …"* alert (from Resend)
- a *"You're enrolled!…"* confirmation (from Gmail)

Check the **Spam** folder for both.

---

## If something fails

Vercel → project → **Logs**. The log line tells you which channel broke:

| Log line | Meaning | Fix |
|---|---|---|
| `[email:sent:resend]` + `[email:sent:smtp]` | Both fine | — |
| `[email:failed:resend] API key is invalid` | Bad Resend key | Recreate at resend.com/api-keys → update → redeploy |
| `[email:failed:smtp] Invalid login` | Wrong app password | Recreate it; make sure it's 16 chars, no spaces |
| `[email:failed:smtp] ETIMEDOUT` | Vercel can't reach Gmail on 465 | Add `SMTP_PORT=587` and `SMTP_SECURE=false`, redeploy |
| Only one `[email:...]` line | Split mode not active | Check both `RESEND_API_KEY` and `SMTP_PASS` exist |
| No `[email:...]` lines at all | Didn't redeploy | Redo the redeploy step |

**Nothing here ever shows an error to a parent.** If sending fails, they get a
reference number and an "Also send this by email" button instead.

---

## The trade-offs, honestly

**Gmail sending to parents**
- ✅ Free, instant, no domain
- ⚠️ Some messages may land in Spam — tell parents to check
- ⚠️ ~500 emails/day limit (≈250 enrollments — not a concern)
- ⚠️ The "From" shows your Gmail address

**Resend sending to you**
- ✅ Very reliable, authenticated, lands in the inbox

**If CSDA ever gets a domain** (~₱500/year), verify it at `resend.com/domains`,
then set `RESEND_FROM` to an address on it and delete `SMTP_*`. Everything switches
to Resend and parent deliverability improves. No code changes needed.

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
