# Email enrollment — setup guide

> **Just want the clicks?** See **[START-HERE-EMAIL.md](START-HERE-EMAIL.md)** —
> same steps, written out button by button, with the common gotchas.
>
> **App passwords page 404s or says "not available"?** 2-Step Verification is off.
> That is always the cause. Turn it on first (`myaccount.google.com/security`).

When a parent clicks **Reserve My Slot**, the site now emails **two** people:

| Who | Address | What they get |
|---|---|---|
| School | `courseregistration.csda@gmail.com` | Full registration record + reference number, reply-to set to the parent |
| Student / parent | parent email (student cc'd if provided) | Confirmation with schedule, what happens next, and their reference |

Everything runs through **Gmail SMTP** via a Vercel serverless function (`api/enroll.js`).
No third-party form service, no database — the inbox *is* the record.

---

## 1. Get a Google App Password (required, one time)

Gmail will not accept your normal account password from a server. You need an app password.

1. Sign in to `courseregistration.csda@gmail.com`
2. **Turn on 2-Step Verification**: <https://myaccount.google.com/security> → *2-Step Verification*
3. Go to <https://myaccount.google.com/apppasswords>
4. Name it `CSDA website` → **Create**
5. Copy the **16-character** password (looks like `abcd efgh ijkl mnop`) — remove the spaces

> If you don't see "App passwords", 2-Step Verification isn't on yet, or your Workspace admin
> has disabled them. In that case use an SMTP relay (SendGrid, Mailgun, Resend) — the code
> works with any SMTP provider, just change `SMTP_HOST` / `SMTP_PORT`.

---

## 2. Add environment variables in Vercel

Vercel → your project → **Settings → Environment Variables**. Add these for
**Production, Preview and Development**:

| Name | Value |
|---|---|
| `SCHOOL_EMAIL` | `courseregistration.csda@gmail.com` |
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `465` |
| `SMTP_SECURE` | `true` |
| `SMTP_USER` | `courseregistration.csda@gmail.com` |
| `SMTP_PASS` | the 16-character app password |
| `MAIL_FROM_NAME` | `Cordillera School of Digital Arts` |
| `EMAIL_DRY_RUN` | `false` (set `true` to test without sending) |

After adding them, **redeploy** — environment variables only apply to new deployments.

---

## 3. Test locally first (recommended)

```bash
npm install
cp .env.example .env      # fill in SMTP_USER + SMTP_PASS
npm run dev               # http://localhost:8000
```

Open the ad → **Enroll in Term 1** → fill the form → **Reserve My Slot**.
Both emails should arrive within a few seconds.

To test the page without sending real mail, set `EMAIL_DRY_RUN=true`.
The server prints what *would* have been sent:

```
[email:dry-run] school-notification → courseregistration.csda@gmail.com | New Enrollment — ...
[email:dry-run] student-confirmation → parent@example.com | You're enrolled! ...
```

---

## Verify before deploying

```bash
npm run check-email            # checks credentials + connects, sends nothing
npm run check-email -- --send  # sends one real test email to SCHOOL_EMAIL
```

It catches the three mistakes that account for almost every failure:

| Output | Meaning |
|---|---|
| `SMTP_PASS contains spaces` | You pasted `abcd efgh ijkl mnop` — it must be `abcdefghijklmnop` |
| `SMTP_PASS is 20 characters` | You used the real Gmail password, not an App Password |
| `SMTP_HOST is Gmail but SMTP_USER is not @gmail.com` | Wrong Google account |

---

## 4. Sanity checklist before launch

- [ ] Send one real test enrollment and confirm it lands in the **inbox** (check Spam too)
- [ ] Click **Reply** on the school email — it should address the parent, not yourself
- [ ] Confirm the student email shows the correct schedule and start date
- [ ] Check the reference number appears in both emails
- [ ] On Gmail, open the message → "Show original" → confirm `SPF` and `DKIM` pass

---

## Gmail sending limits

A personal Gmail account can send about **500 messages/day** (2,000 for Workspace).
Each enrollment uses 2 messages, so roughly 250 enrollments per day — far beyond
what a single program needs. If you ever exceed it, switch `SMTP_HOST` to a relay.

---

## How failures are handled

| Situation | What the parent sees |
|---|---|
| Both emails send | "Enrollment received" + reference number |
| School email fails | Honest error + your address, so nobody is silently lost |
| Student email fails, school succeeds | Success, noting the team will follow up by email |
| No network | "We could not reach the server…" + your address |
| Spam bot fills the hidden field | Silently ignored |

A registration is only reported as successful if the **school** copy went out.
That's deliberate: a lost registration is worse than a missing courtesy email.

---

## Switching to a different email provider

Change these four variables, no code edits:

```bash
SMTP_HOST=smtp.sendgrid.net
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=apikey
SMTP_PASS=<your API key>
```
