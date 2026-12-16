# Creative Digital Arts Program — Interactive Ad

Interactive web ad for **Cordillera School of Digital Arts' Creative Digital Arts Program** — a full-year creative skills journey for homeschoolers, creatives, hobbyists and students (Grades 4–10).

Recreated from the original poster (`assets/poster.jpg`) as a standalone, animated HTML page.
Open to the general public, not only homeschooled students.

> **Building the next programme ad? Start with [`TEMPLATE.md`](TEMPLATE.md).**
> It carries the rules, the UX system, the data model and the SOPs this build
> settled on — including the traps that cost real time.
> Reference docs: `MARKUP.md` (how the file works), `USER-JOURNEYS.md` (ten
> personas and the fold tests).

## What's inside

| File | Purpose |
|---|---|
| `index.html` | The entire interactive ad — markup, styles, and logic in one file. |
| `TEMPLATE.md` | Rules, UX system and SOPs for reusing this app on a new programme. |
| `api/enroll.js` | Serverless function: emails the school + the student on enrollment. |
| `api/notify.js` | Serverless function: emails the school on Coming Soon waitlist signups. |
| `lib/references.js` | Reference numbers: `CSDA-` for an enrollment, `POOL-` for the pool. |
| `lib/email.js` | Resend + SMTP transports, validation, and escaping helpers. |
| `lib/templates.js` | Branded HTML + plain-text email templates. |
| `server.js` | Local dev server that mirrors Vercel (static + `/api/*`). |
| `assets/` | Poster artwork and the four banner strips. |
| `vercel.json` | Static + function config (clean URLs, caching, headers). |
| `EMAIL-SETUP.md` | Gmail SMTP fallback setup (kept, still supported). |
| `THE-TERMINAL.md` | The central lead receiver: exact payload, gates, CORS, tuning. |
| `GITHUB-GUIDE.md` | Plain-language guide to branches, commits and deploying. |
| `SETUP-CLICK-HERE.md` | **Start here** — one-command or dashboard setup for emails. |
| `START-HERE-EMAIL.md` | The full click-by-click Resend + Gmail walkthrough. |
| `scripts/setup-vercel.mjs` | `npm run setup-email` — writes Vercel env vars and redeploys. |
| `scripts/check-email.js` | `npm run check-email` — verifies credentials before you deploy. |

## Behavior

- **On launch** the landing page shows the four term cards, the tagline, the four
  term description cards, the schedule bar and the countdown.
- **Term 1 — Graphic Design (Communicate)** is **active / now enrolling**. Clicking
  the card (or any "See term details" / "Enroll in Term 1" button) opens a
  **full-screen Term 1 view** that hides the landing page entirely, with a
  "Back to program" control and an Esc shortcut. It has a 3-step journey:
  1. **The program** — Term 1 poster, what students learn, core competencies,
     TLE-ICT aligned badge, quick facts.
  2. **Fees & dates** — early-bird pricing emphasised: ₱3,600 online / ₱4,680 onsite
     (regular ₱4,000 / ₱5,200), 10% off until Dec 28 2026, full-year totals,
     ₱1,000 trial pass, completion bonus.
  3. **Enroll** — a single "Enroll in Term 1" button that opens the enrollment popup,
     which now includes **applicable discount checkboxes** and a live total.
  A progress rail tracks the steps, each page has Back/Continue, and the Term 1
  poster stays pinned beside the copy on wide screens.
- **Terms 2–4** are **locked**: clicking any panel or card opens a **Coming Soon** popup with the term's topics, output, and a "Notify Me" email form.
- **Launch animation**: header, term banners, tagline, detail cards, and footer stagger in on load; panels gently float, the title shimmers, and the "Now Enrolling" dot pulses. Respects `prefers-reduced-motion`.
- **Live countdown** to Term 1 start: **January 15, 2027, 3:00 PM (PHT)**.
- Schedule bar: **8 sessions • Fridays 3:30–5:00 PM • Online / Face to Face**.
- Fully responsive (4 → 2 → 1 columns), keyboard friendly (`Esc` closes popups), print-friendly.

## Run locally

```bash
npm install
cp .env.example .env    # add SMTP_USER / SMTP_PASS, or set EMAIL_DRY_RUN=true
npm run dev             # http://localhost:8000
```

