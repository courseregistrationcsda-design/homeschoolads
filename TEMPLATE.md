# APP TEMPLATE — rules, UX system and SOPs

> **2026 secure-intake override.** This is primarily a historical UX reference.
> Any section below that describes direct SMTP/Resend delivery, student email,
> local PII fallback, automatic success during an outage, or seat reservation is
> retired and must not be copied. The active integration contract is in
> `README.md`, `PRIVATE-SETUP.md`, `lib/`, `api/`, and `apps-script/`.

> **What this is.** The CSDA Creative Digital Arts ad was built as a phone-sized
> app. This document is the transferable part: the rules that made it work, the
> UX system you can reuse on the next one, and the SOPs to ship it without
> breaking anything.
>
> **Who it's for.** Whoever builds the next programme ad — another CSDA term, a
> different school, a different course. Read §1 and §2 before writing code.
> Read §7 before changing a price.
>
> **Historical baseline:** the earlier layout build recorded 24 design suites
> and zero horizontal overflow at 320 / 390 / 480 / 768 / 1280. Those counts are
> not the current release gate; use the commands in §11 for this integration.

---

## Contents

| § | Section | Read when |
|---|---|---|
| 1 | [The eight rules](#1-the-eight-rules) | before you start |
| 2 | [Architecture](#2-architecture) | before you start |
| 3 | [UX system](#3-ux-system) | designing screens |
| 4 | [Content rules](#4-content-rules) | writing any copy |
| 5 | [Accessibility contract](#5-accessibility-contract) | styling anything |
| 6 | [The data model](#6-the-data-model) | touching money or dates |
| 7 | [SOP — change a price or date](#7-sop--change-a-price-or-date) | the most common edit |
| 7a | [SOP — change a registrar or the bank account](#7a-sop--change-a-registrar-or-the-bank-account) | a staff change |
| 7b | [SOP — when a deposit screenshot lands](#7b-sop--when-a-deposit-screenshot-lands-in-the-inbox) | every payment |
| 8 | [SOP — rebuild the brochure](#8-sop--rebuild-the-brochure) | after any data change |
| 9 | [SOP — add a screen](#9-sop--add-a-screen) | extending the app |
| 10 | [SOP — email and deployment](#10-sop--email-and-deployment) | going live |
| 11 | [SOP — QA before shipping](#11-sop--qa-before-shipping) | every release |
| 12 | [Definition of done](#12-definition-of-done) | every release |
| 13 | [Traps that cost real time](#13-traps-that-cost-real-time) | when something breaks |
| 14 | [Start a new programme from this](#14-start-a-new-programme-from-this) | new build |

---

## 1. The eight rules

These are the decisions that survived contact with real bugs. Each one has a
failure behind it.

### 1. Be a file, not a website

One `index.html`. No build step, no framework, no bundler. Artwork is embedded
as `data:` URIs. Every asset the page *needs* is inside the file.

**The one external dependency is the webfont** (`fonts.googleapis.com`:
Archivo, Inter, Caveat). It is allowed because it **fails gracefully** — the
font stack falls back to `'Noto Sans','DejaVu Sans',system-ui`, and the page is
fully usable and fully readable without it. Verified by blocking every external
host in Chromium: layout, artwork, countdown, colour and CTA all render.

**Why the rule matters anyway:** the page must open from a USB stick, from a
phone with no signal, and from a Facebook in-app browser on 3G in Baguio. Any
dependency that is *required* to see or operate the page is a way the page fails
to exist. A font that degrades is decoration; a script that must load is a
single point of failure.

**Allowed outward links:** the brochure (`/assets/…-Brochure.html`, same
origin), the Facebook Page, and `m.me` for Messenger. Nothing else.

> **Do not add a CDN script, an icon font, or an analytics tag.** The first two
> break the offline promise; the third is a privacy decision the school has not
> made.

### 2. The fold is the product

Anything that matters must be visible without scrolling on a 740px-tall phone.
The screen exists to answer one question for one impatient person.

**Why:** the "Request enrollment" button used to sit at 822px — a full screen down,
under a hero photo, a 60px heading, four decorative pills and a stat grid that
repeated the card above it. A parent who had already decided had to go looking
for the way in.

**Test:** review the ten visitor questions at supported phone heights and keep
the primary action above the fold; include any automated check in the current
browser harness rather than an untracked scratch script.

### 3. Never invent a fact

No price, date, discount, mode, address or output that the school did not say.
When two sources disagree, **say so and stop** rather than pick one.

**Why:** the brochure once shipped a PHP 1,000 trial beside a page selling it at
PHP 400. Both were "true" — to different drafts.

**The rule in practice:** if a number is not in `PRICING` / `CALENDARS`, it is
not on the page.

### 4. One source of truth per fact

Prices, dates, discounts and outlines live in maintained data objects. Browser
screens, modals and saved-request receipts read from the page objects; server
validation allowlists the submitted choices; the brochure keeps an explicitly
reviewed print copy.

**Why:** a price typed in six places is five chances to be wrong.

### 5. Navigation is never covered

The tab bar outranks every layer that can cover the screen (journey 40, push
stack 40, modal 70 → bar 80). Tapping any tab dismisses an open card,
**including the tab you are already on**.

**Why:** a modal opened from Home made the Home tab look dead, because `show()`
returned early when the screen had not changed. And the journey — a full-screen
overlay — hid the desktop-only top bar, so a phone user had no visible exit at
all.

### 6. Every overlay has a visible exit

If a layer can take the whole screen, it carries its own close control.

**Why:** `#journey-back` and `#journey-close` were `display:none` inside the
phone. The journey was escapable only by guessing the Android back button.

### 7. A dead end is a bug

Every state a parent can reach must offer a next step. A tap that appears to do
nothing is worse than a slow one.

**Why:** "Continue to enrollment" set journey page 3 — an empty `<div>` — then
tried to focus `#journey-enroll`, an id that existed nowhere. "Enroll in Term 1
first" called `showEnroll()` *underneath* the open modal. Both looked broken.

### 8. No JS, still a flyer

The `<noscript>` block must carry the programme, the term, the price, the mode
and the email. The app is the enhancement, not the requirement.

---

## 2. Architecture

### 2.1 Shell

```
body
├── noscript-doc          static fallback, carries the essentials
├── #splash               3s ident, once per device
├── .bg                   decorative ground (behind everything)
└── .app-shell            height:100dvh; centres the column on wide screens
    └── .phone            max-width:480px; full-bleed below 521px
        ├── header.app-bar   logo→FB · messenger · title · back · 2027 pill
        ├── main.viewport    the ONLY scrolling area
        │   └── section.screen[data-screen]  ×5  (home/terms/fees/enroll/help)
        ├── #stack.stack     push overlay, z 40 — inset:0, content scrolls
        │                    UNDER the frosted tab bar
        ├── #overlay         dim layer, z 70, stops at the bar
        ├── nav.tabbar       z 80 — always on top, always tappable
        └── #toast
```

`#term1-journey` is **not** a child of `.phone` — it is `position:absolute;
inset:0` and resolves to the initial containing block, so it ignores the centred
column on desktop. It is moved into `.phone` at runtime by `openStack()`.

### 2.2 Routing

| Thing | Mechanism |
|---|---|
| Screens | `show(name, {hash:true})` — toggles `hidden`, sets `#hash` |
| Deep link | `#fees`, `#enroll` on load |
| Push overlay | `openStack(el)` / `parkStack()` / `closeStack(instant)` |
| Modal | `openModal(head, body)` / `closeModal()` |
| Countdown terms | roll over automatically from `CALENDARS` |
| Splash | `?splash=0` disables, `?splash=1` forces |

**State that must be preserved:** the journey is a permanent node. `closeStack`
**parks** its children in a hidden container rather than destroying them, so the
second open still has something to push. Read that comment before touching
`parkStack`.

### 2.3 Keys and storage

| Key | Purpose |
|---|---|
| `csda.splash.seen` | splash plays once per device |
| `csda.countdown.term` | last term the counter showed |

These keys contain no submitted form data. Enrollment and notify-me PII is never
stored in browser `localStorage`. A successful UI state requires confirmed
server-side Sheet storage.

Every remaining `localStorage` access is wrapped in `try/catch` — private mode
throws, and an unstoreable browser must simply see the splash again, not a
broken page.

### 2.4 Endpoints

| Route | Body | Notes |
|---|---|---|
| `GET /api/config` | none | public non-secret readiness and approved privacy metadata |
| `POST /api/enroll` | student, guardian, consent, plan and quote | validates, signs, stores first, then attempts guardian + staff email |
| `POST /api/notify` | guardian contact, interest and consent | stores in `notifyme`; no immediate email |

Vercel validates and HMAC-signs requests for a new isolated Apps Script web app.
Apps Script provides shared rate limiting, locking, idempotency, exact Sheet
schemas, formula neutralization and references. A non-empty `website` honeypot
is discarded without storage.

**Client rule:** `submitForm()` shows success only for a response containing
`ok:true` and `stored:true`. Offline, timeout, 500, schema failure, and disabled
configuration remain visible failures. The same request UUID is reused for an
in-page retry so Apps Script can return the existing row without duplicate mail.

---

## 3. UX system

### 3.1 Tokens

```css
--ink:#221a3a      --paper:#ffffff     --maxw:480px
--green:#2f7d3a    --cream:#fdfcf8     --tabs:66px
--berry:#990340    --line:#e8e6df      --pad: (screen gutter)
```

**Text — every colour resolves to one of these**

| Token | Value | Contrast on cream | Use |
|---|---|---|---|
| `--t-strong` | `#221a3a` | 13.9:1 | headings, values |
| `--t-body` | `#3a3358` | 9.4:1 | running copy |
| `--t-muted` | `#5f6672` | 5.6:1 | labels, captions |
| `--t-faint` | `#6b7280` | 4.7:1 | quietest allowed — never < 11px |
| `--t-green` | `#2f7d3a` | 5.0:1 | eyebrows, accents |
| `--t-money` | `#14742f` | 5.7:1 | savings, success |

**Type scale** — seven steps, 1.2 apart. No half-pixels: `11 / 12 / 13.5 / 15 /
18 / 22 / 30`.

**Why this exists:** the file once held five near-identical muted greys
(`#9aa0ab #9b97a8 #a8a5b5 #a8adb6`) and thirty ad-hoc font sizes including 9.5,
10.5, 11.5, 12.5. That is how forty text elements end up below AA without anyone
noticing.

### 3.2 The fold budget (390 × 844, viewport 718px)

| Element | Budget |
|---|---|
| Hero photo | ≤ 20vh |
| Heading | 2 lines max |
| Audience + public note | 3 lines |
| Countdown card | the tallest fixed block |
| **Primary CTA** | **must end above 718px** |

Measured state: CTA occupies 577–627 at 844px tall, 563–613 at 740px. At 667px
it sits ~11px below the fold — accepted, because closing that gap means cutting
either the audience line or the countdown cells, and both were explicitly kept.

**What was cut to get there:** the four decorative tag pills ("Design it /
Illustrate it / Bring it to life / Tell a story") and the stat grid, which
repeated the count card directly above it. Both still exist on wide screens.

### 3.3 Screen patterns

| Screen | Answers | Pattern |
|---|---|---|
| **Home** | what is it, when, how do I start | hero → audience → countdown → CTA → year list |
| **Terms** | does this clash with my life | 4-row schedule table **first**, artwork cards after |
| **Fees** | what does it cost | accordions with a one-line hint while shut |
| **Enroll** | how do I sign up | price card → form → plan → submit |
| **Help** | who do I talk to | green contact card **first**, questions after |

### 3.4 Components worth copying

**Contact card** — leads Help, modelled on the school's poster. Tap-to-call
block at 52px, the two registrar names, email pill, Messenger pill, address.
All text clears AA on the gradient (worst case 4.80:1).

**Accordion with a hint** — a closed section still carries its headline fact
(`Siblings, friends and referrals · Sibling bundle 10% off · friend PHP 500 +
650`). A saving behind a tap nobody makes is not a saving.

**Raised centre tab** — 48px knob, `top:-19px`, `border:4px solid var(--paper)`.
Its 19px overhang is the reason every scroll box inside the stack must end
`calc(var(--tabs) + 19px)` above the bottom.

**Countdown** — four ticking cells on the phone. Seconds falling is the point;
a static "37 days to go" was tried and reverted. The live text line stays in the
DOM, visually hidden, for screen readers.

**Journey close** — `.journey-x` in the progress-rail row, not floating over the
artwork. A floating ✕ over the poster's first line is the classic phone-tour bug.

### 3.5 The ten personas

Every release should be checked against these. Full scores in
`USER-JOURNEYS.md`.

| # | Visitor | One question |
|---|---|---|
| 1 | Decided parent | where do I sign? |
| 2 | Price shopper | how much? |
| 3 | Schedule checker | does it clash? |
| 4 | Sceptic | is this real? |
| 5 | Wrong-term visitor | can I do anything now? |
| 6 | Returning parent | where are the fields? |
| 7 | Low-vision parent | can I read and tap this? |
| 8 | No-phone visitor | can I email instead? |
| 9 | Sharer | can I send or print this? |
| 10 | Distracted tapper | can I always get out? |

---

## 4. Content rules

1. **Every claim must be true to the source.** If it is not in the data, it does
   not go on the page.
2. **Currency is written `PHP`** in prose and `peso()` / `pesoLite()` in code —
   never a bare `₱` in body copy. The peso sign is missing from many web fonts
   and renders as tofu; the font stack carries `'Noto Sans','DejaVu Sans'`
   specifically for it.
3. **Spelling: "Enroll" / "enrollment".** American, everywhere — button, title,
   step rail, prose. One exception: `homeschooler` names a **price tier** in
   Bring-a-Friend (PHP 500 homeschooler + PHP 650 friend) and stays.
4. **The audience is stated, not implied.** "Homeschoolers, Grades 4–10 ·
   Creatives, Hobbyists and Students" plus "Open to the general public". A
   programme that welcomes everyone must say so, or everyone assumes it is
   closed.
5. **Nothing is charged online.** Say it plainly, everywhere a price appears:
   "Nothing is charged on this page. A registrar confirms your seat by phone and
   email."
6. **A registrar always calls first.** The first payment is due *on that call*,
   never before.
7. **Refunds are stated, not omitted.** Silence reads as a red flag to the
   sceptic persona.
8. **Outdated artwork is imagery, not spec.** `poster.jpg` says "FRIDAYS 3:00 -
   4:30" and `v1-term1-details.jpg` says PHP 1,000; both are student-work
   imagery. Never cite them.
9. **Glyphs are inline SVG paths.** No icon fonts, no emoji, no Unicode
   symbols — they break offline and render differently per OS.

---

## 5. Accessibility contract

Non-negotiable, checked every release.

| Rule | Value |
|---|---|
| Body text contrast | ≥ 4.5:1, always |
| `--t-faint` | 4.7:1 floor; never below 11px; never for required reading |
| Tap targets | ≥ 44×44px — the **label row** counts, not just the input |
| Focus | `:focus-visible` outline on every interactive element (11 rules) |
| Motion | `prefers-reduced-motion` kills entering/push animations (3 blocks) |
| Landmarks | 112 `aria-*` / `role` attributes; one `h1` per screen |
| Live regions | countdown `aria-live="polite"`, toast `role="status"` |
| Modals | `role="dialog" aria-modal="true"`, focus moves in, Esc closes |
| Numbers | `font-variant-numeric: tabular-nums` on anything that ticks or totals |
| Zoom | must survive 200% — no fixed heights on text containers |

**Known exceptions, deliberate:**
- The 19px checkbox inputs are below 44px, but their `<label>` row is 44px — the
  row is the hit area.
- `#f-website` is a honeypot: `tabindex="-1"`, off-screen, never focusable.

---

## 6. The data model

Everything factual lives here. Change these before touching any surface.

```js
PRICING = {
  base:       { Online: 4000, 'Face to Face': 5200 },
  earlyBird:  { pct:10, note:'10% off the regular rate' },  // no date: see below
  trial:      { price:{ Online:400, 'Face to Face':500 } },
  sibling:    { pct:10 },
  friend:     { price:{ homeschooler:500, friend:650 } }
}

// The enrollment window, one rule for every term
NOTICE_DAYS      = 7   // notice appears 7 days before start
LATE_SESSIONS    = 2   // late enrollment through the first 2 sessions
EARLY_BIRD_DAYS  = 15  // early bird runs 15 days from publication
TERM_PLAN[0].published = '2026-12-01'   // later terms inherit the prior notice date
```

| Derived | Rule |
|---|---|
| Early-bird rate | `base − 10%`, rounded |
| Per session | `total / 8` |
| Year | term × 4 (EB 14,400 / 18,720) |
| Sibling | 10% off the 2nd child's term |
| Plans | full · 50/50 · 50/30/20 |

### The enrollment window

One rule, five phases, computed — never typed. `enrollmentPhase(cal, now)` is the
only place that decides whether a term can take a student:

| Phase | Starts | What the page does |
|---|---|---|
| `upcoming` | before publication | "Not open yet" — guardian program-update form |
| `open` | publication date | Normal enrollment |
| `notice` | start − 7 days | Notice banner: starts on X, late enrollment for 2 sessions |
| `late` | start date | "Last call" badge; enrollment continues |
| `closed` | start of session 3 | Grey "Closed" badge, CTA offers next-term updates |

Two consequences that are easy to get wrong:

- **Publication cascades.** Term 1's date is explicit; every later term is
  published on the previous term's notice date. So Term 2 opens Jan 1, 2027,
  which is also the day Term 1's notice appears.
- **Early bird follows publication, not the calendar.** `earlyBirdFor(term)`
  returns `[published, published + 15 days)` — an exclusive end. Every label
  subtracts a millisecond so "until Dec 15" names the last day the promo is
  live rather than the midnight after it.

**Never** put a deadline back in `PRICING.earlyBird`. The single hard-coded
`2026-12-28` deadline it used to hold was quoted on five surfaces and could only
ever describe Term 1; every later printing shipped a date in the past.

**Schedule:** 8 Fridays per term, 1-week break between terms, holiday sessions
skip a week (the term still ends with 8 real dates). Term 1 Jan 8 – Feb 26 2027,
Fridays 3:30–5:00 PM, Grades 4–10, online (Discord) or onsite (Baguio).

**Refund policy (confirmed with the school):** only before the 3rd session;
50% of tuition paid; tuition recomputed at the PHP 650 per-session rate with any
promo waived; nothing from the 3rd session onward. Stated in four places — Fees,
Help, saved-request receipt, and brochure.

> The First-Session Test Drive is **not** mentioned in the refund text: one
> source prices it at PHP 1,000 with a PHP 350 slot fee, the page sells it at
> 400/500. Nothing is claimed about a price we cannot confirm. Resolve this with
> the school before publishing either.

---

## 7. SOP — change a price or date

**Single most common edit. Follow the order exactly.**

1. Edit the constant in `index.html` (`PRICING`, `CALENDARS`, `TERM_PLAN`).
2. **Never** hand-edit a generated price in the brochure, Apps Script email copy, or a modal.
3. For a *date* change, check the phase engine first: `NOTICE_DAYS`,
   `LATE_SESSIONS` and `EARLY_BIRD_DAYS` are the only window knobs, and
   `TERM_PLAN[0].published` is the only typed publication date. Moving a term
   moves its notice, its late window, its cut-off and every later term's
   publication date with it. Grep for a literal date afterwards — if one turns
   up outside a comment, it should have been derived.
4. Run `npm test` and `npm run test:browser`; the current browser suite checks
   all five enrollment phases at their important boundaries.
5. Re-dump and rebuild the brochure (§8), then inspect its print preview.
6. Update `MARKUP.md` §6 and the owner-facing guidance if the rule changed.
7. Recheck the supported viewport widths if the change affected the fold.

**If a maintained test is stale relative to an intentional design change,
update the fixture — do not bend the app back to satisfy a stale assertion.**
Do not rely on old `/tmp` harness names or counts as evidence for the current
secure-intake release.

---

## 7a. SOP — change a registrar or the bank account

A registrar is a **record with their own number**, never a name in a sentence.

```js
// index.html → CONFIG.contacts
{ name: 'Noelle Quitos', role: 'Registrar',
  phone: '0956 5977 279', dial: '+639565977279' }
```

The browser contact UI reads `CONFIG.contacts`; the brochure has its print copy
in `tools/brochure/data.json`. Intake emails are generated by the isolated
`apps-script/Code.gs` and route through the private `CDA_STAFF_EMAIL` Script
Property rather than a Node mail provider.

1. Edit the page record and the brochure data together.
2. `node tools/brochure/build.js` — the brochure prints numbers from `data.json`.
3. Verify that each display number and `tel:` link agree under the Philippine
   leading-zero rule (`0956 5977 279` → `+639565977279`) and that no surface
   pairs one number with two registrars.

> **Why the rule exists.** The page used to say *"call 0925 787 4791 and look for
> Noelle Quitos or Jofel Valencia."* One number, two names. A parent who wanted
> Noelle dialled it, Jofel answered, the parent asked for Noelle, heard *"she is
> not here"*, and rang off — having done exactly what the page told them to.

**Bank details** live in `CONFIG.payment` (page) and `data.json` (brochure).
The saved-request email intentionally does not instruct a family to pay; the CSDA
team must first review and confirm enrollment. Keep the page and brochure copies
byte-identical and verify them before publishing.

---

## 7b. SOP — when a deposit screenshot lands in the inbox

Whoever monitors the privately configured `CDA_STAFF_EMAIL` inbox runs this. It is a process, not
a preference: each step exists because doing it in the other order has cost a
family money.

**1. Find the reference.** In the subject of the reply — it is already there if
they replied to the confirmation — or on the deposit slip.

| Prefix | What you are holding |
|---|---|
| `CSDA-` | a stored enrollment request pending staff review |
| `NOTIFY-` | a stored guardian program-update request |

**2. Check the screenshot against the quoted amount.** Open the registrar's copy
of the same reference; its subject carries the plan, the discount and the total.
The slip should equal the **first installment**, not the term total, when the
family chose a plan.

**3. Confirm the seat by call, not by email.** The payment is evidence, not
verification. Ring the parent on the number on the form, confirm the seat, and
only then mark it.

**4. If the amount is short or wrong**, reply to the same email — the `Reply-To`
already points back at the parent — quoting the reference and the figure from the
registrar's copy. **Do not ask a family to deposit a second time** until the
first transfer is confirmed as received.

**5. If no reference is visible**, reply and ask for it rather than guessing from
a name. Two children in one family produce two references and two payments.

> A payment to any account other than the CSDA account is **not a payment**. The
> email promises CSDA will never ask for a deposit to a personal account. If a
> parent reports such a request, treat it as fraud and reply from the school
> address confirming the only correct account.

---

## 8. SOP — rebuild the brochure

The brochure contains **no hand-typed price**. It is generated from
`tools/brochure/data.json`, a dump of the live arrays.

```bash
npm run dev                     # keep the local server running on :8000
node tools/brochure/dump.js     # in a second terminal; set CHROME_PATH if needed
node tools/brochure/build.js    # writes assets/…-Brochure.html, 10 A4 pages
```

**Then check it:**

```bash
grep -c 'color::' assets/CSDA-Creative-Digital-Arts-Brochure.html   # must be 0
```

`color::;` is the signature of a corrupted stylesheet — a broken `sed` once
shipped 62 black-on-black declarations and made the whole brochure unreadable.
If you see any, restore `tools/brochure/style.css` from the last known-good
commit and rebuild.

**Rule:** if a "fix" makes the brochure worse than the previous version, revert
to the previous version. A readable older brochure beats a broken current one.

---

## 9. SOP — add a screen

1. Add the `<section class="screen" data-screen="name" hidden>` inside
   `.viewport`, and a tab in `.tabbar`.
2. Add the name to `SCREENS` and `SCREEN_TITLES` — the router silently falls
   back to `home` for an unknown name.
3. Give it a `.screen-title` as its `h1` and a `screen-lede` under it.
4. Add the tab; **`.tabbar` is `grid-template-columns:repeat(5,1fr)` — a sixth
   tab needs that changed**, and the raised centre knob must stay centred (it
   relies on being the 3rd of 5).
5. Run the current browser suite and manually verify the supported widths,
   back/Escape behavior, deep links, and tab dismissal.
6. Check the 44px tap-target floor and the AA contrast in §5.

---

## 10. SOP — secure intake and deployment

### Local

```bash
cp .env.example .env      # disabled placeholders only
npm run dev               # node server.js → :8000
npm test                  # mock API/signing/integration suite
```

The default form remains disabled. Local integration tests use a localhost mock
webhook and send no live email or Sheet writes.

### Environment

| Var | Meaning |
|---|---|
| `ALLOWED_ORIGIN` | exact HTTPS browser origin (localhost HTTP only for local work) |
| `CDA_APPS_SCRIPT_URL` | new isolated Apps Script `/exec` URL |
| `CDA_WEBHOOK_SECRET` | dedicated matching HMAC secret, 32+ characters |
| `CDA_PUBLIC_CONTACT_EMAIL` | approved public CSDA contact exposed by `/api/config` |
| `CDA_PRIVACY_POLICY_URL` | approved public HTTPS notice |
| `CDA_PRIVACY_NOTICE_VERSION` | immutable approved notice version |
| `CDA_DATA_RETENTION_DAYS` | approved positive whole number |
| `CDA_PRIVACY_APPROVED` | explicit privacy gate |
| `CDA_SUBMISSIONS_ENABLED` | explicit collection gate |

Apps Script has separate private properties for the Sheet ID, approved CSDA staff
inbox, matching secret, privacy values, and matching gates.

### Deploy (Vercel + isolated Apps Script)

`vercel.json` sets `cleanUrls`, a 30-second function timeout, `nosniff`,
`Referrer-Policy`, and `no-store` on `/api/*`. Follow `PRIVATE-SETUP.md`: create a
new Apps Script project and separate Sheet, configure Preview first, verify
confirmed storage and email outcomes, then enable Production only after privacy
approval.

> **Never** commit `.env`, deployment URLs, webhook secrets, Google credentials,
> or tokens. This integration does not use a Gmail app password.

---

## 11. SOP — QA before shipping

Run `npm test` for the dependency-free API, signing, validation, configuration,
and mock-webhook suite. `npm run test:browser` exercises the truthful UI states
with local mock services. Historical UX harnesses may still be useful, but they
are not a substitute for the current security and storage contract.

### Current release gates

```bash
npm test
npm run test:browser
```

The Node suite covers configuration, validation, Origin handling, signing,
confirmed storage, Apps Script schema/locking/idempotency, delivery outcomes,
and retention with local mocks. The browser suite starts local services only
and covers enrollment-window boundaries, truthful storage/error states,
guardian-only program updates, production gating, no browser PII persistence,
and measured button contrast. Neither command contacts a live Sheet or Gmail.

Historical `/tmp` Puppeteer scripts and assertion counts from earlier design
rounds are not a current release gate and are not included in this repository.
Do not copy old run commands into setup instructions. For manual layout review,
load with `?splash=0`, check the supported phone widths, and wait for entrance
animations before measuring.

### Environment note

The browser harness discovers Chromium and supports `CHROME=/path/to/chrome`.
In the prepared development environment it also supplies the bundled shared
library path automatically. A missing browser dependency is an environment
setup failure, not a reason to weaken or skip the storage/privacy assertions.

---

## 12. Definition of done

A change is done when **all** applicable checks are true.

- [ ] The fact exists in exactly one maintained source and every active surface agrees
- [ ] `npm test` passes
- [ ] `npm run test:browser` passes using local mocks only
- [ ] Storage, schema, timeout, idempotency-conflict, and disabled states never become UI success
- [ ] Guardian attestation/current privacy consent remain server enforced
- [ ] No submitted PII is cached in browser storage or written to operational logs
- [ ] Zero horizontal overflow at the supported phone and desktop widths
- [ ] The primary CTA is above the fold at 844 and 740px
- [ ] Every new control is at least 44×44px and its text contrast is at least 4.5:1
- [ ] Every new overlay has a visible exit; the tab bar is never covered
- [ ] Deep links (`#fees`, `#enroll`) still land correctly
- [ ] The brochure is rebuilt if any published price/date/wording changed
- [ ] `MARKUP.md`, `README.md`, and owner setup guidance reflect any changed contract
- [ ] No page errors appear in the console
- [ ] Any live Preview verification is owner-approved and uses designated test identities

---

## 13. Traps that cost real time

Each of these produced a shipped bug. Read before editing blind.

### CSS

**Deleting CSS by grepping for a class is unsafe — it failed three times.**
`.pill` is written by `showTerm()` at runtime; `.aligned`, `.quick-facts`,
`.shine-sweep` and `.btn-journey` were deleted as innocent neighbours of a dead
block. The suite stayed green because the *class names* still appeared in the
HTML — the markup was fine, the styling was gone.

**Symptom of a deleted base rule is not a spacing bug.** `.quick-facts`
collapsed into a run-on stack; `.btn-journey` degraded to a grey `.btn` pill.

**Grep for a class's *bare* rule, not just its media rules.** `.btn-journey`
survived only as `.page-actions .btn-journey`, so a media-only orphan audit
missed it entirely.

**`min-height:0` is load-bearing** on `.viewport`. Removing it breaks scrolling.

**`[hidden]{display:none!important}`** is a deliberate global guard. Do not
"fix" a `[hidden]` element with `display:flex`.

**`align-self:center` in a flex column shrinks a box to min-content.** This
wrapped "Open the brochure" onto two lines and stranded "10 pages · print to PDF"
mid-row. Use `align-self:stretch` + `justify-content:center`.

### Static markup is not a template

`${...}` inside plain HTML does not interpolate — it prints. Two Fees lines were
written that way and shipped the literal text `${earlyBirdShort()}` to visitors;
every harness passed because nothing looked at those two strings. If a line
needs a value from the script, give it an `id`, type a sensible fallback into the
markup, and paint it. The current browser integration suite asserts that no
`${` survives into `document.body` outside the script.

### Navigation

**`show()` returned early when the screen had not changed**, so a modal opened
from Home left the Home tab looking broken. Same-screen taps must still dismiss.

**The journey escaped the phone column.** `position:absolute;inset:0` outside
`.phone` resolves to the ICB — 0–1280 at desktop width. It is moved into
`.phone` at runtime; do not give it its own fixed positioning.

**The real occluder was `.stack`, not the tab bar.** `.stack` is `inset:0`
inside `.phone` (z 40) under `.tabbar` (z 50): overlay content legitimately
scrolls *under* the frosted bar, so any scroll box inside it must end
`calc(var(--tabs) + 19px)` above the bottom.

### The form

**Field ids are legacy-shaped.** `#f-parent` is the guardian email,
`#f-parent-name` is the guardian name, and `#f-phone` is the guardian contact.
There is no student-email field. Do not add one without a new privacy review.

**The receipt defaults to the regular rate** unless `#disc-earlybird` is checked
in the same session.

**Duplicate ids silently mis-route `getElementById`.** Run the census after any
template reuse.

### Testing

**`jsdom` + `setInterval` never exits.** Every suite ends with `process.exit(0)`.

**Probing during the splash gives nonsense.** Always `?splash=0`.

**Grey screenshots = `rise` animations.** Wait ≥1800ms.

**A coordinate-based tap can hit a stale scroll position.** Scroll the real
container (`#modal`, not `#modal-body`) and re-measure before tapping.

**Regex CSS parsing hangs** on a 600KB `index.html`. Use a brace-depth scanner.

---

## 14. Start a new programme from this

### Copy

- `index.html` — the whole app
- `lib/` + `api/` + `apps-script/` — validation, signing and isolated storage (re-review privacy and configuration for every programme)
- `tools/brochure/` — the generator
- `vercel.json`, `package.json`, `.env.example`

### Replace, in this order

1. **§6 data** — `PRICING`, `CALENDARS`, `TERM_PLAN`, `OUTLINES`.
2. **Identity** — logo, `CONFIG.schoolEmail`, school name, address, phone, the
   two registrar names, the Facebook/Messenger handles.
3. **Audience line** — `.hero-sub` + `.hero-note` must name everyone welcome.
4. **Artwork** — every image is a `data:` URI; swap the strips and re-embed.
5. **Brochure** — `tools/brochure/pages.js` copy, then rebuild.

### Keep, unchanged

The shell, the router, the stack park/close logic, the tokens, the a11y
contract, the refund-statement shape, and the secure-intake invariants: public
readiness must fail closed, `submitForm` must require confirmed durable storage,
retries must keep the same request UUID, and no submitted PII may be cached in
the browser. Re-review consent, retention, staff routing, and the isolated Apps
Script deployment for every new programme.

### Do not copy

- The **ten impostors** — no placeholder price or date may survive into a build.
- The **outdated artwork** (`poster.jpg`, `v1-term1-details.jpg`) — its printed
  prices contradict the data.
- The **Test Drive refund wording** — unresolved; leave it out until confirmed.

### Sanity check before you call it done

Open the new build with `?splash=0`, scroll to the bottom of every screen, and
ask the ten personas' questions. If any answer needs a scroll, the fold budget
is wrong. If any tap does nothing, that is a bug, not a design choice.

---

*Historical layout reference: CSDA Creative Digital Arts 2027. Current release
evidence comes from the test commands in §11, not the earlier scratch-suite
counts.*
