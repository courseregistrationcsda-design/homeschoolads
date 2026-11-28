# Turn on enrollment emails — click by click

**Time:** about 5 minutes. **Do this once.**

You need the password for the `courseregistration.csda@gmail.com` account.
Have it ready, along with your phone (Google will text a code).

---

> ## Read this first — the thing that's blocking you
>
> Google **only shows "App passwords" after 2-Step Verification is turned on.**
> If you haven't done Step 1 below, that page returns a 404 or says
> *"The setting you are looking for is not available for your account."*
>
> That is almost certainly why you couldn't find it. Do Step 1 first, even though
> it feels unrelated. It takes 2 minutes.

---

## Step 1 — Turn on 2-Step Verification

1. Open a new browser tab and go to: **`myaccount.google.com`**
2. **Make sure you are signed in as `courseregistration.csda@gmail.com`**
   — check the circle/photo in the top-right corner. If it's a different account,
   click it and switch. *This is the #1 mistake.*
3. In the left sidebar, click **Security**
4. Scroll down to the box titled **"How you sign in to Google"**
5. Click **2-Step Verification**
6. Click **Get started**
7. Enter your Google password
8. Enter a phone number → **Next** → you'll receive a 6-digit code by text → type it → **Next**
9. Click **Turn on**

You should now see **"2-Step Verification … On"** on the Security page.

> If your organization shows *"Your admin has turned off 2-Step Verification"*,
> this is a Google Workspace account and an administrator must allow it.
> Tell me and I'll switch the setup to a different email service instead.

---

## Step 2 — Create the App Password

1. Go to: **`myaccount.google.com/apppasswords`**
   *(bookmark this exact URL — it's not linked from any menu, which is why it's hard to find)*
2. You'll see a box asking for an **App name**
3. Type: **`CSDA website`**
4. Click **Create**
5. A yellow box appears with a **16-character password** in 4 groups, like:

   ```
   abcd efgh ijkl mnop
   ```

6. **Copy it now** — Google never shows it again.
   Click the copy icon, or select it manually.
   **Remove the 3 spaces** so you're left with 16 characters with no gaps:

   ```
   abcdefghijklmnop
   ```

7. Click **Done**

> **If you instead see "App passwords aren't available for your account":**
> either Step 1 didn't finish, or you're signed in to the wrong Google account.
> Go back and check both.

---

## Step 3 — Put it into Vercel

1. Open a new tab: **`vercel.com`**
2. Log in (use the same account you used to import the project)
3. Click your project: **`homeschoolads`**
4. At the top of the project page, click the **Settings** tab
   *(not the settings gear elsewhere — the tab in the row: Project · Deployments · Analytics · Speed Insights · **Settings**)*
5. In the left menu, click **Environment Variables**
6. You'll see a form with two boxes: **Key** and **Value**. For each row below,
   type the Key, paste the Value, then click **Save**:

| Key | Value |
|---|---|
| `SMTP_USER` | `courseregistration.csda@gmail.com` |
| `SMTP_PASS` | the 16 characters from Step 2 (no spaces) |
| `SCHOOL_EMAIL` | `courseregistration.csda@gmail.com` |

**Important:** for each one, make sure the **Environments** selector includes
**Production** (it's checked by default — leave all three checked).

Optional, but recommended — add these three too so it works with any provider later:

| Key | Value |
|---|---|
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `465` |
| `SMTP_SECURE` | `true` |

You should end up with a list of 3–6 variables.

> **Gotcha:** if you paste the password with spaces (`abcd efgh ijkl mnop`),
> sending will fail with *"Username and Password not accepted."*
> It must be the 16 characters with no spaces.

---

## Step 4 — Redeploy (required)

Environment variables are **only read when a new deployment is built**.
Nothing changes until you do this.

1. Still in the project, click the **Deployments** tab
2. Find the newest deployment (top of the list) — it says `main`
3. Click the **⋯** (three dots) on the far right of that row
4. Click **Redeploy**
5. In the dialog, click **Redeploy** again to confirm
6. Wait ~60 seconds until the status says **Ready**

---

## Step 5 — Test it for real

1. Open your live site
2. Click the green **Term 1** panel
3. Fill in the form with **your own email** as the parent email
4. Click **Reserve My Slot ✦**

**You should see:** a green check, a reference number like `CSDA-ABC12-XY34`,
and the message *"A confirmation is on its way to…"* — **not** the
"Also send this by email" button.

**Then check:**
- [ ] `courseregistration.csda@gmail.com` inbox — an email titled
      *"New Enrollment — …"* (check **Spam** too)
- [ ] The parent email you typed — an email titled *"You're enrolled!…"*
- [ ] Both show the same reference number

If the confirmation says *"Also send this by email"* instead, the credentials
aren't being read. Go to Step 6.

---

## Step 6 — If it still doesn't send

1. Vercel → your project → **Logs** tab
2. Send one more test enrollment
3. Look for a line starting `[email:failed]` and read the message:

| Message in logs | What it means | Fix |
|---|---|---|
| `SMTP_USER / SMTP_PASS are not configured` | Variables missing or named differently | Redo Step 3, check spelling exactly |
| `535-5.7.8 Username and Password not accepted` | Wrong password, or spaces left in | Redo Step 2, paste the 16 chars with no spaces |
| `Invalid login` | You used the real Gmail password, not an app password | Must use the 16-character app password |
| `ENOTFOUND` / `ETIMEDOUT` | Network blocked | Set `SMTP_PORT` to `587` and `SMTP_SECURE` to `false`, redeploy |
| No `[email:...]` line at all | You didn't redeploy | Redo Step 4 |

---

## Good to know

**Your app password is a secret.** Don't paste it into this chat, into a file in the
repo, or into an email. It belongs only in Vercel's Environment Variables.

**If you ever revoke it:** `myaccount.google.com/apppasswords` → delete it → create a
new one → update `SMTP_PASS` in Vercel → redeploy.

**Daily limit:** a Gmail account can send about 500 emails per day. Each enrollment
uses 2, so that's roughly 250 enrollments a day. Not a concern here.

**What works right now, before any of this:** enrollment still completes for the
parent — they get a reference number and a pre-filled "send by email" button.
Turning this on just makes it automatic.