`npm run dev` serves the page **and** the `/api/*` email functions, so the enrollment
flow works exactly as it will on Vercel. With `EMAIL_DRY_RUN=true` nothing is sent —
the server logs the emails it would have delivered.

> A plain static server (`python3 -m http.server`) still renders the page, but
> **Reserve My Slot** will fail because there is no backend to send email.

See **[EMAIL-SETUP.md](EMAIL-SETUP.md)** for the Gmail app-password walkthrough.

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

## How enrollment works

Clicking **Reserve My Slot** collects the student's name, grade, mode, student email,
parent email, and optional notes, then `POST`s to `/api/enroll`. That function:

1. Emails **`horizonenrollments.csda@gmail.com`** with the full record, a reference
   number (`CSDA-XXXXX-XXXX`), and `reply_to` set to the parent.
2. Emails the **parent** (student cc'd when provided) a confirmation with the
   schedule, start date, and "what happens next".

All transactions are handled over email — the site never takes payment. The
confirmation tells the family that payment instructions follow by email, and the
school's copy reminds staff to reply with those instructions.

If the school email fails, the visitor sees an honest error with the direct
address instead of a fake success — no registration is ever silently lost.

## The Terminal (central lead intake)

Both capture forms — **Enroll** and the **waitlist pool** on an unopened term —
also `POST` a JSON copy of every submission to the school's shared receiver:

```
POST https://theterminal-lake.vercel.app/api/catch
Content-Type: application/json

{ "app_id": "homeschoolads",
  "source_email": "courseregistration.csda@gmail.com",
  ...every submitted field, plus full_name / email / phone / program / message }
```

There is **no API key**, and none should be added: the receiver authenticates on
`app_id` + `source_email`, and anything in a browser file is public anyway.

The copy is **fired and never awaited**, with a 5-second `AbortController`. A
receiver that is slow, down, or misconfigured cannot delay the confirmation
screen or show the family an error — the enrollment already reached the school.
Bot submissions (the `#f-website` honeypot) are suppressed so the lead list
stays clean, and automated suites cannot reach the live endpoint at all.

Prove it:

```bash
npm run check-terminal   # 115 checks against a local sink; never dials the receiver
npm run check-receipt    # 158 checks: the parent receipt and its Terminal row, both received on sockets
npm run build            # parse every file and every export; this repo has no bundler
```

Operational note: the call is cross-origin, so `/api/catch` must answer the CORS
preflight with `Access-Control-Allow-Origin` and
`Access-Control-Allow-Headers: Content-Type`. If emails arrive at the school
inbox but no rows appear in The Terminal, that is why. Full details, the exact
payload and the tuning switches are in **`THE-TERMINAL.md`**.

## Customize

- **Activate a new term**: in `index.html`, set `active: true` for that term in the `TERMS` object and swap the badge/lock classes on its panel.
- **Change the start date**: update the `target` date in the countdown script (`2027-01-15T15:00:00+08:00`).
- **Change who gets notified**: set the `SCHOOL_EMAIL` environment variable (defaults to `horizonenrollments.csda@gmail.com`).
- **Email copy**: edit `lib/templates.js`. Plain-text versions live beside each HTML template.
- **Stop the Terminal copy**: set `?terminal=off` on any URL, or `CONFIG.terminal.enabled = false` in `index.html`. No code change needed for a preview.

## Email configuration

**Gmail SMTP is the channel.** One submit sends **two** emails at the same
moment — the registrar's copy and the parent's confirmation — both from
`horizonenrollments.csda@gmail.com`, sharing one reference.

```bash
SCHOOL_EMAIL=horizonenrollments.csda@gmail.com
SMTP_USER=horizonenrollments.csda@gmail.com
SMTP_PASS=<16-character Google App Password>
EMAIL_DRY_RUN=false
```

That is the whole configuration. `EMAIL_PROVIDER` is not needed: with
`SMTP_USER` and `SMTP_PASS` present, SMTP is chosen. Walkthrough in
**[EMAIL-SETUP.md](EMAIL-SETUP.md)**; the deliverability details, which matter
more than the credentials, are in §4 there.

| Message | Goes to | Reply-To |
|---|---|---|
| Registrar's copy | `SCHOOL_EMAIL` | the parent |
| Parent's confirmation | the parent | the school |

Why not Resend by default: without a verified domain it can only deliver to the
account that owns it, so a parent's confirmation is *refused*, not delayed. It
remains available for a future domain — set `RESEND_API_KEY` and
`EMAIL_PROVIDER=resend`.

**Check a deployment without sending anything:**

```bash
curl -s https://your-site.vercel.app/api/status | jq
```

It answers `emailLive: true|false` and lists what is missing — no secrets, no
test email. Worth hitting after any redeploy.

**Verify the emails themselves** (needs `npm install --no-save smtp-server`):

```bash
node tools/tests/mailsim.js     # 38 assertions against a real local SMTP server
```

It posts an enrollment, receives both messages over a socket, and checks the
headers, subjects, both parts of the body, and the half-delivered cases.

## Discounts & pricing

The enrollment popup shows only the discounts that are actually available, and
decides that **from the clock** (no manual edits needed):

| Discount | Behaviour |
|---|---|
| **Early Bird** (10% off) | Shown while before 28 Dec 2026, 11:59 PM Manila. Shows a countdown chip, turning red inside the final 7 days. **After the deadline it disappears entirely** — not just disabled. |
| **Trial Day** (₱1,000) | Always available. Choosing it replaces the term, so it clears and disables Early Bird. |

A running **Total** recalculates as the mode or discounts change, and the chosen
discount plus the quoted total are included in the school notification email.

Thresholds live in one place — `PRICING` near the top of the `<script>` in
`index.html`:

```js
const PRICING = {
  base:      { Online: 4000, 'Face to Face': 5200 },
  earlyBird: { pct: 10, deadline: '2026-12-28T23:59:59+08:00' },
  trial:     { price: 1000 }
};
```

## Pricing maths

Each term is **8 sessions**, so the per-session rate divides cleanly:

| | Term (8 sessions) | Per session | With early bird | Per session |
|---|---|---|---|---|
| Online | ₱4,000 | ₱500 | ₱3,600 | ₱450 |
| Face to Face | ₱5,200 | ₱650 | ₱4,680 | ₱585 |

Annual (all three terms) is ₱14,400 online / ₱18,720 onsite — a ₱1,600 / ₱2,080
saving versus paying term by term. **All figures on the page are per term, not
annual.**

### Promos

| Promo | Effect | Combines? |
|---|---|---|
| Early bird | 10% off the term fee, until 28 Dec 2026 | Yes — stacks with sibling |
| Sibling bundle | 10% off the **2nd child's** single-term fee. Because two students are enrolled, the quoted total is **both fees**, not one discounted fee. Ticking it **reveals a required name + grade field for the 2nd child** — submitting without them is blocked, so the promo cannot be claimed for a single student | Yes — stacks with early bird |
| Trial day | ₱400 online / ₱500 onsite for **one session**; the fee is **credited against the term fee** if the family continues | No — it replaces the term |
| Bring-a-Friend | ₱500 homeschooler + ₱650 non-homeschooler friend, one shared session, same day | No — it replaces the term |

### Household totals

A sibling enrollment quotes the **household** total, because two students are
being enrolled:

| Scenario (Online) | 1st child | 2nd child | Total |
|---|---|---|---|
| Sibling only | ₱4,000 | ₱3,600 | **₱7,600** |
| Sibling + early bird | ₱3,600 | ₱3,600 | **₱7,200** |

Face to Face: ₱9,880 and ₱9,360. Early bird applies to the 1st child (it is a
time-based promo open to everyone); the sibling rate applies to the 2nd.

Trial and Bring-a-Friend are **single sessions**, not term purchases, so they
replace the term fee rather than discounting it. Selecting either disables the
term-based promos. Early bird and Sibling are both percentage cuts on the term
fee and stack (10% + 10% = ₱3,200 online).

A sibling enrollment is two students, so the second child is a real record, not a
flag: their name and grade travel to the API (`siblingName`, `siblingGrade`) and
appear as their own row in the school email and in the parent's confirmation.

All of this is one function, `computeTotal(mode, opts)` — change a rate in
`PRICING` and the popup, the live total, the confirmation receipt and both
emails follow.

The confirmation receipt shows the per-session rate next to the discount, so a
family can verify the arithmetic themselves: 450 × 8 = 3,600.

## Course outlines

Every term's eight sessions live in one `OUTLINES` map near the top of the
script — session title plus what the students actually do in the room, and the
term's schedule and final output. `outlineBlock(n)` renders that data, so the
same wording appears in two places:

- **the Term 1 card** opens the walkthrough on its syllabus page
- **the Term 2–4 cards** put their own syllabus in the "coming soon" popup,
  above the term dates and the notify form

Editing a session description in `OUTLINES` updates both surfaces at once. The
test suite fails if a session topic is ever duplicated across the year, or if
the two surfaces drift apart.

### Watch out: `.modal-body li` reaches everything

The modal's generic bullet rule (`.modal-body li` + `.modal-body li::before`
with a ★) applies to **every** list inside a popup, including lists that supply
their own markers. When such a list is a CSS grid, the inherited ★ becomes a
real grid item and silently steals a column.

