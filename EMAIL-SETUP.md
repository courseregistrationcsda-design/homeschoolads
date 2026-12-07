# Email enrollment — setup guide

> **Just want the clicks?** See **[START-HERE-EMAIL.md](START-HERE-EMAIL.md)** —
> same steps, written out button by button, with the common gotchas.
>
> **App passwords page 404s or says "not available"?** 2-Step Verification is off.
> That is always the cause. Turn it on first (`myaccount.google.com/security`).

When a parent clicks **Reserve My Slot**, the site now emails **two** people:

| Who | Address | What they get |
|---|---|---|
| School | `horizonenrollments.csda@gmail.com` | Full registration record + reference number, reply-to set to the parent |
| Student / parent | parent email (student cc'd if provided) | Confirmation with schedule, what happens next, and their reference |

Everything runs through **Gmail SMTP** from `horizonenrollments.csda@gmail.com`,
via a Vercel serverless function (`api/enroll.js`). One submit, one reference,
two messages, sent in parallel — the registrar's copy and the parent's copy
describe the same event.

No third-party form service, no database — the inbox *is* the record.

**Gmail SMTP is the default provider now, not the fallback.** If `SMTP_USER` and
`SMTP_PASS` are set, that is the channel, whatever `RESEND_API_KEY` says. The
reason is deliverability rather than preference: with no verified domain, Resend
can only deliver to the address that owns the Resend account, so a parent's
confirmation is refused rather than delayed. Sending from the school's own Gmail
account also means the message is signed by Google (§4.2).

---

## 1. Get a Google App Password (required, one time)

Gmail will not accept your normal account password from a server. You need an app password.

1. Sign in to `horizonenrollments.csda@gmail.com`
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
| `SCHOOL_EMAIL` | `horizonenrollments.csda@gmail.com` |
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `465` |
| `SMTP_SECURE` | `true` |
| `SMTP_USER` | `horizonenrollments.csda@gmail.com` |
| `SMTP_PASS` | the 16-character app password |
| `MAIL_FROM_NAME` | `Cordillera School of Digital Arts` |
| `EMAIL_DRY_RUN` | `false` (set `true` to test without sending) |

Optional:

| Name | Value | Why |
|---|---|---|
| `EMAIL_PROVIDER` | `smtp` | Forces the channel. Leave unset — SMTP is chosen automatically when an app password exists |
| `LIST_UNSUBSCRIBE` | an `https://` URL | If you ever have a real unsubscribe page. Until then the header uses a `mailto:` |

`nodemailer` is a **required** dependency (`package.json` → `dependencies`). It
used to be optional, which meant an install could succeed without it and the
first send would fail with a bare `MODULE_NOT_FOUND` — after a parent had already
clicked submit.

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
[email:dry-run] school-notification → horizonenrollments.csda@gmail.com | New Enrollment — ...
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

## 4. Land in the inbox, not Spam

Two different things decide this, and only one of them is code.

### 4.1 What the app already does

| Header | Why it is there |
|---|---|
| `From` | The school's own Gmail address — the account that actually reads replies. A parent replying to a human is a strong positive signal. |
| `Reply-To` | Points at a monitored inbox on both emails (school copy → the parent; parent copy → the school). |
| `Message-ID` | Built from the enrollment reference, e.g. `<CSDA-L7F6W-D4SH.…@gmail.com>`. Stable across retries, so a retry is recognised as a duplicate rather than delivered twice. |
| `Date` | Manila time (`+0800`). Vercel runs in UTC; a confirmation sent at 9am Baguio should not read 1am. |
| `List-Unsubscribe` | A one-click opt-out. Gmail and Outlook weight this heavily for anything that could look bulk. |
| `X-Entity-Ref-ID` | The reference again, as a non-standard header. Stops Gmail threading unrelated enrollments into one "conversation". |
| `multipart/alternative` | Plain text **and** HTML. A text-only send with no HTML part scores worse; so does HTML with no text twin. |

`List-Unsubscribe-Post: One-Click` is sent **only** when the unsubscribe URL is
`https`. Pairing it with a `mailto:` is malformed, and a malformed unsubscribe
header is a spam signal, not a cure.

### 4.2 What only DNS can do — and this is the big lever

Sending through Gmail's own SMTP with a `@gmail.com` From address means Google
signs the message with **Google's own SPF and DKIM**, which pass at Gmail. That
is the main reason this setup lands in the inbox where a Resend-on-shared-IP
setup often did not.

Do not expect however to be immune:

- **New accounts warm up.** A brand-new Gmail account sending its first mail to
  strangers looks like a new sender. Send yourself a dozen test enrollments over
  the first few days, and open and reply to them, before the Dec 1 launch.
- **Bulk sends will spiral.** 20 identical confirmations in one minute is a
  different pattern from 20 over a day. The per-IP throttle caps this at 5 per
  minute, which helps, but does not make the account look established.
- **A parent who marks one as Spam poisons the rest.** Ask the first families to
  add `horizonenrollments.csda@gmail.com` to their contacts.

### 4.3 If you later move to a custom domain

`@csda.edu.ph` (or any domain) with Google Workspace is materially better than a
`@gmail.com` sender, and requires three DNS records. Set them before sending
from that domain, or everything lands in Spam:

| Record | Purpose |
|---|---|
| `SPF` (`TXT`) | `v=spf1 include:_spf.google.com ~all` |
| `DKIM` | From Google Admin → Apps → Gmail → Authenticate email |
| `DMARC` (`TXT`) | `v=DMARC1; p=none; rua=mailto:horizonenrollments.csda@gmail.com` |

Start DMARC at `p=none` and read the reports for two weeks before tightening.

### 4.4 Prove it, don't hope

After the first real send, open the message → **Show original** on Gmail:

- `SPF:` **PASS**
- `DKIM:` **PASS** (with `d=google.com` while sending as `@gmail.com`)
- `DMARC:` **PASS**

If any of the three says `none` or `fail`, the message came from somewhere other
than the school's Gmail account — check `SMTP_USER` first.

---

## 4a. Sanity checklist before launch

- [ ] Send one real test enrollment. **Two emails must arrive at the same time**:
      the registrar's copy at `horizonenrollments.csda@gmail.com` and the
      parent's confirmation — check both inboxes, and check Spam in both
- [ ] Confirm both carry the **same reference**, in the subject line
- [ ] Click **Reply** on the school email — it should address the parent, not yourself
- [ ] Click **Reply** on the parent email — it should address the school
- [ ] Confirm the parent email shows the correct schedule and start date
- [ ] On Gmail, open the message → "Show original" → confirm `SPF: PASS`,
      `DKIM: PASS`, `DMARC: PASS` (§4.4)

---

## Gmail sending limits

A personal Gmail account can send about **500 messages/day** (2,000 for Workspace).
Each enrollment uses 2 messages, so roughly 250 enrollments per day — far beyond
what a single program needs. If you ever exceed it, switch `SMTP_HOST` to a relay.

---

## How failures are handled

Both emails are sent in parallel from one trigger and share one reference. The
API reports them separately — `emailSent` (the family's copy) and `schoolSent` —
so a half-delivered pair is visible in the logs instead of being assumed fine.

| Situation | What the parent sees |
|---|---|
| Both emails send | "Enrollment received" + reference, and "a confirmation is on its way" |
| School copy fails, family copy sends | Success. The registration still exists — the parent holds the reference, and the page keeps a local copy |
| Family copy fails, school copy sends | Success, noting the team will follow up, plus a **manual email link** so they can send it themselves |
| Both fail (no credentials, outage) | Success with the manual link; the failure is logged loudly for the operator |
| No network from the browser | "We could not reach the server…" + your address |
| Spam bot fills the hidden field | Silently ignored |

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
