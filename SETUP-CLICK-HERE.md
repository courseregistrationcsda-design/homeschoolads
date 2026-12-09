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
2. Ask for your Gmail App Password (paste, hidden)
3. Ask which inbox gets alerts (press Enter to accept yours)
4. Show you everything for review
5. **Write the variables to Vercel and redeploy**

You still need to *get* that one value first:

| Value | Where |
|---|---|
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

## Path B — the dashboard, 4 lines

Vercel → your project → **Settings** → **Environment Variables** → paste these
one at a time (Key on the left, Value on the right, **Save** each):

```
SMTP_USER         horizonenrollments.csda@gmail.com
SMTP_PASS         abcdefghijklmnop          ← 16 chars, no spaces
SCHOOL_EMAIL      horizonenrollments.csda@gmail.com
EMAIL_DRY_RUN     false
```

Do not add `EMAIL_PROVIDER`. Leaving it out is what makes Gmail the channel.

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
at the same moment, both from `horizonenrollments.csda@gmail.com`:

- *"New Enrollment — <name> (Grade 5) · CSDA-XXXXX-XXXX"* ← yours
- *"Enrolled · CSDA-XXXXX-XXXX · Term 1: Graphic Design"* ← the "parent" (you)

Same reference in both. If both arrive: **you're done.** Check Spam once, for both.

No terminal needed to check configuration either — open `/api/status` on your
site and look for `"emailLive": true`.

---

## If it doesn't work

Vercel → your project → **Logs** tab. Send one more test enrollment, then read:

| What you see | What it means | Fix |
|---|---|---|
| `[email:sent:smtp]` twice | Both worked | Nothing to do |
| `[email:failed:smtp] Invalid login` | App Password wrong | Make a new one — 16 chars, no spaces |
| `[email:failed:smtp] ETIMEDOUT` | Port blocked from Vercel | Add `SMTP_PORT=587` and `SMTP_SECURE=false`, redeploy |
| `[email:failed:smtp] NODEMAILER_MISSING` | Dependency missing | `npm install`, commit `package-lock.json`, redeploy |
| Only **one** `[email:...]` line | Half delivered | Check `emailSent` / `schoolSent` — the page handles it |
| **No** `[email:...]` lines | You didn't redeploy | Redeploy again |

**A parent never sees an error.** If sending fails, they get a reference number and
an "Also send this by email" button instead. Nothing is lost.

---

## What you'll be able to say afterwards

> "Families enroll on the site. I get an alert in
> `horizonenrollments.csda@gmail.com` instantly, and the parent gets a confirmation
> with their reference number and next steps. No domain needed."