That is exactly what happened to the syllabus: the star took column 1, the
number badge took column 2, and the text was pushed into row 2 of a 22px
column — so every word stacked on its own line. The term-date list hit the same
thing earlier and carries the same one-line fix (`content:none`).

Two rules of thumb:

1. A list rendered inside the modal gets **its own scoped `::before` reset**
   (`content:none`). Never rely on `display:none` alone.
2. The reset must **beat `.modal-body li::before` on specificity** — use a
   scoped selector like `.outline .outline-list li::before`, not `!important`.

## Term calendar

Terms are **chained, not hard-coded**. Each is 8 Fridays; the next term starts one
break-length after the previous term's final session, so the one-week break holds
even when holidays push a term later.

| Term | Dates |
|---|---|
| 1 · Graphic Design | Jan 15 – Mar 5, 2027 |
| 2 · Digital Illustration | Mar 19 – May 21, 2027 (skips Mar 26, Apr 9) |
| 3 · Motion Graphics | Jun 4 – Jul 23, 2027 |
| 4 · Video Editing | Aug 6 – Sep 24, 2027 |

**Holidays are handled by cancellation, not by shifting a single class.** A Friday
that lands on a holiday is skipped and the term runs one week longer, so the
count stays at 8 and the end date is always a real class day. Term 2 currently
skips **Apr 2 (Good Friday)** and **Apr 9 (Araw ng Kagitingan)**.

