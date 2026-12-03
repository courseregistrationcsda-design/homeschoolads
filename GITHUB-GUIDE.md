# GitHub in plain language

A short guide for this repo, written for someone who hasn't used GitHub much.
Nothing here is required — it's just so nothing feels mysterious.

---

## The one thing to remember

Right now this repo has **exactly one branch: `main`**. That's deliberate and good.
Every file lives there. There is no "other copy" to worry about.

A **branch** is just a parallel copy of your files where changes can be tried
without touching the main one. When the work is ready, it's merged back into
`main`. Branches are free and disposable — but you don't need one for a site
like this, so we're keeping it simple.

---

## Where your files actually are

Open the repo on GitHub and you'll see `main` selected near the top-left:

```
courseregistrationcsda-design / homeschoolads     [ branch: main ▾ ]
```

If that dropdown says `main`, you're looking at the real, live files. That's it.

---

## The five words that matter

| Word | What it means here |
|---|---|
| **Repository (repo)** | The project folder on GitHub — yours is `homeschoolads` |
| **main** | The primary branch. What Vercel deploys. What you should edit |
| **Commit** | A saved snapshot with a note. History you can always go back to |
| **Push** | Uploading commits from a computer to GitHub |
| **Pull request (PR)** | "Please merge my changes into main." Optional for solo work |

---

## Everyday jobs

### Edit a file directly on GitHub
1. Open the file (e.g. `index.html`)
2. Click the **pencil** icon (top-right)
3. Make the change
4. Scroll down → **Commit changes** → choose *Commit directly to the `main` branch*
5. Vercel redeploys automatically in about a minute

### See what changed recently
Click **Commits** (near the top of the file list). Each line is a snapshot
with a message describing what changed.

### Undo a bad change
Find the commit *before* the mistake → open it → **Revert**. GitHub creates a
reverse commit. Nothing is ever truly lost.

### Upload a file (like a new poster)
**Add file → Upload files** → drag it in → **Commit changes**.
Make sure it goes into the `assets/` folder if it's an image the site uses.

---

## Deploying: what actually matters

Vercel watches this repo. When `main` changes, it rebuilds and republishes.

On Vercel, the branch setting should read:

> Production Branch: **`main`**

That's the only branch setting that matters now that everything lives on `main`.
Preview deployments are created for other branches — you have none, which is fine.

---

## If you ever want a branch again

You don't have to. But if you'd like to try a redesign without risking the live
site, the safe pattern is:

1. Make a branch (GitHub: the `main ▾` dropdown → **View all branches** → **New branch**)
2. Edit files on that branch
3. Vercel gives you a **preview URL** for that branch — the live site is untouched
4. Happy with it? Open a pull request and merge into `main`
5. Not happy? Delete the branch. The live site never noticed

The live ad is only ever affected by what's on `main`.

---

## Things that are normal and not problems

- **"This branch is 3 commits ahead of…"** — just information about history
- **A merge commit** — that's the record of combining work. Harmless
- **`node_modules` missing from GitHub** — intentional. It's rebuilt from `package.json`
- **`.env` missing from GitHub** — intentional, and important. Secrets stay on Vercel

---

## Where integration secrets live

**Never** put a webhook secret, Apps Script deployment URL, Google credential,
or Vercel token in this repository. The dedicated webhook secret belongs only
in Vercel’s encrypted Environment Variables and the new isolated Apps Script
project’s Script Properties. `.env.example` contains names and disabled
placeholders only. Follow `PRIVATE-SETUP.md`; no Gmail app password is used.

---

## Quick reference

```
Repo:           github.com/courseregistrationcsda-design/homeschoolads
Production:     main
Preview work:   reviewed feature branches and Draft PRs
Live site:      deployed by Vercel from main
Public contact: CDA_PUBLIC_CONTACT_EMAIL in Vercel
Staff inbox:    CDA_STAFF_EMAIL in Apps Script Properties
```
