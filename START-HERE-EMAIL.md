# Turn on enrollment emails with Resend — click by click

**Time:** 5 minutes to get it working, plus ~10 minutes of DNS waiting *if* you want
emails to reach parents (see the important note below).

**What you need:** access to `courseregistration.csda@gmail.com` and your Vercel project.

---

> ## ⚠ Read this before you start — the one real limitation
>
> Resend is **not** like Gmail. Gmail lets you send to anyone immediately.
> **Resend only lets you email the account owner until you verify a domain you own.**
>
> | Situation | Who receives email |
> |---|---|
> | No domain verified | **Only** the Resend account owner's address |
> | Domain verified | Anyone (parents, students, etc.) |
>
> So Resend out of the box gets enrollment alerts **to you** — reliable and
> spam-safe — but **confirmations to parents will fail** until a domain is verified.
>
> **When they fail, nothing breaks.** The parent still sees a reference number and a
> pre-filled "Also send this by email" button. Your inbox still gets the alert.
>
> If that's not good enough for launch, there are two paths:
> - **Verify a domain** (Step 6) — best long-term, needs a domain you own
> - **Use Gmail SMTP instead** — free, instant, no domain. We kept that code:
>   set `EMAIL_PROVIDER=smtp` and follow the old guide. Downside: parents may see
>   the odd message land in Spam.
>
> Tell me which you'd prefer and I'll adjust anything needed.

---

## Step 1 — Create a Resend account

1. Go to **`resend.com`**
2. Click **Sign up** (top-right)
3. Sign up **with Google**, using **`courseregistration.csda@gmail.com`**
   — using this address matters, because it becomes the address Resend is allowed
   to email before a domain is verified
4. Verify your email if prompted

---

## Step 2 — Create an API key

1. In the Resend dashboard, click **API Keys** in the left sidebar
2. Click **+ Create API Key**
3. **Name:** `CSDA website`
4. **Permission:** choose **Sending access**
5. **Domain:** leave as *All domains* (or pick yours later)
6. Click **Add**
7. **Copy the key now** — it starts with `re_` and is only shown once

---

## Step 3 — Put it into Vercel

1. Go to **`vercel.com`** → your project → **Settings** tab
2. Left menu → **Environment Variables**
3. Add exactly two variables (Key → Value → **Save** each):

| Key | Value |
|---|---|
| `RESEND_API_KEY` | the `re_…` key from Step 2 |
| `EMAIL_PROVIDER` | `resend` |

4. Check `SCHOOL_EMAIL` exists and equals `courseregistration.csda@gmail.com`.
   If it's not listed, add it:

| Key | Value |
|---|---|
| `SCHOOL_EMAIL` | `courseregistration.csda@gmail.com` |

5. Leave the **Environments** checkboxes at their defaults (all three checked)

> The old `SMTP_*` variables can stay — they're simply ignored while
> `EMAIL_PROVIDER=resend`. Nothing breaks by leaving them.

---

## Step 4 — Redeploy (required)

Environment variables are only read when a deployment is built.

1. Project → **Deployments** tab
2. Newest deployment (top, says `main`) → click the **⋯** on the right
3. Click **Redeploy** → confirm
4. Wait for **Ready** (~60 seconds)

---

## Step 5 — Test it

On your own computer, in the project folder:

```bash
npm run check-email
```

That confirms the key is present and well-formed. Then send a real test:

```bash
npm run check-email -- --send
```

You should see `✓ Sent` and an email arrive at `courseregistration.csda@gmail.com`.

**If you get "domain is not verified" or "only send testing emails":** that's the
limitation from the top of this page. It is expected. Continue to Step 6.

Then test the live site:
1. Open your deployed site → **Term 1** → fill the form (use your own email)
2. Click **Reserve My Slot ✦**
3. You should see a green check and a reference number

---

## Step 6 — Optional but recommended: verify a domain

Without this, parents never receive confirmations automatically.

**You need a domain you control.** If CSDA has a website domain (e.g. `csda.edu.ph`),
use it. If not, you can buy one (~₱500/year) or skip this and use Gmail SMTP instead.

1. Resend → **Domains** → **+ Add Domain**
2. Type your domain, e.g. `csda.edu.ph` → **Add**
3. Resend shows **DNS records** (usually 3): an `MX`, a `TXT` (SPF), and another `TXT` (DKIM)
4. Log in to wherever the domain's DNS is managed (your web host, Cloudflare, Namecheap…)
5. Add each record exactly as Resend shows it — **copy-paste, don't retype**
6. Back in Resend, click **Verify DNS Records**
7. Wait — usually 10 minutes, sometimes a few hours

Once verified:
1. Vercel → Settings → Environment Variables
2. Add:

| Key | Value |
|---|---|
| `RESEND_FROM` | `CSDA Registrations <registrations@csda.edu.ph>` |

   *(replace with an address on the domain you verified — it doesn't need to be a
   real mailbox)*

3. **Redeploy** again
4. Send another test with `npm run check-email -- --send`

Now parents get confirmations too, and they'll land in the inbox — not spam,
because the domain is authenticated.

---

## Step 7 — If something is wrong

Vercel → your project → **Logs** tab. Send a test enrollment, then look for
`[email:failed:resend]`:

| Message | Meaning | Fix |
|---|---|---|
| `API key is invalid` | Wrong or revoked key | Redo Step 2 → update `RESEND_API_KEY` → redeploy |
| `domain is not verified` | No verified domain | Expected before Step 6 — verify a domain |
| `You can only send testing emails to your own address` | No domain verified | Step 6 |
| `fetch failed` | Network issue from Vercel | Rare — retry; the enrollment is still recorded |
| No `[email:...]` line at all | Didn't redeploy | Redo Step 4 |
| `[email:dry-run:resend]` | `EMAIL_DRY_RUN=true` | Set it to `false`, redeploy |

---

## What your parents experience

| Scenario | What they see |
|---|---|
| Everything works | Green check + reference number + "confirmation on its way" |
| Email can't be sent | Green check + reference number + **"Also send this by email"** button that opens their mail app with all details pre-filled to your inbox |

**Nobody ever sees an error.** That was fixed deliberately.

---

## Quick reference

```
Resend signup:   resend.com  (use courseregistration.csda@gmail.com)
API key:         resend.com/api-keys  →  starts with re_
Domains:         resend.com/domains
Vercel vars:     RESEND_API_KEY, EMAIL_PROVIDER=resend, SCHOOL_EMAIL
Verify locally:  npm run check-email [-- --send]
Switch to Gmail: EMAIL_PROVIDER=smtp  (keeps working, no code change)
```
