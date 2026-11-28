# Creative Digital Arts Program — Interactive Ad

Interactive web ad for **Cordillera School of Digital Arts' Creative Digital Arts Program** — a full-year creative skills journey for homeschoolers (Grades 4–10).

Recreated from the original poster (`assets/poster.jpg`) as a standalone, animated HTML page.

## What's inside

| File | Purpose |
|---|---|
| `index.html` | The entire interactive ad — markup, styles, and logic in one standalone file. No build step. |
| `assets/poster.jpg` | Original poster artwork (downloadable from the page). |
| `vercel.json` | Vercel static-site config (clean URLs + cache/security headers). |

## Behavior

- **Term 1 — Graphic Design (Communicate)** is **active / now enrolling**: pulsing green badge, enrollment form popup (student name, grade, mode, parent email), output: Brand Kit.
- **Terms 2–4** are **locked**: clicking any panel or card opens a **Coming Soon** popup with the term's topics, output, and a "Notify Me" email form.
- **Launch animation**: header, term banners, tagline, detail cards, and footer stagger in on load; panels gently float, the title shimmers, and the "Now Enrolling" dot pulses. Respects `prefers-reduced-motion`.
- **Live countdown** to Term 1 start: **January 8, 2027, 3:00 PM (PHT)**.
- Schedule bar: **8 sessions • Fridays 3:00–4:30 PM • Online / Face to Face**.
- Fully responsive (4 → 2 → 1 columns), keyboard friendly (`Esc` closes popups), print-friendly.

## Run locally

```bash
# any static server works, e.g.
python3 -m http.server 8000
# then open http://localhost:8000
```

## Deploy

### Vercel (recommended)
1. Push this repo to GitHub.
2. In [vercel.com](https://vercel.com) → **Add New → Project** → import this repo.
3. Framework preset: **Other** (no build command, output directory: `./`).
4. Deploy — `index.html` is served at `/`.

Or via CLI:
```bash
npm i -g vercel
vercel --prod
```

### GitHub Pages
Settings → Pages → Deploy from branch → `main` / root. The same `index.html` works as-is.

## Customize

- **Activate a new term**: in `index.html`, set `active: true` for that term in the `TERMS` object and swap the badge/lock classes on its panel.
- **Change the start date**: update the `target` date in the countdown script (`2027-01-08T15:00:00+08:00`).
- **Wire the forms** (enroll / notify) to a real endpoint (Formspree, Google Forms, or your API) — the submit handlers are in the `<script>` at the bottom of `index.html`.

## Handy details

- **Term 1 start**: January 8, 2027, 3:00 PM PHT — drives the live countdown.
- **Schedule**: 8 sessions, Fridays 3:00–4:30 PM, Online / Face to Face, Grades 4–10.
- **Panel artwork**: `assets/touch-art-1..4.jpg` are the four banner strips cropped
  from the original poster so the ad matches the print piece exactly.
- **Form endpoint**: set `CONFIG.endpoints.enroll` / `.notify` in `index.html`
  (e.g. a Formspree URL). Left as `null`, submitting shows the success state without sending.

## Credits

Cordillera School of Digital Arts — 3rd Level, 237 Avenue by GAV Bldg., Upper Bonifacio St., Holy Ghost Proper, Baguio 2600.