Everything derives from `TERM_PLAN` + `HOLIDAYS` at the top of the script: the
receipt schedule, payment due dates, and the dates shown in each locked term's
popup. Add a holiday to the map and the affected term re-flows automatically.

Locked terms show their full dates in the popup — range, all 8 Fridays, which
holidays were skipped, and when the next term resumes.

## Payment plans

Three options, chosen on the Fees page. **Due dates are computed from the term
calendar**, never typed in, so moving the term moves the schedule:

| Plan | Split | Due dates |
|---|---|---|
| Full payment | 100% | On confirmation (no fixed date) |
| Option 2 | 50 / 50 | On confirmation, then before session 5 — **Feb 4, 2027** |
| Option 3 | 50 / 30 / 20 | On confirmation, before session 6 — **Feb 11**, before session 8 — **Feb 25** |

**The first installment is not tied to a calendar date.** A seat cannot be paid
for before it is verified, so stage 1 falls due once the registrar has called and
confirmed the enrollment — within `FIRST_PAYMENT_GRACE_DAYS` (3), backstopped by
the first session, since a seat cannot be held past class start. Later stages
still fall before named sessions.

Amounts follow the rate in force (early bird or regular) and the chosen mode.
Example at ₱3,600: Option 3 is ₱1,800 + ₱1,080 + ₱720. Each due date is labelled
by the session it precedes, so the family can see how payments line up with
classes. The plan is recorded on the registration and shown in both emails.

### Where the plan appears

The plan is chosen on the Fees page and then **mirrored on the enrollment page**
above the Enroll button — title, every installment with its date and amount, the
term total, and a Change link back to the fees. It follows the mode selected in
the form, so switching to Face to Face re-quotes it at the onsite rate. It is
also repeated on the confirmation receipt and in both emails.

## Enrollment requirements

The form requires the parent/guardian's **name, contact number and email**, with
a disclosure that a CSDA registrar will call to confirm the enrollment and the
accuracy of the details. Enrollment is blocked without a reachable number.

