# The Markup Doc

A structural reference for `index.html` — the interactive ad for the Cordillera
School of Digital Arts (CSDA) Creative Digital Arts Program.

Written to be **reused as a template**. The architecture, naming conventions,
component patterns and the traps in the last section are all generic; the CSDA
content is the worked example you swap out. Read
[§1 The shell](#1-the-shell) first, then [§13 Reusing this](#13-reusing-this-as-a-template).

Everything here was read from the current source. Line numbers drift as the file
grows; the **selectors, ids, data attributes and function names are the stable
handles** — search for those, not for lines.

---

## Contents

1. [The shell](#1-the-shell)
2. [Architecture](#2-architecture)
3. [Naming conventions](#3-naming-conventions)
4. [Screen structure](#4-screen-structure)
5. [The four overlay layers](#5-the-four-overlay-layers)
6. [Component catalogue](#6-component-catalogue)
7. [The data model](#7-the-data-model)
8. [The derived-data pipeline](#8-the-derived-data-pipeline)
9. [CSS architecture](#9-css-architecture)
10. [JavaScript architecture](#10-javascript-architecture)
11. [Persistence](#11-persistence)
12. [Accessibility](#12-accessibility)
13. [Reusing this as a template](#13-reusing-this-as-a-template)
14. [Known constraints and traps](#14-known-constraints-and-traps)

---

## 1. The shell

One file. No build step. `index.html` is 496 KB because it carries its images
inline.

```
index.html                        3,293 lines
|-- 1–17      <head>              meta, OG tags, inline SVG favicon, font links
|-- 18–1264   <style>              1,247 lines — the entire stylesheet
|-- 1266–1616 body markup          351 lines — every screen
`-- 1617–3291 <script>             1,675 lines — data, rendering, behaviour
```

The three in-file sections are strictly layered: **markup contains no styles and
almost no logic; the script owns all state; the stylesheet owns all appearance.**

### `index.html` is not the whole app

| File | Role |
|---|---|
| `index.html` | The ad. Ships alone; works with zero JavaScript dependencies. |
| `server.js` | Local dev server (static files + `/api/*`). Port 8000. |
| `api/enroll.js` | Vercel function: receives an enrolment, emails school + parent. |
| `api/notify.js` | Vercel function: waitlist signup for a locked term. |
| `lib/email.js` | Provider abstraction (Resend / SMTP), validation, escaping. |
| `lib/templates.js` | HTML email bodies (school notification, parent receipt). |
| `assets/CSDA-Creative-Digital-Arts-Brochure.html` | 10-page A4 brochure, self-contained. |
| `tools/brochure/` | Generator for the brochure — see [§14](#14-known-constraints-and-traps). |

Deploy target is Vercel; `vercel.json` sets `cleanUrls`, security headers and
`must-revalidate` on `/assets/*`. Nothing in the ad needs a build step.

**The ad degrades correctly without the backend.** If `/api/enroll` is
unreachable the page saves the enrolment to `localStorage`, mints a local
reference and offers a `mailto:` fallback — it never claims an email was sent.

---

## 2. Architecture

Four nested contexts, each a full-screen "layer" of the experience:

```
+-------- body --------------------------------------------+
|  .splash        (once per device, 3 s)          z 900    |
+-------- #app --------------------------------------------+
|  .header   .terms (4 panels)   .tagline                  |  z auto
|  .info-bar (schedule + countdown)                        |
|  .actions  (enroll / brochure)   footer                  |
+-------- #term1-journey ----------------------------------+
|  3 x .journey-page  +  .journey-rail            z 90     |  walkthrough
+-------- #overlay  (.overlay > .modal) -------------------+
|  term popups                                    z 200    |
+-------- #toast ------------------------------------------+
|                                                 z 210    |
+----------------------------------------------------------+
```

Read the z-index column as the rule: every overlay is a **sibling of `body`'s
children**, never nested inside another overlay. See rule 1 below.

Two rules govern the whole thing:

### The visitor's path

```
launch → splash (3 s, once) → the four term cards
        |-- click Term 1 -----> walkthrough page 1  (program + outline)
        |                        page 2  (fees, plans, promos)
        |                        page 3  (payment summary → Enroll)
        |                          `-- Enroll --> #overlay modal (form → receipt)
        `-- click Term 2/3/4 --> #overlay modal (dates + outline + waitlist)
```

---

## 3. Naming conventions

Inconsistent conventions are what make a template hard to reuse. These are the
six rules the file follows; keep them.

### CSS classes

| Shape | Meaning | Example |
|---|---|---|
| `.block` | A component root | `.term-panel`, `.info-bar`, `.modal` |
| `.block-child` | An element inside that component | `.journey-topbar`, `.pay-summary-head` |
| `.is-state` / bare state | Runtime state added by JS | `.on`, `.open`, `.active`, `.locked`, `.gone` |
| `.t1`–`.t4` | Per-instance theme hook (term colour) | `.term-panel.t1` |
| `js-*` | *(not used here — see note)* | — |

**Note for reuse:** this file attaches behaviour to data attributes rather than
`js-` classes, which is why there is no `js-` prefix. That is a defensible
choice: `[data-term]`, `[data-goto]`, `[data-plan]` and `[data-journey]` are the
wiring, and restyling can never break it. If you prefer `js-` prefixes, apply
them consistently; do not mix.

### Ids

Ids are `kebab-case`, and grouped by screen:

```
page 3 (enroll)     pay-summary, pay-title, pay-lines, pay-total-value, pay-note,
                    journey-enroll, enroll-error, enroll-success
receipt             rc-student, rc-grade, rc-mode, rc-plan, rc-discount,
                    rc-sibling, rc-sib-row, rc-total, rc-total-label, rc-extra
form fields         f-name, f-grade, f-mode, f-email, f-parent, f-parent-name,
                    f-phone, f-notes, f-sibling-name, f-sibling-grade, f-website
```

The `rc-` prefix ("receipt") and the `f-` prefix ("field") are load-bearing:
they make a `grep` for a screen's DOM a single command.

### Data attributes — the whole wiring surface

| Attribute | Lives on | Read by | Effect |
|---|---|---|---|
| `data-term="1…4"` | `.term-panel`, `[data-term]` CTAs | click/keydown handler | `showTerm(n)` |
| `data-journey` | enroll CTA in `.actions` | click handler | `openJourney(1)` |
| `data-goto="1…3"` | buttons inside the walkthrough | click handler | `journeyPage(n)` |
| `data-page="1…3"` | `.journey-page` | `journeyPage()` | which page is on |
| `data-step="1…3"` | `.rail-steps li` | `journeyPage()` | progress rail state |
| `data-plan="full\|two\|three"` | `.plan` cards | `renderPlans()` click | sets `activePlan` |

### JS naming

- `const` for values computed once at load (`TERM1`, `CALENDARS`, `PRICING`).
- `function` declarations for anything called more than once or hoisted.
- `render*()` builds DOM from state and writes `innerHTML`/text — never reads it back.
- `show*()` opens a surface (`showTerm`, `showEnroll`); `close*()` / `open*()` pair up.
- `paint*()` updates a widget's visible output (`paintCountdown`).

---

## 4. Screen structure

### 4.1 Splash — `#splash`

Markup: `.splash` → `.splash-logo` (inline `data:` PNG) + `.splash-bar`.

Lifecycle, exactly:

```
?splash=0            → hide immediately
?splash=1            → always show (re-running the timer)
csda.splash.seen set → hide immediately
otherwise            → body.splashing (locks scroll)
                       hold 3,000 ms  (300 ms under prefers-reduced-motion)
                       → write csda.splash.seen
                       → .splash.gone  (opacity+visibility, .55 s)
                       → display:none at +600 ms so it cannot receive clicks
```

The fade is `transition:opacity .55s, visibility .55s` on `.splash`; `.gone` sets
`opacity:0; visibility:hidden; pointer-events:none`. Note the last step is a hard
`display:none` **after** the transition — without it the invisible layer still
sits at `z-index:900` over the page.

**The splash is JS-gated, not CSS-only.** If the script never runs, the splash
stays up and `body.splashing` keeps the page unscrollable — so a `noscript`
visitor sees the logo and nothing else. That is the accepted trade-off (the whole
ad is script-driven anyway), but it is the one place to change if you ever need a
no-JS fallback: move the initial state into CSS and let JS only add `.gone`.

### 4.2 Header — `.header`

Wordmark + the `#app` wrapper opening. No state.

### 4.3 Term panels — `.terms` > `.term-panel`

The heart of the ad. Four fixed frames; only the artwork inside pans.

```html
<div class="term-panel t1 active reveal"
     style="--d:.35s"
     role="button" tabindex="0"
     data-term="1"
     aria-label="Term 1: Graphic Design, now enrolling. Open details.">
  <div class="tab">Term 1</div>                       <!-- the tab label -->
  <div class="badge live"><span class="dot"></span> Now Enrolling</div>
  <div class="visual" aria-hidden="true">
    <div class="strip"><div class="strip-art"></div></div>   <!-- panning artwork -->
    <div class="shine-sweep"></div>                          <!-- the light sweep -->
  </div>
  <div class="meta">                                   <!-- the fixed caption block -->
    <h3>Graphic Design</h3>
    <p>(Communicate)</p>
    <span class="out">&#9733; Output: Brand Kit</span>
  </div>
</div>
```

| Modifier | Meaning |
|---|---|
| `.t1` … `.t4` | Colour theme + which artwork (`--pan` duration, `background-size`) |
| `.active` | Term 1 only — the one that opens the walkthrough |
| `.locked` | Terms 2–4 — opens the "coming soon" modal instead |
| `.reveal` + `--d` | Staggered entrance; `--d` is the delay |

**Hard constraint:** `.term-panel` must never move, resize or change shape. The
art drifts inside `.strip-art` via `background-position`; the frame is static.
The stagger delay lives on the panel, not the artwork.

### 4.4 Tagline — `.tagline`

Single line, four coloured words. Pure decoration.

### 4.5 Info bar — `.info-bar`

Two halves, both driven by data:

```html
<section class="info-bar reveal" style="--d:1.25s" aria-label="Schedule and countdown">
  <div class="info-facts">                      <!-- two facts, two lines each -->
    <div> 8 Sessions / Term 1 Starts January 8, 2027 </div>
    <div class="info-sched"> Fridays 3:30–5:00pm / Online / Face to Face </div>
  </div>
  <div class="count-wrap">
    <p class="count-label">Term 1 starts in</p>
    <div class="countdown" id="countdown" aria-live="polite">
      <div class="cell"><div class="num" id="cd-d">—</div><div class="lbl">Days</div></div>
      <!-- … .cell × 4: cd-h, cd-m, cd-s -->
    </div>
    <p class="count-sub">then Term 2 …</p>
  </div>
</section>
```

The countdown cells are `.cell` > `.num` + `.lbl`; the values are written into
`#cd-d`, `#cd-h`, `#cd-m`, `#cd-s` by `paintCountdown()`.

The countdown is **predictive**: it points at the next term that has not yet
started and rolls forward on its own. See [§10.6](#106-the-predictive-countdown).

### 4.6 Actions — `.actions`

```html
<button class="btn btn-primary" data-journey>Enroll in Term 1 — Graphic Design</button>
<a class="btn btn-ghost" id="brochure-link"
   href="/assets/CSDA-Creative-Digital-Arts-Brochure.html"
   target="_blank" rel="noopener">Open the brochure <span class="btn-sub">10 pages · print to PDF</span></a>
```

The primary CTA opens the **walkthrough**, not the raw form — visitors must see
fees and offers before committing. The brochure is a plain link; no JavaScript.

### 4.7 Footer

Address + a keyboard hint (`<kbd>Esc</kbd> closes popups`).

---

## 5. The four overlay layers

### 5.1 The walkthrough — `#term1-journey`

Three pages inside one shell, with a progress rail:

```
.journey-view#term1-journey[aria-hidden]
|-- .journey-topbar        ← back / brand / close
`-- .journey-scroll#journey-scroll
    `-- .journey-shell
        |-- .journey-rail               ← #rail-fill + .rail-steps li[data-step]
        |-- .journey-page.on[data-page=1]   program + #term1-outline + quick facts
        |-- .journey-page[data-page=2]      fees, plans #plan-row, promos
        `-- .journey-page[data-page=3]      #pay-summary, .enroll-slot, .statement
```

`journeyPage(n)` is the only thing that changes the page: it toggles `.on`, sets
`aria-hidden`, updates the rail's `#rail-fill` width and moves focus to the new
page's primary control.

**Page 1/2 layout is `.page-grid`** — two panels that must end level:

```
.page-grid { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);
             align-items:stretch }
.page-art  { display:flex; flex-direction:column }   /* fills the row */
.page-art .art-loop { flex:1 1 auto }                /* artwork takes the rest */
```

The row stretches, so the text column sets the height and the picture panel
fills it. No per-page numbers. See [§14.4](#144-the-artwork-strip-does-not-fit-a-tall-panel).

### 5.2 The modal — `#overlay` > `.modal`

One modal element, content written by `openModal(headHTML, bodyHTML)`.
`aria-modal="true"`, `aria-labelledby="modal-title"`, focus moved in on open and
restored to `lastFocus` on close.

Closes on: `#modal-close`, `Escape`, or a *deliberate* click on the backdrop.
Not on: mousedown-inside-then-mouseup-outside (that is a text selection), or a
drag that ends on the backdrop. The `pressOnBackdrop` / `pressX` /
`DRAG_TOLERANCE` trio exists purely to make that distinction.

### 5.3 Toast — `#toast`

`toast(html)` shows a status message for ~3 s. `role="status"` so it is announced.

### 5.4 Splash — see [§4.1](#41-splash--splash).

---

## 6. Component catalogue

Everything below is reusable as-is; only the content changes.

| Component | Selector | State | Notes |
|---|---|---|---|
| Button | `.btn` + `.btn-primary` / `.btn-ghost` | `a.btn` needs `text-decoration:none` | Base is `inline-flex` |
| Small ghost button | `.btn-ghost-sm` | — | Back links, secondary actions |
| Big enrol button | `.btn-enroll-big` | — | Full width under 620 px |
| Term panel | `.term-panel.t1…t4` | `.active` `.locked` | Fixed frame; see §4.3 |
| Outline list | `.outline` → `.outline-list` → `li` | — | 8 sessions; see §14.2 |
| Quick facts | `.quick-facts` | — | 2 × 2 grid, not 4 across |
| Facts list | `dl.facts` | — | Label/value rows |
| Fee cards | `.fee-grid` > `.fee-card` | — | Two-up (online / onsite) |
| Plan cards | `.plan[data-plan]` | `aria-pressed` | 3 plans; drives `activePlan` |
| Promo chips | `.perk-row` > `.perk` | `.perk-tag` | Trial / sibling / friend / bonus |
| Payment summary | `.pay-summary` | filled by `renderPaySummary()` | Page 3 |
| Enrol stack | `.enroll-slot` | — | flex column, 36/16/30 px rhythm |
| Statement card | `.statement` | — | The legal-ish "before you enrol" copy |
| Countdown | `.countdown` > `.cell` > `.num` + `.lbl` | `#cd-d` `#cd-h` `#cd-m` `#cd-s` | Predictive; `aria-live="polite"` |
| Info bar | `.info-bar` | `.info-facts` + `.count-wrap` | Two facts, two lines each |
| Receipt | `.receipt` → `dl.receipt` | filled by `renderPaySummary`/form | See §7.4 |
| Progress rail | `.journey-rail` → `#rail-fill` | `li.on`, `li.done` | Walkthrough only |
| Toast | `#toast` | `.show` | — |

### The two-column form pattern (modal)

`openModal()` writes a `head` (kicker + title) and a `body`. Forms inside a modal
use `.form` → `<label for>` + `<input id="f-*">` + `.form-error[role=alert]`.

**Rule:** every input inside a modal needs an `id` and a matching `label for`.
The modal body is rebuilt on each open, so nothing may rely on persistent
listeners — attach handlers after writing `innerHTML`.

---

## 7. The data model

All of it lives in the single `<script>`. This is the part you edit to reuse the
template. Order matters: later constants consume earlier ones.

### 7.1 Configuration

```js
const CONFIG = {
  schoolEmail: 'courseregistration.csda@gmail.com',
  endpoints: { enroll: '/api/enroll', notify: '/api/notify' }
};
```

### 7.2 The term calendar

```js
const TERM_PLAN = [
  { n:1, title:'Graphic Design',       first:'2027-01-08', open:true  },
  { n:2, title:'Digital Illustration',                    open:false },
  { n:3, title:'Motion Graphics',                         open:false },
  { n:4, title:'Video Editing',                           open:false }
];
const SESSIONS_PER_TERM = 8;
const BREAK_WEEKS       = 1;
const HOLIDAYS = { '2027-01-01':"New Year's Day", '2027-04-02':'Good Friday', … };
```

Only Term 1 needs a `first` date: every later term is derived from the previous
term's end plus the break. That is deliberate — see §7.3.

### 7.3 Pricing

```js
const PRICING = {
  base: { Online: 4000, 'Face to Face': 5200 },       // per term, 8 sessions
  earlyBird: { label:'Early Bird', pct:10,
               deadline:'2026-12-28T23:59:59+08:00',
               note:'10% off the regular rate' },
  trial:  { label:'Trial Day', price:{ Online:400, 'Face to Face':500 } },
  sibling:{ label:'Sibling Bundle', pct:10 },
  friend: { label:'Bring-a-Friend', price:{ homeschooler:500, friend:650 } }
};

const PLAN_SCHEDULE = [
  { id:'full',  name:'Full payment', meta:'One payment',     pct:[100]      },
  { id:'two',   name:'Option 2',     meta:'Two installments',pct:[50,50]    },
  { id:'three', name:'Option 3',     meta:'Three stages',    pct:[50,30,20] }
];
```

**Never hardcode a date that can be derived.** The early-bird deadline is the one
real exception (it is a business decision, not a calendar fact), and even it is
evaluated against the clock at runtime by `earlyBirdState()`.

### 7.4 Course content

```js
const TERMS = { 1:{ kicker, title, color, tag, desc, points, output, active }, … };
const OUTLINES = { 1:{ title, tag, output, sessions:[[topic, work] × 8] }, 2:…, 3:…, 4:… };
```

`OUTLINES` is the single source for the syllabus: `outlineBlock(n)` renders it
into both the page-1 view and the locked-term modal, so the two can never
disagree.

### 7.5 The enrolment payload

Posted to `/api/enroll`:

| Field | Required | Notes |
|---|---|---|
| `studentName` | yes | ≥ 2 chars |
| `grade` | yes | `Grade 4` … `Grade 10` |
| `mode` | yes | `Online` \| `Face to Face` |
| `parentEmail` | yes | validated server-side |
| `parentName`, `phone` | yes | phone is required; a registrar calls it |
| `studentEmail` | no | validated when supplied |
| `notes` | no | ≤ 300 chars |
| `siblingName`, `siblingGrade` | if sibling discount | server ignores them otherwise |
| `plan`, `planInstalments`, `total` | yes | `total` is the quoted figure |
| `discounts` | yes | object of active discount flags |
| `website` | — | honeypot; must be empty |

Response: `{ ok, reference, emailSent, fields? }`. `reference` is
`CSDA-XXXXX-XXXX`. `fields` carries per-field errors on a 400.

---

## 8. The derived-data pipeline

Nothing downstream of `TERM_PLAN` and `PRICING` is typed in. The chain:

```
TERM_PLAN[0].first --+
SESSIONS_PER_TERM ---+
BREAK_WEEKS ---------+--> termCalendar() --> CALENDARS[0..3]
HOLIDAYS ------------+                        { dates[8], shifted[], start, end }
                                              |
                                              +--> TERM1 = CALENDARS[0]
                                              |      |
                                              |      +--> SESSIONS  (pretty strings)
                                              |      +--> TERM_START / TERM_END
                                              |      +--> planDates() --> PLAN_SCHEDULE due dates
                                              |
PRICING --> earlyBirdState() --> computeTotal() --> renderPlans / renderDiscounts / renderPaySummary
```

`termCalendar(term)` takes one `TERM_PLAN` entry and walks eight Fridays from
`term.first` (with a `guard < 40` loop limit so a bad holiday table cannot hang
the page), skipping any
date in `HOLIDAYS` and recording the skip in `shifted[]` so the UI can explain
itself. This is why Term 2 starts 2027-03-12 rather than 03-05: two Good Friday
week holidays push it. **Do not "fix" a derived date by typing it in** — fix the
holiday table.

---

## 9. CSS architecture

One `<style>` block, 1,247 lines, organised in this order. Preserve it; the file
relies on source order in several places.

| Lines | Section | Opens with |
|---|---|---|
| 19–48 | Tokens + reset | `:root` custom properties, `*{margin:0;padding:0}`, `body` font stack |
| 64–80 | Launch animation | `.reveal`, `@keyframes rise`, `@media (prefers-reduced-motion)` |
| **49–63** | Background ambience | `.bg` blobs, fixed, behind everything |
| **81–112** | Splash | `.splash`, `.splash-bar`, `body.splashing` |
| **113–137** | Header | `.header`, wordmark |
| **138–250** | Term panels + card artwork | `.term-panel`, `.tab`, `.badge`, `.meta`, `.strip`, `.strip-art`, `@keyframes cardPan` |
| **251–297** | Tagline | four coloured words |
| **298–378** | Info bar + countdown | `.info-bar`, `.count-wrap`, `.countdown`, `.cell` |
| **379–420** | Modal | `.overlay`, `.modal`, `.modal-body` |
| **421–589** | Course outline | `.outline*`, `.outline-list` |
| **590–1080** | *No banner* — one 490-line run | `.pay-summary`, `.receipt`, `dl.receipt`, `.journey-*`, `.page-grid`, `.art-loop`, `.fee-grid` |
| **1081–1156** | Payment plans | `.plan`, `.plan-row` |
| **1157–1227** | Enrol page | `.enroll-wrap`, `.enroll-slot`, `.statement` |
| 1228–1263 | Responsive | six media blocks — see below |

The **bold** rows are `/* ---------- name ---------- */` banner comments, so
`grep -n '^\s*/\* ----' index.html` regenerates the list in one command.

Two honest caveats, because they will bite whoever edits this next:

- **The banner list is incomplete.** Between line 590 and 1081 there is no banner
  at all, yet that single run holds the payment summary, the receipt, the entire
  three-page walkthrough and the fees block. It grew by accretion. If you are
  looking for something between the outline and the plans, it is in there.
- **Lines 19–48 (tokens) and 64–80 (launch animation) have no banner.** They are
  identified by content only.

### Tokens

Colour, text hierarchy and type scale all live in one `:root` block.

```css
:root{
  /* surfaces */
  --ink:#221a3a; --ink-soft:#3a3358; --line:#e8e6df;
  --cream:#fdfcf8; --paper:#fff;
  --slate:#2f3e4d; --red:#c1272d; --orange:#e67e22; --teal:#38a8c2;
  --emerald:#0a6b4f; --green:#2f7d3a; --green-dark:#1f6b2e;
  --radius:18px; --shadow:0 20px 50px rgba(34,26,58,.12);

  /* text hierarchy — every `color:` in the file resolves to one of these */
  --t-strong:#221a3a;   /* 13.9:1 */
  --t-body:#3a3358;     /*  9.4:1 */
  --t-muted:#5f6672;    /*  5.6:1 */
  --t-faint:#6b7280;    /*  4.7:1  floor — never below 11px */
  --t-green:#2f7d3a;    /*  5.0:1 */
  --t-money:#14742f;    /*  5.7:1 */

  /* type scale — seven steps, 1.2 apart */
  --fs-xs:11px; --fs-sm:12px; --fs-base:13.5px; --fs-md:15px;
  --fs-lg:18px; --fs-xl:22px; --fs-2xl:30px;

  /* leading — four values for the whole file */
  --lh-tight:1.1;  --lh-snug:1.3;  --lh-body:1.55;
}
```

Term colours are applied per panel via `.t1`–`.t4`; everything else is neutral
ink on paper.

**Why the tokens exist.** Before them the file had 30 font sizes (including
9.5 / 10.5 / 11.5 / 12.5 / 13.5 / 14.5, half-pixel steps nobody can see), 14
line-heights, five near-identical muted greys and four greens. That produced
**40 text elements below WCAG AA** without anybody noticing, because there was
no single place to check them. After the consolidation: 0 failures across 298
text nodes on all six surfaces, lowest 4.57:1.

Rules for keeping it that way:

1. A new text colour goes in `:root` as a `--t-*` token, not inline.
2. A new size picks the nearest existing step. If none fits, the scale is wrong —
   say so rather than adding `--fs-sm-plus`.
3. `--t-faint` is the floor. Do not use it for anything a visitor must read.

### The media queries

Eleven blocks in total. They are **scattered through the stylesheet** rather than
gathered at the bottom: each one sits immediately after the component it fixes,
which is why there is no single responsive section to read. Four widths, one
device query, plus print.

| Width | Blocks | What changes |
|---|---|---|
| **900 px** | 2 | `.page-grid` → one column with `.page-art` on its own `aspect-ratio`; `.journey-shell` padding; then `.terms`, `.term-panel`, `.details`, `.info-bar`, `.divider` |
| **700 px** | 1 | `.plan-row` → one column |
| **620 px** | 2 | `.actions` stack; then the journey top bar, `.art-loop` 3 rows → 2, `.learn-cols`, `.fee-grid`, `.perk-row`, `.quick-facts`, `.rail-steps`, `.facts` |
| **560 px** | 3 | `.outline-head`; `.session-list`; then `.wrap`, `.terms`, `.term-panel` (tab, meta, badge, lock), `.details`, `.form .row` |
| **640 px + portrait + `hover:none`** | 1 | `.term-panel` only — the one query keyed to the *device*, not the viewport |

Plus `@media print` (hides `.bg`, `.actions`, `.toast`) and
`@media (prefers-reduced-motion: reduce)` at the very top of the file, before any
component rule, so it can override everything by source order.

Two details worth knowing before you add a query:

- **The same width is spelled two ways.** `@media (max-width: 560px)` (with a
  space) and `@media (max-width:560px)` both exist, in different blocks. They are
  equivalent, so the later block wins on source order, not specificity. Match the
  no-space spelling when adding new rules.
- **A query can be about layout only.** The 620 px `.actions` block is 59
  characters — one property change. Do not assume every breakpoint is a full
  mobile pass; check what is actually inside before restructuring.

### Cascade rules learned the hard way

1. **Do not use `!important` to beat specificity here.** Scope the selector one
   level deeper instead (`.outline .outline-list li::before`, not
   `li::before{...!important}`). The `!important`s in the file are confined to the
   reduced-motion block and one receipt footnote — see §14.1.
2. **Generic element selectors inside a modal are dangerous.** `.modal-body li`
   and `.modal-body li::before` exist for the bullet lists, and they reach
   *every* list inside a popup. Any new list in a modal needs its own reset. See
   §14.2.
3. **`display:none` on a `::before` is not enough** when the pseudo-element's
   parent is a grid — the pseudo can still occupy a grid cell. Reset with
   `content:none` as well.

---

## 10. JavaScript architecture

1,675 lines in one `<script>` at the end of `<body>`. No modules, no bundler — it
executes after the DOM exists, which is why there is no `DOMContentLoaded`
wrapper for the bulk of it.

### 10.1 Load order

```
CONFIG → calendar (TERM_PLAN…CALENDARS) → TERM1/SESSIONS → plans → PRICING
      → MANILA/earlyBirdState/computeTotal → TERMS → modal plumbing
      → OUTLINES/outlineBlock/termDatesBlock → showTerm
      → journey plumbing → discounts → showEnroll → storage → toast
      → countdown → boot (render, wire, requestAnimationFrame → body.loaded)
```

### 10.2 Rendering

`innerHTML` templating with template literals. Every renderer is idempotent:
call it twice, get the same DOM. Renderers read state, never DOM values.

### 10.3 The discount engine

```js
function earlyBirdState()   // { active, deadline } — computed from the clock
function computeTotal()     // { total, lines[], discounts } — the one place money is added up
function renderDiscounts()  // writes the checkboxes, hiding expired offers
function updateTotal()      // paints #total-value, #total-note
```

Expired offers are **removed from the DOM**, not merely disabled — a disabled
checkbox still reads as an offer. `earlyBirdState()` is the gate.

### 10.4 The enrollment form

`showEnroll()` renders the form into the modal. Submit flow:

```
validate → POST CONFIG.endpoints.enroll
        |-- ok      → render receipt + reference, reset button
        |-- 400     → paint per-field errors from body.fields
        `-- network → saveLocally(), mint local reference, offer mailto:
```

The receipt is built from the *response*, not from the form, so what the visitor
reads back is what the server actually received.

### 10.5 Modal plumbing

`openModal(head, body)` / `closeModal()`. `lastFocus` is captured on open and
restored on close. Backdrop clicks are filtered through
`pressOnBackdrop`/`pressX`/`DRAG_TOLERANCE` so a text selection cannot dismiss
the form. `Escape` is handled once, globally, and closes the topmost layer only.

### 10.6 The predictive countdown

```js
COUNT_KEY = 'csda.countdown.term'
classStart(n)      // Term n's first session, 15:30 Asia/Manila
nextCountdown()    // the next term that has not started; wraps to next year's Term 1
paintCountdown()   // days / hrs / min / sec
tick()             // every 1 s
```

All arithmetic is done in `Asia/Manila` via the `MANILA` formatter and
`+08:00` offsets — never on the visitor's local clock, or the countdown rolls at
the wrong moment for overseas families.

### 10.7 The toast

`toast(html)` + `toastTimer`. One at a time; a second call replaces the first.

---

## 11. Persistence

Three keys. Two use the `csda.` namespace; the third is a legacy name kept for
data continuity:

| Key | Value | Purpose |
|---|---|---|
| `csda.splash.seen` | timestamp | Show the splash once per device |
| `csda.countdown.term` | term number | Announce a term roll with a toast, once |
| `csda_registrations` | array of objects (last 50) | Offline fallback when the API is unreachable. **Note the underscore** — this key predates the `csda.` namespace and was deliberately left alone so no visitor's saved enrolment was orphaned |

**Every `localStorage` access is wrapped in `try/catch`.** In private mode and
with cookies blocked, `localStorage` throws on *read*, not just write — an
unguarded `getItem` is a blank page. See §14.6.

---

## 12. Accessibility

What the file actually does:

- **Landmarks:** `header`, `section[aria-label]`, `footer`; the walkthrough is a
  labelled `section`; the modal is `role="dialog" aria-modal="true"`.
- **Focus:** moved into the modal on open, restored to `lastFocus` on close;
  `journeyPage()` focuses the new page's primary control.
- **Keyboard:** term panels are `role="button" tabindex="0"` with Enter/Space
  handlers; `Escape` closes the topmost layer.
- **Live regions:** `#toast` is `role="status"`, form errors are `role="alert"`.
- **Images:** every decorative layer is `aria-hidden="true"`; artwork that
  carries meaning uses `role="img"` + `aria-label`.
- **Reduced motion:** a full `prefers-reduced-motion` block parks all animation
  and pins the artwork to a deliberate still frame rather than frame one.

What it does **not** do (worth knowing before you copy it):

- The modal has no focus **trap** — Tab can leave it. Add one if you need strict
  conformance.
- `.term-panel` uses `role="button"` on a `div` rather than a `<button>`; the
  keyboard handlers make it workable, but a real `<button>` would be better.
- Colour contrast was chosen to look right (green on cream); it has not been
  audited against WCAG AA.

---

## 13. Reusing this as a template

### Step 1 — replace the content layer

Everything you need to change is in the `<script>`, in this order:

| Order | Edit | Notes |
|---|---|---|
| 1 | `CONFIG` | School email + endpoint paths |
| 2 | `TERM_PLAN`, `CALENDARS`, `SESSIONS_PER_TERM`, `BREAK_WEEKS`, `HOLIDAYS` | Your dates and calendar rules |
| 3 | `PRICING` | Base rates, offers, the one deadline |
| 4 | `PLAN_SCHEDULE` | Only if the percentages change |
| 5 | `TERMS` | Titles, tags, colours, one-line descriptions |
| 6 | `OUTLINES` | 8 sessions × 4 terms; `[topic, one sentence]` |
| 7 | Header/footer markup | School name, address, email |

Then rebuild anything derived:

```bash
node tools/brochure/dump.js      # requires the dev server on :8000
node tools/brochure/build.js
```

### Step 2 — swap the brand

| What | Where |
|---|---|
| Colours | `:root` in the `<style>` block, plus `.t1`–`.t4` |
| Fonts | The `<link>` in `<head>`, then `body{font-family:…}` and the per-block stacks. There is **no** `--display` token — the CSS sets font families literally, so grep for `font-family` |
| Logo | `.splash-logo` `src` (inline `data:`), the favicon, and `tools/brochure/build.js`'s `K.logo` |
| Artwork | `.t1`–`.t4` `background-image`, and `.art-poster` / `.art-details` |

### Step 3 — decide what to keep

| Keep it | Drop it if |
|---|---|
| The four-layer z-index model | You only need one screen |
| The derived-calendar pipeline | Your schedule is not "N sessions on a fixed weekday" |
| `computeTotal()` as the only money code | — always keep this |
| The guarded `localStorage` helpers | — always keep these |
| The receipt-from-response pattern | — always keep this |
| The predictive countdown | You have one start date and no rolling terms |
| The walkthrough (`.journey-*`) | You do not need a staged pitch |
| The brochure generator | You do not want a print artefact |

### Step 4 — points of genuine coupling

Things that are *not* cleanly separable, so plan for them:

1. **`index.html` must stay one file.** That is the deployment strategy (Vercel,
   no build). Splitting it into CSS/JS files is easy but then you lose the
   "open it from a USB stick" property — and the brochure already shows how far
   the single-file approach stretches.
2. **The `<script>` is one 1,675-line scope.** All state is module-level. Adding
   an IIFE is fine; converting to ES modules is not, without a build step.
3. **The modal writes HTML strings.** If you move to a framework, this is the
   part to rewrite first — everything else is portable.
4. **`tools/brochure` reads the page's global consts** through a headless browser
   dump — `PRICING`, `CALENDARS`, `TERMS`, `OUTLINES`, `PLAN_SCHEDULE`. Rename any
   of those and you must update `tools/brochure/dump.js` too.

---

## 14. Known constraints and traps

Each of these cost real debugging time. The fix is recorded, not just the bug.
Fifteen of them, as of this revision.

### 14.1 `!important` is not the fix for a cascade problem

Every time it was tried for layout or cascade reasons it was backed out. Scope the
selector instead — see the note at `index.html:442`, where a rule that would have
reached for `!important` is instead undone at higher specificity.

There are six live `!important`s in the file and every one is defensible:

| Where | Why it is legitimate |
|---|---|
| `@media (prefers-reduced-motion)` × 5 | A user preference must beat any animation or background rule. |
| `.statement-foot` × 3 (`margin`, `font-size`, `color`) | The small legal print at the foot of the receipt, overriding the `p` rules it inherits. This is the one *content* use, and it is isolated to a footnote — do not copy the pattern. |

So the rule is: `!important` for **user preferences** and nothing else.

### 14.2 The `.modal-body li` trap

`.modal-body li{display:flex}` and `.modal-body li::before{content:"★"}` exist for
the bullet lists, and they reach **every** list inside a popup. Under
`display:grid` the inherited ★ becomes a real grid item: the star takes column 1,
the number badge column 2, and the text body is pushed into row 2 of a 22 px
column — **one word per line**.

```css
/* the fix — scoped, and content:none (display:none alone is not enough) */
.outline .outline-list li::before{content:none;display:none}
.outline-list li{display:grid;grid-template-columns:22px minmax(0,1fr)}
```

Any new list inside a modal needs its own `::before` reset.

### 14.3 `data-*` is always a string

`el.dataset.term` is `"1"`, not `1`. Compare with `String(...)` or coerce
deliberately; `SESSIONS[n]` with a string index silently returns `undefined`.

### 14.4 The artwork strip does not fit a tall panel

The walkthrough panel is ~2.2:1 tall; the student-work strips are 4.2:1. One
conveyor at panel height means a ~3× blow-up. The solution is **three stacked
conveyors at the artwork's own scale**, each starting a third of the cycle later:

```css
.art-loop{display:grid;grid-template-rows:repeat(3,minmax(0,1fr))}
.art-poster .track:nth-child(2){animation-delay:-21s}
.art-poster .track:nth-child(3){animation-delay:-42s}
```

The animation itself must use `translateX(0) → translateX(-50%)` over **two
copies** of a pre-stitched image, or the loop visibly jumps.

### 14.5 Inline images: quotas and quoting

- Egress to `vercel.app` is blocked in some environments, so every picture is a
  `data:` URI. Nothing may be fetched at runtime.
- Always quote: `url("data:…")`, never `url(data:…)`.
- Set `<img>` dimensions or `aspect-ratio` or the layout shifts on decode.
- Re-adding `immutable` to `/assets/*` caching caused day-long stale 404s; the
  header is `max-age=0, must-revalidate` for a reason.

### 14.6 `localStorage` throws on read in private mode

Guard **every** access, not just writes. A browser that cannot store should see
the splash every time, not a broken page.

### 14.7 Frozen-clock testing

Any test that fakes `Date` must carry a `RealDate.now() - bootReal` offset, or
`requestAnimationFrame` timers and the countdown drift apart and the test lies.

### 14.8 Date pickers must respect the chained calendar

Term 2 starts 2027-03-12, not 2027-03-05, because of two holiday skips. A fixture
that hardcodes the earlier date will fail — and it should.

### 14.9 Test-literal drift

Changing copy routinely breaks fixtures whose assertions quote the old string.
**Patch the fixture to the new truth; never weaken the assertion.** This happened
for sibling totals, required fields, receipt layout and popup headings.

### 14.10 Class-name collisions are live hazards

`.plan-name` was once reused by two unrelated components. `grep` the class before
adding it; scope variants under a parent.

### 14.11 Multi-line string replacement

Replacing JavaScript template literals with a text tool can swallow an adjacent
backtick and produce `SyntaxError: missing ) after argument list` *far* from the
edit. After editing any template literal, parse the file:

```bash
node --check <(sed -n '/<script>/,/<\/script>/p' index.html | sed '1d;$d')
```

Also `grep -n` the marker after a block replacement — a Python
`s.index()` on a missing marker throws, and a partial replace has silently
deleted a function here before.

### 14.12 All-caps lockups need a line-height above 1

`h1` is a two-line uppercase wordmark and carried `line-height:.95`, which looks
reasonable for display type and is wrong for caps. Measure it: lines set at
`.95` had an ink gap of **0.30x the cap height** — the two lines read as one
crowded block. At `1.06` the gap is **0.45x**, which is normal.

The brochure cover was worse: `line-height:.86` gave a gap of **0.18x**, so the
lines were nearly touching. It is now `1.04` on `.cover-title`.

Three things to know:

1. **Measure the ink, not the line box.** `getBoundingClientRect()` on the
   element gives the line box, which is not what the eye reads. Rasterise the
   element and row-profile the dark pixels to find cap height and the gap
   between lines.
2. **Letter-spacing and line-height are separate problems.** `-.02em` was also
   swallowing the word space between `CREATIVE` and `DIGITAL`. Loosening it
   alone is not a fix for the vertical crowding, and fixing the vertical does not
   fix the word space.
3. **Loosening letter-spacing can change the wrap.** At 320 px the h1 is set at
   the `clamp()` floor of 38 px, where `CREATIVE DIGITAL` barely fits. `-.015em`
   holds the wrap; `-.012em` pushes a word to a fourth line. Check the narrowest
   breakpoint before you touch tracking on a lockup.

### 14.13 Never tune type against the fallback font

The webfont is loaded from `fonts.googleapis.com`. In a sandbox without egress
that request fails, and the page silently falls back to `system-ui` — which is
*narrower* than Archivo at the same size. Every measurement taken there is a
measurement of the wrong typeface.

This actually happened. The wordmark was tuned in a font-less environment and
looked correct; with real Archivo loaded, `CREATIVE DIGITAL` collapsed into
`CREATIVEDIGITAL` and the phone layout wrapped to four lines.

Two rules:

1. **Assert the font loaded before measuring.** `document.fonts.size > 0` and
   `document.fonts.check('900 16px Archivo')` must both be true, or the
   numbers are meaningless. `fonts.check` alone is not enough — it can return
   true while `document.fonts.size` is 0.
2. **Check the wrap at the clamp floor.** A `clamp(38px, …)` floor that fits
   the fallback can overflow by 25% in the real face. Measure the narrowest
   breakpoint, not the desktop one.

### 14.14 The webfonts have no peso sign and no icons

Archivo and Inter are shipped as **latin subsets**. Inter latin carries 230
glyphs and stops at `U+20AC` (€). It has no `U+20B1` (₱), no `U+2605` (★), no
`U+2192` (→), no `U+2715` (✕), no `U+1F514` (🔔) and no `U+2726` (✦).

So every one of those rendered as a **tofu box** — an empty rectangle — on any
system without a fallback that had them. On a bare Chromium every price in the
app was unreadable.

The fixes, in order of preference:

| Situation | Fix |
|---|---|
| A currency or other symbol the font lacks | Spell it out (`PHP 3,600`). Cannot fail. |
| An icon (bell, sparkle, star, arrow, close) | Inline `<svg>` path. Cannot fail. |
| Purely decorative | A CSS shape — `border-radius:50%` makes a dot with no font at all. |
| Unavoidable | Put `'Noto Sans','DejaVu Sans'` in the stack *before* `sans-serif`. |

The general lesson: **a glyph is a dependency.** If the typeface does not carry
it, the browser has to guess, and the guess is platform-dependent. Reach for SVG
or plain words, not for a character.

Verify with:

```js
// measureText of a missing char equals the font's .notdef advance
const c = document.createElement('canvas').getContext('2d');
c.font = '20px Archivo'; c.measureText('\u20B1').width;  // == a known-missing char
```

or with `fontTools` on the `.woff2` itself (`0x20B1 in font.getBestCmap()`).

### 14.15 Two probes that lied during development

Worth knowing because the numbers they produce look authoritative:

- **jsdom cannot measure layout.** It has no layout engine — every `getBoundingClientRect()`
  is zero. Anything about height, overflow or alignment must be checked in a real
  browser.
- **"Fills the lower third" heuristics** that only count elements *starting* in
  that band miss a full-bleed image. Measure overlap, not origin.

---

## Appendix A — id index

| Area | Ids |
|---|---|
| Splash / ambience | `splash` |
| Walkthrough shell | `term1-journey`, `journey-scroll`, `journey-back`, `journey-close`, `rail-fill` |
| Page 1 | `term1-outline` |
| Page 2 | `plan-row`, `plans`, `plan-steps`, `plan-sched-head`, `total-row`, `total-value`, `total-note` |
| Page 3 | `pay-summary`, `pay-title`, `pay-lines`, `pay-total-value`, `pay-note`, `journey-enroll` |
| Modal | `overlay`, `modal`, `modal-head`, `modal-body`, `modal-close`, `modal-title` |
| Form | `f-name`, `f-grade`, `f-mode`, `f-email`, `f-parent`, `f-parent-name`, `f-phone`, `f-notes`, `f-sibling-name`, `f-sibling-grade`, `f-website`, `sibling-fields`, `discounts`, `discount-options`, `enroll-error`, `back-to-review` |
| Receipt | `enroll-success`, `enroll-summary`, `enroll-receipt`, `enroll-note`, `enroll-ref`, `enroll-mailto`, `rc-student`, `rc-grade`, `rc-mode`, `rc-plan`, `rc-discount`, `rc-sibling`, `rc-sib-row`, `rc-session-list`, `rc-total`, `rc-total-label`, `rc-extra` |
| Notify | `notify-form`, `notify-email`, `notify-error`, `notify-success` |
| Global | `toast`, `next-term-line` |

## Appendix B — function index

| Group | Functions |
|---|---|
| Calendar | `iso`, `parseISO`, `termCalendar`, `planDates`, `prettyDate` |
| Money | `peso`, `earlyBirdState`, `computeTotal`, `renderPlans`, `renderPaySummary` |
| Content | `outlineBlock`, `termDatesBlock`, `showTerm`, `renderTerm1Outline` |
| Journey | `journeyPage`, `openJourney`, `closeJourney` |
| Modal | `openModal`, `closeModal` |
| Discounts | `toggleSiblingFields`, `updateTotal`, `renderDiscounts` |
| Enroll | `showEnroll` |
| Storage | `makeLocalReference`, `saveLocally`, `buildMailto` |
| Feedback | `toast` |
| Countdown | `classStart`, `dayStart`, `firstSession`, `nextCountdown`, `paintCountdown`, `tick` |

---

## Document control

| | |
|---|---|
| **Describes** | `index.html` @ `3293` lines / 496 KB, `main` after `42aa5da` |
| **Written** | 2026-11-28 |
| **Scope** | The ad, its overlays, its data model, its backend contract, and the brochure generator |
| **Not covered** | `DEPLOY.md`, `EMAIL-SETUP.md`, `GITHUB-GUIDE.md` — deployment and email setup live in those |
| **Verified against** | 28 local suites (see `README.md`); every id, function, data attribute and CSS section named here was read from source, not recalled |

### If you pick this up cold

1. Read [§13 Step 3](#step-3--decide-what-to-keep) — it tells you what you may delete.
2. Read [§14](#14-known-constraints-and-traps) — fifteen things that already cost
   someone a day each.
3. Open `index.html` and `grep -n '/\* ----'` to orient yourself in the CSS.
4. Run the suites before and after your change. Every one of them exists because
   something broke once.

### Keeping this doc honest

The fastest way for this document to rot is for the code to move and the prose to
stay. Two habits keep it true:

- **Verify a claim before you repeat it.** The line numbers here were checked
  against the file, but `grep` beats memory every time.
- **When you add a trap, add it to §14 in the same commit** — not later. §14 is
  the most valuable section in this document precisely because each entry is a
  real failure, written down while the fix was still fresh.
