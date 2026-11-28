# Get emails working — pick ONE path

You have two ways to do this. Choose whichever feels less painful.
Both end in the same place.

---

## Path A — one command does it for you (fastest, ~3 min)

Run this in the project folder on your computer:

```bash
npm run setup-email
```

It will:

1. Check you're logged in to Vercel
2. Ask for your Resend key (paste, hidden)
3. Ask for your Gmail App Password (paste, hidden)
4. Ask which inbox gets alerts (press Enter to accept yours)
5. Show you everything for review
6. **Write all 6 variables to Vercel and redeploy**

You still need to *get* those two values first:

| Value | Where |
|---|---|
| Resend key (`re_…`) | [resend.com/api-keys](https://resend.com/api-keys) → **Create API Key** → Sending access → copy |
| App Password (16 chars) | [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) → create → remove the spaces |

If you've never logged in to Vercel from the terminal:

```bash
npx vercel login
npx vercel link        # choose: link to existing project → homeschoolads
npm run setup-email
```

> **App Passwords page 404s?** 2-Step Verification is off.
> [myaccount.google.com/security](https://myaccount.google.com/security) → 2-Step Verification → turn on.
> That single step is why the page won't open.

---

## Path B — the dashboard, 6 lines

Vercel → your project → **Settings** → **Environment Variables** → paste these
one at a time (Key on the left, Value on the right, **Save** each):

```
RESEND_API_KEY    re_…your key…
RESEND_FROM       CSDA Registrations <courseregistration.csda@gmail.com>
EMAIL_PROVIDER    resend
SMTP_USER         courseregistration.csda@gmail.com
SMTP_PASS         abcdefghijklmnop          ← 16 chars, no spaces
SCHOOL_EMAIL      courseregistration.csda@gmail.com
```

Then, **this step is not optional**:

**Deployments** → newest (top, says `main`) → **⋯** → **Redeploy** → confirm.

Environment variables are only read when a build runs. Everything else is invisible
until you redeploy.

---

## Check it worked

Easiest way — no terminal needed:

1. Open your live site
2. Click the green **Term 1** panel
3. Fill the form using **your own email** everywhere
4. Click **Reserve My Slot ✦**

You should see a **green check with a reference number**, and then **two emails**
at `courseregistration.csda@gmail.com`:

- *"New Enrollment — …"* ← this one goes through Resend
- *"You're enrolled! …"* ← this one goes through Gmail

If both arrive: **you're done.** Check the Spam folder too.

Or, with the terminal:

```bash
npm run check-email
```

You want to see:

```
Mode: SPLIT — you have no verified domain, so:
  • school alerts  → Resend  (lands in the inbox)
  • parent email   → Gmail SMTP (Resend cannot reach them)
```

---

## If it doesn't work

Vercel → your project → **Logs** tab. Send one more test enrollment, then read:

| What you see | What it means | Fix |
|---|---|---|
| `[email:sent:resend]` + `[email:sent:smtp]` | Both worked | Nothing to do |
| `[email:failed:resend] API key is invalid` | Key is wrong or deleted | Make a new key at resend.com/api-keys |
| `[email:failed:smtp] Invalid login` | App Password wrong | Make a new one — 16 chars, no spaces |
| `[email:failed:smtp] ETIMEDOUT` | Port blocked from Vercel | Add `SMTP_PORT=587` and `SMTP_SECURE=false`, redeploy |
| Only **one** `[email:...]` line | Split mode off | You're missing one of the two credentials |
| **No** `[email:...]` lines | You didn't redeploy | Redeploy again |

**A parent never sees an error.** If sending fails, they get a reference number and
an "Also send this by email" button instead. Nothing is lost.

---

## What you'll be able to say afterwards

> "Families enroll on the site. I get an alert in
> `courseregistration.csda@gmail.com` instantly, and the parent gets a confirmation
> with their reference number and next steps. No domain needed."