The last page carries a statement that the page is accurate as of today but the
form is a **temporary enrollment form**; that all transactions are handled by
email with a **receipt for every payment**; that **online classes are confirmed
before they begin**; and that until details are verified and payment receipted a
seat is **held, not confirmed**.

## Modal closing rule

The popup closes on the backdrop only when the press **starts and ends** on the
backdrop, within a 12px drag tolerance. A plain `click` handler is not enough:
the browser dispatches click on the nearest common ancestor of mousedown and
mouseup, so dragging the modal's scrollbar — or selecting text in a field and
releasing outside — targets the overlay and used to close the form mid-entry,
losing everything typed. Do not simplify this back to `if (e.target === overlay) closeModal()`.

## Splash screen

The official logo (`assets/csda-logo.png`, embedded) holds for **3 seconds** on a
**white** field with a thin progress bar, then lifts to reveal the landing page.
The wordmark under the CSDA mark is dark plum, so it is illegible on a dark
background — the field has to be light for the logo to read. The mark itself is
dead-centre; the progress bar is absolutely positioned at the bottom rather than
sharing the grid, so it can't nudge the logo off centre. The body is
scroll-locked while it shows. Reduced-motion users get a 300 ms beat instead of
the full hold.

**It plays once per device.** On finishing, the page writes a timestamp to
`localStorage` under `csda.splash.seen`, and every later visit skips straight to
the landing page. There is no fingerprinting or hardware probing — a browser
storage key is the whole mechanism, which is why it survives a refresh and a
revisit but not a private window. Every `localStorage` access is wrapped in
`try/catch`, because private modes and blocked-cookie settings throw on access;
in those browsers the splash simply plays every time rather than breaking.

Two query flags override it, which is how you show the ident to someone or test
a change without clearing storage:

| URL | Effect |
|---|---|
| `index.html?splash=1` | plays the splash even on a device that has seen it |
| `index.html?splash=0` | skips it even on a brand-new device |

## The enrollment popup and its receipt

The popup is a **form, not a second pitch**. The term title, blurb, syllabus and
headline price all sat on the fees page one click earlier, so repeating them
only pushed the first field below the fold. The heading is now just
"Enrollment form" plus a one-line reminder of the dates; the fields start
immediately.

