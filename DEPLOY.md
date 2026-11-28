# Deploying the interactive ad

The site is a single static file (`index.html`) plus `assets/`. No build step, no dependencies.

## Vercel

**Via dashboard**
1. Push this repo to GitHub.
2. vercel.com → **Add New → Project** → import `courseregistrationcsda-design/homeschoolads`.
3. Framework preset: **Other**. Build command: *(none)*. Output directory: `./`.
4. **Add the email environment variables** before your first deploy —
   see [START-HERE-EMAIL.md](START-HERE-EMAIL.md). Without them, enrollments still
   complete for the parent (reference + manual email button) but no mail is sent.
5. **Deploy**. The ad publishes at `/` and the functions at `/api/enroll` and `/api/notify`.

**Via CLI**
```bash
npm i -g vercel
vercel link      # link this folder to the Vercel project
vercel --prod    # ship it
```

Every push to the connected branch will create a preview deployment once the Git integration is on.

## GitHub Pages (free alternative)

Settings → **Pages** → Source: *Deploy from a branch* → Branch: `main`, folder: `/ (root)` → Save.
The ad goes live at `https://<user>.github.io/homeschoolads/`.

## Custom domain

Vercel → Project → **Settings → Domains** → add the domain, then point the DNS record
(`CNAME` to `cname.vercel-dns.com` for subdomains, `A 76.76.21.21` for apex).
Update `og:image` in `index.html` to the absolute URL once a domain is live, e.g.
`https://yourdomain.com/assets/poster.jpg` — social previews need absolute paths.

## After going live

- **Verify email delivery in production.** Open the deployed site, submit one real
  enrollment, and confirm both emails arrive. Vercel → your project → **Logs** shows
  `[email:sent]` / `[email:failed]` for every request.
- Resend the API key if logs show `[email:failed:resend] API key is invalid`.
- If using the Gmail SMTP fallback and you see `535-5.7.8 Username and Password not
  accepted`, the app password was revoked or 2-Step Verification was turned off.
- When Term 2 opens, flip its panel from `locked` to `active` and set `active: true` in `TERMS`.