On success the receipt finishes with the **payment schedule**, as its own
numbered block after the total — one row per instalment, each with its amount
and its due date. It replaces the old prose paragraph ("Payments: ₱1,800 on
confirmation, ₱1,080 by Feb 11…") that was easy to skim past. The first row is
always `On confirmation of your seat`; the later rows are calendar dates
derived from the session list, never hardcoded.

The landing page also no longer repeats itself: the four detail cards under the
tagline duplicated the four term panels above them line for line, so they were
removed. The `.card` CSS block stays because `.pill` is defined inside it.

## The countdown

The counter is **predictive, not dated**. It reads the term list and aims at the
first term whose opening session has not happened yet, so it rolls itself from
Term 1 → Term 2 → Term 3 → Term 4 with no edits to this file. Once Term 4 has
started the year is over, so it wraps to next January rather than sitting at
zero.

Each term is measured from its opening session at **3:30 PM Philippine time**;
the day count is anchored to midnight Philippine time so the label and the date
below it never disagree by up to a day. The label names the term, its course and
its start date, the facts column above repeats the same date, and a line beneath
says when the term after it opens — all three come from one function, so they
cannot contradict each other.

A tab left open across a term opening re-points itself (it re-checks every tick,
and again on `visibilitychange`, since background tabs throttle timers), and
shows a one-time toast naming the new term.

## Handy details

- **Term 1 start**: January 15, 2027, 3:00 PM PHT — drives the live countdown.
- **Schedule**: 8 sessions, Fridays 3:30–5:00 PM, Online / Face to Face, Grades 4–10.
- **Every picture is embedded in `index.html` as a `data:` URI** (WebP, 6 images,
  ~240 KB total). The page fetches nothing external, so it cannot show a broken
  or blank image no matter how it is hosted — Vercel, GitHub Pages, or opened
  straight from disk. Re-inline with:
  `python3 - <<'X'` (see the build note below) if you swap the artwork.
- **Panel artwork**: `assets/term-art-1..4.jpg` are the four looping card images
  (kept as the editable masters; the page uses the embedded copies).
  Each one sits in a fixed card frame and slowly tours its own four corners, so
  the whole picture passes through the window over one loop and returns to where
  it started. The card never moves, resizes or changes shape — only the picture
  inside drifts. Loop lengths are staggered (46s / 52s / 43s / 49s) so the four
  cards never scroll in unison. Speed and zoom-per-card live in the `.t1`–`.t4`
  rules as `--pan` and `background-size`.
- *(superseded)* `assets/touch-art-1..4.jpg` were the four banner strips cropped
  from the general poster, cut inside each panel's zigzag edge so no neighbouring
  panel leaks into the frame.
- **Term 1 pages**: the artwork on the Program and Program Details pages is two
  **student-work spreads** — `assets/term1-spread-1.png` (SummIT coffee brand,
  6 panels) and `assets/term1-spread-2.png` (BADUKEN apparel + CSDA identity,
  5 panels). Both are very wide (4.2:1 and 3.2:1), so they travel as a conveyor.
- **Panels are equal height.** The walkthrough row stretches (`align-items:
  stretch`), the picture panel fills it and the artwork takes whatever height is
  left, so the two panels always end on the same line — no per-page numbers. The
  panel is roughly 2.2:1 tall while the artwork is 4.2:1, so one conveyor at the
  panel's height would mean a ~3x blow-up full of dead black. The frame instead
  carries **three stacked conveyors**, each at the artwork's own scale, each
  starting a third of the cycle later (`animation-delay` -21s / -42s on page 1)
  so the rows never line up into a visible repeat. The 3:4 frame is gone; stacked
  layouts under 900px give the panel its own 3:2 frame and drop the third row
  under 620px. Check it with `/tmp/panels.js`, which drives a real browser —
  jsdom has no layout engine, so it cannot see any of this.
- **The loop is seamless**, which takes two steps:
  1. the artwork is pre-stitched — rotated so the loop starts inside a dark
     gutter, then its last 90px dissolved into its first 90px;
  2. the track holds two copies and slides exactly one copy width
     (`translateX(0)` → `translateX(-50%)`), so the reset frame is
     pixel-identical to the start. Verified: RMSE 0.0000 at the wrap.
  The image is declared once per card as `--art`, so the second copy costs no
  extra file size. Speeds: 64s (page 1), 56s (page 2).
- *(superseded)* `assets/v1-term1-poster.jpg` and `assets/v1-term1-details.jpg`
  were the two poster pages. They are painted as **CSS
  backgrounds** (not `<img>`), so a slow or blocked request can never render a
  broken-image icon. The `v1-` prefix versions the filename so a cached URL can
  never pin a stale response — bump it if you replace the artwork.
- **Asset caching**: `/assets/*` is served `max-age=0, must-revalidate`. Do not
  re-add `immutable` unless filenames are versioned.
- **⚠ The poster artwork was the last stale copy.** `poster.jpg` printed
  *Fridays 3:00–4:30 PM* and *TERM 1 Starts JANUARY 8, 2027* long after both
  were corrected everywhere else — a flattened JPEG is invisible to every text
  search, so nothing caught it. It has been repainted to **January 15, 2027** and
  **Fridays 3:30–5:00 PM** in place, at the original position, size and colour.
  `v1-term1-details.jpg` still carries the old date and price and is archival
  only — do not publish it. `datecheck.js` §8 pins both files by hash so the
  next edit has to restate what they print.
- **Brochure**: the page's secondary button opens
  `assets/CSDA-Creative-Digital-Arts-Brochure.html` — a ten-page A4 brochure
  (cover, the year at a glance, all four course outlines with every session date,
  fees, the three payment plans, the four offers, how to enrol, back cover with
  contact details). It is fully self-contained, so it opens and prints with no
  internet and no assets folder. Rebuild it from the site's own numbers with
  `node tools/brochure/build.js` — see `tools/brochure/README.md`. Print with
  A4, margins **none**, and **background graphics on**, or the cover rule and
  the dark bands will not print.
- **Form endpoint**: set `CONFIG.endpoints.enroll` / `.notify` in `index.html`
  (e.g. a Formspree URL). Left as `null`, submitting shows the success state without sending.

## Credits

Cordillera School of Digital Arts — 3rd Level, 237 Avenue by GAV Bldg., Upper Bonifacio St., Holy Ghost Proper, Baguio 2600.
