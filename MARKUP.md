# The Markup Doc

> **2026 secure-intake override.** This long document remains a UI/layout
> reference. Direct SMTP/Resend, student-email, local-PII fallback, and seat-
> reservation descriptions from earlier revisions are retired. For the current
> submission architecture and operational instructions, use `README.md`,
> `PRIVATE-SETUP.md`, `api/`, `lib/`, and `apps-script/` as the source of truth.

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

One file. No build step. `index.html` is 592 KB because it carries its images
inline.

```
index.html                        4,187 lines
|-- 1–17      <head>              meta, OG tags, inline SVG favicon, font links
|-- 18–1682   <style>              1,664 lines — the entire stylesheet
|-- 1682–2135 body markup          453 lines — noscript, frame, screens, modal, journey
`-- 2135–4184 <script>             2,049 lines — data, rendering, router, behaviour
```

The three in-file sections are strictly layered: **markup contains no styles and
almost no logic; the script owns all state; the stylesheet owns all appearance.**

### It is an app, not a page

The whole ad is a **mobile layout** — five screens, a pinned bar, a pinned tab
bar. There is no device bezel: on a 390px screen the layout is simply the whole
window, and on a desktop it is a centred column of `--maxw` (480px) with a
hairline on each side to mark the edge. Anything more than that hairline (a
rounded corner, a shadow, a wallpaper) reads as a mock-up of a phone rather than
an app someone is using.

```
.app-shell            height:100dvh, flex, centres the column
`-- .phone            width:100%, max-width:--maxw, height:100%,
                      flex column, overflow hidden, isolates z
    |-- .app-bar      60px: back / logo wordmark / screen name / year pill
    |-- .viewport     flex:1, position:relative — the ONLY scrolling area
    |   `-- .screen   5 siblings, position:absolute; inset:0; overflow-y:auto
    |         .screen-pad   the one gutter every screen shares
    |-- .stack        the push overlay — a detail screen rides above the tabs
    |-- .overlay      modal, absolutely positioned inside the column
    |-- .tabbar       66px, 5 columns, raised centre action
    `-- .toast        absolutely placed under the bar, role="status"
```

The rule that makes this work at every width: **the document never scrolls.**
`.app-shell` is exactly `100dvh`, `.phone` is exactly 100% of that, and only
`.screen` scrolls inside it. That is why the bar and the tabs are pinned on a
laptop without a single `position:fixed` — and why the old 900px-tall frame could
be deleted without touching the layout of the screens.

**Nothing is `position:fixed` except the splash.** A fixed element is measured
against the window, so inside a 480px column it escapes the column. Everything
else is `absolute` against `.phone` (or `sticky` inside a scrolling `.screen`).

### `index.html` is not the whole app

| File | Role |
|---|---|
| `index.html` | The app. Ships alone; works with zero JavaScript dependencies. |
| `server.js` | Local dev server (static files + `/api/*`). Port 8000. |
| `api/enroll.js` | Vercel function: validates, signs, and requires confirmed Apps Script storage. |
| `api/notify.js` | Vercel function: stores guardian contact + term interest; no immediate email. |
| `lib/validation.js` | Server-side fields, consent, UUID, and interest validation. |
| `lib/apps-script.js` | HMAC signing, keyed abuse hashes, and storage confirmation. |
| `apps-script/Code.gs` | Isolated Sheet, idempotency, rate limits, guardian/staff email outcomes, and retention. |
| `assets/CSDA-Creative-Digital-Arts-Brochure.html` | 10-page A4 brochure, self-contained. |
| `tools/brochure/` | Generator for the brochure — see [§14](#14-known-constraints-and-traps). |

Deploy target is Vercel; `vercel.json` sets `cleanUrls`, security headers and
`must-revalidate` on `/assets/*`. Nothing in the ad needs a build step.

**The intake fails closed without the backend.** If readiness, storage, or the
network cannot be confirmed, the form stays disabled or shows an error. Submitted
PII is not cached in `localStorage`, and no local reference or `mailto:` fallback
is treated as success. **Without JavaScript** the `<noscript>` document still
states the programme, price, dates, and contact route because a router cannot
route when there is no script to run it.

---

### `index.html` is not the whole app

| File | Role |
|---|---|
| `index.html` | The ad. Ships alone; works with zero JavaScript dependencies. |
| `server.js` | Local dev server (static files + `/api/*`). Port 8000. |
| `api/enroll.js` | Vercel function: validates, signs, and requires confirmed Apps Script storage. |
| `api/notify.js` | Vercel function: stores guardian contact + term interest; no immediate email. |
| `lib/validation.js` | Server-side fields, consent, UUID, and interest validation. |
| `lib/apps-script.js` | HMAC signing, keyed abuse hashes, and storage confirmation. |
| `apps-script/Code.gs` | Isolated Sheet, idempotency, rate limits, guardian/staff email outcomes, and retention. |
| `assets/CSDA-Creative-Digital-Arts-Brochure.html` | 10-page A4 brochure, self-contained. |
| `tools/brochure/` | Generator for the brochure — see [§14](#14-known-constraints-and-traps). |

Deploy target is Vercel; `vercel.json` sets `cleanUrls`, security headers and
`must-revalidate` on `/assets/*`. Nothing in the ad needs a build step.

**The intake fails closed without the backend.** The browser shows success only
after `/api/*` confirms `stored:true`; submitted PII is never cached locally.

---

## 2. Architecture

One shell, five screens, one push overlay, one modal. Everything below is a
**sibling inside `.phone`** — never an overlay nested in an overlay.

```
+-------- .phone (centred column, 100% tall) ----------------------+
|  .app-bar            60px, z 30, blur                        30  |
+------------------------------------------------------------------+
|  .viewport           the scrolling area                          |
|    .screen[home]     .screen[terms]  .screen[fees]               |
|    .screen[enroll]   .screen[help]     one visible, four hidden  |
+------------------------------------------------------------------+
|  .stack              a pushed detail rides above the tabs    40  |
|  .overlay > .modal   term outline popups                     70  |
|  .toast              top-anchored, role=status               60  |
+------------------------------------------------------------------+
|  .tabbar             66px, 5 columns, raised centre action   50  |
+------------------------------------------------------------------+
```

Read the z-index column as the rule: `bar < viewport < stack < tabs`, and the two
transient layers (modal, toast) sit above all of it.

### The visitor's path

```
launch → splash (3 s, once) → Home
   |-- tab: Terms  → the four term cards
   |                   |-- Term 1 → push overlay, 2 pages (program, fees & dates)
   |                   |              `-- "Request enrollment" → Enrol tab
   |                   `-- Terms 2–4 → modal (outline, dates, guardian update request)
   |-- tab: Fees   → six accordions (term fee, year, trial, plans, promos, payment)
   |-- tab: Enrol  → the form, the pinned total, plans, the statement, the receipt
   `-- tab: Help   → how it works, who it is for, what to bring, contact block
```

Every destination is one tap from the tab bar. That is the whole navigation
budget: five tabs, each answering one question (what is it / what is in it / what
does it cost / how do I join / I have a question).

### Three rules that keep it honest

1. **One screen visible.** Screens are `[hidden]` siblings; the router toggles
   one attribute and one `aria-selected`. There is no route rendering, so a
   screen can never be half-mounted.
2. **The hash is the address.** `#fees`, `#enroll`, and `#term-2` all work on a
   cold load (see §10.4). `history.replaceState` — never `pushState` — so a
   tab tap does not fill the back stack with app history.
3. **The frame owns the scroll.** Documents never scroll; `.screen` does. That
   is why the phone never jumps when a screen swaps and why the tab bar cannot
   be scrolled away from.

---

## 3. Naming conventions

Inconsistent conventions are what make a template hard to reuse. These are the
six rules the file follows; keep them.

### CSS classes

| Shape | Meaning | Example |
|---|---|---|
| `.block` | A component root | `.term-panel`, `.count-card`, `.modal` |
| `.block-child` | An element inside that component | `.count-card__foot`, `.pay-summary-head` |
| `.block__child` | The same, where the child is structural not semantic | `.app-bar__logo`, `.term-row__body` |
| `.is-state` / bare state | Runtime state added by JS | `.on`, `.open`, `.is-active`, `.is-in`, `.locked` |
| `.block--variant` | A modifier of a block | `.tab--cta`, `.panel-hint--app` |
| `.t1`–`.t4` | Per-instance theme hook (term colour) | `.term-panel.t1` |
| `js-*` | *(not used here — see note)* | — |

Two names are reserved by the shell and must not be reused for content:
`.screen` (a routed view) and `.stack` (the push overlay).

**Note for reuse:** this file attaches behaviour to data attributes rather than
`js-` classes, which is why there is no `js-` prefix. That is a defensible
choice: `[data-screen-go]`, `[data-term]`, `[data-goto]`, `[data-plan]` and
`[data-journey]` are the wiring, and restyling can never break it. If you prefer
`js-` prefixes, apply them consistently; do not mix.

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
| `data-screen-go="home…help"` | `.tab`, `.link-more`, `.pay-change` | one delegated click on `document` | `show(name)` + hash |
| `data-screen="home…help"` | `.screen` | `show()` | which view is visible |
| `data-term="1…4"` | `.term-panel` and `.term-row` | click/keydown handler | `showTerm(n)` |
| `data-journey` | the berry CTA on Home | click handler | `openJourney(1)` |
| `data-goto="1…2"` | buttons inside the walkthrough | click handler | `journeyPage(n)` |
| `data-page="1…2"` | `.journey-page` | `journeyPage()` | which page is on |
| `data-step="1…3"` | `.rail-steps li` | `journeyPage()` | progress rail state |
| `data-plan="full\|two\|three"` | `.plan` cards | `renderPlans()` click | sets `activePlan` |
| `data-acc="term…pay"` | Fees accordion buttons | delegated click | open/close a panel |
| `data-acc2="1…4"` | Help accordion buttons | delegated click | open/close a panel |

`data-screen-go` is the one to copy when reusing this: a single delegated
listener on `document` means **any** element — a button, an anchor, a whole
card — can navigate, and no page of markup needs its own handler.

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

**The splash is JS-gated, not CSS-only**, so it only ever appears where a script
can also dismiss it. With scripting off, `<noscript>` styles hide it (see §4.3)
and the static document beneath it carries the programme, price, dates and the
enrolment email address. Keep that pair in sync: if you change what the splash
does, check `.noscript-doc` still says enough to enrol without the app.

### 4.2 App bar — `.app-bar`

```html
<header class="app-bar">
  <button class="app-bar__back" id="app-back" hidden aria-label="Go back">…</button>
  <div class="app-bar__title"><strong id="bar-title">Creative Digital Arts</strong></div>
  <span class="app-bar__pill" id="bar-pill">2027</span>
</header>
```

- **60px tall, `z 30`, blurred.** It never scrolls: it is a flex sibling of
  `.viewport`, not a fixed bar over it.
- `#bar-title` is written by `setBar(name)` from `SCREEN_TITLES` (§10.4). One
  place names every screen, so the bar can never contradict the tab bar.
- `#app-back` is `hidden` on Home and visible everywhere else — it is the only
  affordance that says "there is a way out of this screen", which a five-tab
  app still needs.
- The wordmark is the splash logo. **Both `<img>` use the same `data:` URL**;
  if you swap the logo, swap it in both places (grep `splash-logo`).

### 4.3 Home — `.screen[data-screen="home"]`

Vertical order, all inside one `.screen-pad`:

| Block | Role |
|---|---|
| `.hero` | full-bleed 16:9 artwork band — `.hero-art.t1` > `.strip` > `.strip-art`, no copy on it |
| `.hero-kicker` `.hero-title` `.hero-date` `.hero-sub` `.hero-tags` | the lockup, all on paper under the band |
| `.count-card` | the green countdown: label, course, 4 cells, foot, roll-over note |
| `.stat-grid` | the 2×2 hairline bento (8 sessions / Friday / Grades / 2 modes) |
| `.cta-row` | `.cta-primary` (berry → journey) + `.cta-brochure` (the 10-page brochure) |
| `.sec-head` | "The year, term by term" + `.link-more` → Terms |
| `.term-list` | four `.term-row`s — thumbnail, title, output, badge, chevron |
| `footer` | school name, address, the Esc hint |

**The artwork is a band, not a background.** It runs edge to edge (negative
margins equal to `--pad`) at 16:9 and holds no text at all; every word of the
lockup sits on paper underneath it. The earlier version put the `h1` *on* the
photograph behind a dark veil — readable in a screenshot, unreadable on a phone
in daylight, and it forced the title into a cramped 26px.

Two constraints keep the title at two lines:

- **`clamp(28px, 8.8vw, 36px)`.** Below 340px the explicit `<br>` plus natural
  wrapping produced three lines at any size above ~28px; 28 is the floor.
- **Negative tracking needs positive word-spacing.** `-.022em` closes up the gap
  between `CREATIVE` and `DIGITAL`; `+.04em` word-spacing puts it back. Do not fix
  the crowding by loosening tracking (§14.13).

The four verbs are `.hero-tag` chips, not a separate `.tagline` line: at 390px
the tagline wrapped to two rows and pushed the price off the first screen.

**The term rows and the term panels are two views of one dataset.** `.term-row`
is built from the same `TERMS[n]` strings as the `.term-panel` cards on Terms;
both carry `data-term`, both call `showTerm(n)`. When you add a term, add it to
`TERMS` and it appears in both — there is no second copy to edit.

### 4.4 Terms — `.screen[data-screen="terms"]`

The four real **`.term-panel` cards** — the same component the original landing
page used, now stacked one per row instead of a 4-up grid:

```
.screen[terms]
`-- .terms
    |-- .term-panel.t1.active[data-term="1"]   ← 16:9 artwork header, then
    |                                             .tab (top-left), .badge
    |                                             (top-right), .meta on paper
    `-- .term-panel.t2/t3/t4.locked            ← lock badge, dimmed art
```

The card is restyled, not rebuilt: `.screen .term-panel` turns the tall poster
into a list card (grid rows, artwork as an `aspect-ratio:16/9` header, `.meta`
flipped from white-on-photo to ink-on-paper). The DOM is untouched, which is why
every suite that reaches a card by `.term-panel[data-term="n"]` still works.

`.panel-hint--app` explains the affordance once. There is no screen title dupe:
the app bar says "Terms".

### 4.5 Fees — `.screen[data-screen="fees"]`

Six `.acc` accordions, **built by `buildFees()`** from `PRICING` and
`PLAN_SCHEDULE` so a price is never typed twice:

| `data-acc` | Answers |
|---|---|
| `term` | one term of eight, early-bird struck through (open by default) |
| `year` | four terms, the year total |
| `trial` | the trial day and the credit |
| `plans` | the three plans with their first instalment |
| `promos` | sibling, bring-a-friend, drop-in |
| `pay` | what happens when: registrar call → first payment → receipt |

`.acc` → `.acc__btn` (`aria-expanded`) + `.acc__body` (`hidden`). The `+` glyph
rotates 45° to become `×`; there is no second icon to keep in sync. Prices are
`.price-lines` rows — key left, amount right, `PHP` spelled out.

### 4.6 Enrol — `.screen[data-screen="enroll"]`

**The form lives here, not in a popup.** It is mounted on the first visit by
`mountEnrollment()` from the `ENROLL_FORM_HTML` constant, and the mount is
stamped `data-mounted` so a second visit keeps whatever state the family left
(a half-filled form, or the receipt).

Current DOM reading order:

```
#enroll-screen-body
|-- h1.screen-title    "Request enrollment"
|-- .kicker            current Term 1 enrollment phase
|-- #pay-summary       plan, instalments, total, "Change" → Fees
|-- form#enroll-form   fields → .discounts (+ #total-row) → .plan-block → submit
|-- #enroll-success    saved-request receipt, hidden until storage is confirmed
`-- .statement         before you enrol (temporary form, email correspondence, registrar call)
```

- The **total is always visible**: `#total-row` inside `.discounts` recomputes on
  every checkbox and mode change, and `#pay-summary` mirrors the chosen plan.
- `.discounts` shows only what is available today (`earlyBirdState()`), so the
  early-bird row removes itself after 28 Dec 2026 rather than greying out.
- `.enroll-submit` is the one berry button on the screen. Everything else on the
  form is a field or a secondary action.
- **Back to review** tears the mount down and pushes the journey back open on
  fees & dates — deliberately not carrying a half-filled form backwards.

### 4.7 Help — `.screen[data-screen="help"]`

Four `.acc2` accordions (how enrolment works / who it is for / what to bring /
terms and missed sessions) plus a `.contact-card` with the registrar email and
the school address. Built by `buildHelp()`; the copy is in the function.

### 4.8 The push overlay — `.stack`

Any detail that is *about* a screen rather than *a tab* is pushed over it:

```js
openStack(el)    // parks whatever was there, appends el, adds .is-in
parkStack()      // moves the children into the park div, stack[hidden]
closeStack()     // removes .is-in, adds .is-out, parks after 190 ms
```

**Closing parks, it does not destroy.** The first version cleared `stack.innerHTML`
and the journey — which is permanent markup — was gone after one close. The park
div keeps the nodes alive (ids, listeners, focus order) and out of sight.

### 4.9 The tab bar — `.tabbar`

```html
<nav class="tabbar" role="tablist" aria-label="Main">
  <button class="tab is-active" role="tab" aria-selected="true"
          aria-current="page" data-screen-go="home">…</button>
  …
  <button class="tab tab--cta" role="tab" data-screen-go="enroll">
    <span class="tab__knob"><svg…></span><span>Enrol</span>
  </button>
</nav>
```

- Five columns, 66px + `env(safe-area-inset-bottom)`.
- The centre action is **promoted by a `:before` circle** (48px, `top:-19px`,
  4px paper ring), and its icon sits in `.tab__knob` — a 48px box that is allowed
  to overflow upward. Without that box the icon and label float independently and
  the circle looks empty.
- `aria-selected` + `aria-current="page"` are both written by `show()`.
- The bar is a flex sibling of `.viewport`, so content scrolls **behind** it. The
  screens carry bottom padding equal to the bar minus 18px, so the last block can
  always be scrolled clear of the raised knob.

### 4.10 Footer

School name, the full address, and the `<kbd>Esc</kbd>` hint. It sits at the end
of Home only; the address repeats in the Help contact card, which is where a
visitor who is ready to enrol will look for it.

---

## 5. The four overlay layers

Four things can cover the current screen. Inside `.phone` the ranking is
**stack 40 < toast 60 < modal 70**; the splash is the one layer that is
`position:fixed` over everything (900). Only the stack is a navigation surface —
the rest are interruptions, and all three of them are anchored to the frame, not
to the window.

### 5.1 The walkthrough — `#term1-journey`

**Two pages now, not three.** Page 3 existed to hold the payment summary and the
Enrol CTA; both moved to the Enrol screen, where they are a destination rather
than a step. Two pages is also what the rail can show honestly on a phone.

```
.journey-view#term1-journey          (pushed into .stack)
|-- .journey-topbar        back / "Term 1" / close
`-- .journey-scroll#journey-scroll
    `-- .journey-shell
        |-- .journey-rail               #rail-fill + .rail-steps li[data-step]
        |-- .journey-page.on[data-page="1"]   program + #term1-outline + quick facts
        `-- .journey-page[data-page="2"]      fees, plans #plan-row, promos, CTA
```

`journeyPage(n)` with `n ∈ {1,2}` is the only thing that changes the page: it
toggles `.on`, sets `aria-hidden`, updates `#rail-fill` and moves focus to the
new page's primary control.

**Page 1 layout is `.page-grid`** — two panels that must end level:

```
.page-grid { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);
             align-items:stretch }
.page-art  { display:flex; flex-direction:column }   /* fills the row */
.page-art .art-loop { flex:1 1 auto }                /* artwork takes the rest */
```

The row stretches, so the text column sets the height and the picture panel
fills it. No per-page numbers. See [§14.4](#144-the-artwork-strip-does-not-fit-a-tall-panel).

**Where page 3 went:** `#pay-summary` is now part of `ENROLL_FORM_HTML` and the
"change" link is a `data-screen-go="fees"` button. The `.statement` block moved
with it, because both are about *committing*, not about *deciding*.

### 5.2 The modal — `#overlay` > `.modal`

One modal element, content written by `openModal(headHTML, bodyHTML)`.
`aria-modal="true"`, `aria-labelledby="modal-title"`, focus moved in on open and
restored to `lastFocus` on close.

Closes on: `#modal-close`, `Escape`, or a *deliberate* click on the backdrop.
Not on: mousedown-inside-then-mouseup-outside (that is a text selection), or a
drag that ends on the backdrop. The `pressOnBackdrop` / `pressX` /
`DRAG_TOLERANCE` trio exists purely to make that distinction.

Inside the frame the close button is **40×40** (not 38) and the overlay is
`position:absolute; z-index:70` — a modal that escapes the phone is the single
most visible way to break the illusion, so the frame-layer rules win over the
page-layer rules above them.

`#modal` is opened with `openModal(head, body)`; the body is a string built from
the term data, so Terms 2–4 get their dates, outline, price and guardian
program-update action from one template.

### Who the programme is for

**Homeschoolers, Grades 4–10 — and creatives, hobbyists and students from the
general public.** The programme is not restricted to homeschooled students; the
page says so on the first screen (`.hero-sub` plus `.hero-note`), on the stat
grid, in the receipt, on Help, in the enrollment form's lede, in the noscript
document, in the meta description, and in the brochure.

One exception: "homeschooler" is also a **price tier** in Bring-a-Friend
(PHP 500 homeschooler + PHP 650 friend, same day) and that wording is
deliberately unchanged — it names a discounted rate, not the audience.

### Refund policy

One paragraph, stated in four places (Fees accordion, Help, saved-request
receipt, brochure): refunds apply **only before the 3rd session**,
cover **50% of tuition paid**, and recompute tuition at the **PHP 650
per-session rate** with any promotional discount waived. From the 3rd session
onward nothing is refundable. Refund requests go to Noelle Quitos on
`0956 5977 279` or Jofel Valencia on `0925 787 4791` — each her or his own
number — or by Messenger or email.

The First-Session Test Drive is left out of this text on purpose: its price
(PHP 1,000 with a PHP 350 slot fee, per one source) contradicts the page's
PHP 400/500 Trial Day, so nothing is claimed about its refund treatment.

### Navigation contract

The tab bar is the only navigation the phone has, so it outranks every layer
that can cover the screen (journey overlay 40, push stack 40, dimmed modal
layer 70). Three rules make it dependable:

- **A tab tap is also a dismissal.** Tapping any tab closes an open card and
  pops the push overlay before it moves. Tapping the tab you are already on
  does the same — otherwise a modal opened from Home makes the Home tab look
  broken.
- **The dimmed layer stops at the bar** (`bottom: var(--tabs)`), so a modal
  never covers navigation. The card is dim, the bar stays crisp.
- **Every overlay has a visible exit.** The desktop journey has its own top
  bar, which the phone hides, so the phone version carries a `.journey-x`
  close button in the progress-rail row.

### Contact, and where it lives

The school is reachable three ways, and each is in the place the question is
asked: the **logo** in the app bar opens the Facebook Page, a **Messenger**
button beside it opens `m.me/CordilleraSchoolofDigitalArts`, and the Help
screen's contact card leads with **a call row per registrar** — `0956 5977 279`
(Noelle Quitos) and `0925 787 4791` (Jofel Valencia) — above the email address.
The receipt repeats both.

`#contact-lines` is rendered from `CONFIG.contacts` by `renderContacts()`. It
must never be hand-written again: a registrar's display number and their `tel:`
link are built from the same record, so they cannot drift apart. The rows stack
because two numbers on one line truncate at 360px; under 359px the names are
hidden and both numbers stay.

Hyperlinks to those places are the only external `href`s. `src` stays strictly
inline — the self-containment check now asserts that separately, because a
link is a place a tap can go while an `src` is something the page must fetch.

### Guardian program-update requests

The refund policy is stated consistently in Fees, Help, the saved-request
receipt, and the brochure: requests are eligible only before the 3rd session,
subject to the published 50% and recalculation terms. Registrar contact details
come from the same `CONFIG.contacts` records used elsewhere in the page.

The unopened-term form is a **guardian program-update request**, not an
enrollment or seat reservation. It collects only guardian name, phone, email,
an allowlisted term interest, current privacy consent, and a hidden bot-trap
field; it never asks for a child’s name. The browser posts those fields with a
UUID request ID to `/api/notify`. Success is shown only after the API confirms
durable storage and returns a `NOTIFY-` reference. No immediate email is sent.

### 5.3 Toast — `#toast`

`toast(msg)` shows a status message for 3.2 s. `role="status"` so it is
announced, and it is **not** a dialog: nothing waits on it.

Two details worth copying:

- **Markup only when markup is expected.** Three callers pass a message with an
  inline `<svg>` icon; the rest pass plain text. The function tests
  `/<svg[\s>]/` and writes `innerHTML` only then — otherwise `textContent`. A
  term title containing `&` must never be parsed as HTML.
- **Placed under the app bar, not at the bottom.** Inside the frame the toast is
  re-anchored to `top: var(--bar) + 10px`; at the bottom it would sit on the tab
  bar and hide the very thing the message is about.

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
  schoolEmail: '', // populated from validated /api/config public contact
  endpoints: { enroll: '/api/enroll', notify: '/api/notify' }
};
```

### 7.2 The term calendar

```js
const TERM_PLAN = [
  { n:1, title:'Graphic Design',       first:'2027-01-08', open:true,
    published:'2026-12-01' },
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
  // No deadline field. Each term's early bird runs EARLY_BIRD_DAYS from its
  // own publication date — see §7.4. A single deadline here could only ever
  // describe one term.
  earlyBird: { label:'Early Bird', pct:10, note:'10% off the regular rate' },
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

**Never hardcode a date that can be derived.** The early bird answers to a policy,
not a date: `{ pct:10 }` plus `EARLY_BIRD_DAYS`. The window is computed by
`earlyBirdFor(term)` and evaluated against the clock by `earlyBirdState()`.

### 7.3a The enrollment window

Three constants and one typed date decide when any term can take a student:

```js
const NOTICE_DAYS     = 7;   // notice appears a week before the start date
const LATE_SESSIONS   = 2;   // late enrollment through the first 2 sessions
const EARLY_BIRD_DAYS = 15;  // early bird runs 15 days from publication
```

`PUBLISHED` maps each term to its publication date. Term 1 is typed
(`published:'2026-12-01'`); every later term is published on the previous term's
notice date, so the calendar cascades and there is only ever one date to edit.

`enrollmentPhase(cal, now)` is the only thing that decides whether a term is
enrolling. It returns `upcoming` → `open` → `notice` → `late` → `closed`, and
`termStatus()` wraps it with the early-bird state and an `open` boolean.

| Consumer | Reads |
|---|---|
| Term badges, `aria-label`s | `termStatus()`, painted on load and on visibility change |
| Hero CTA label and its click target | `sellingTerm()` + the phase |
| Journey eyebrow, window note | `sellingTerm()` |
| Fees accordion, promo flag | `earlyBirdState()` |
| Brochure deadline | `EARLY_BIRD_DAYS` from `data.json` |

**All boundaries are Manila midnight** (`manilaMidnight()`). `parseISO()` returns
UTC midnight, which is 8 AM in Baguio — using it for a boundary kept late
enrollment open for the first eight hours of the closing day.

### 7.4 Course content

```js
const TERMS = { 1:{ kicker, title, color, tag, desc, points, output, active }, … };
const OUTLINES = { 1:{ title, tag, output, sessions:[[topic, work] × 8] }, 2:…, 3:…, 4:… };
```

`OUTLINES` is the single source for the syllabus: `outlineBlock(n)` renders it
into both the page-1 view and the locked-term modal, so the two can never
disagree.

### 7.4a Contacts and payment

```js
CONFIG.contacts = [
  { name:'Noelle Quitos',  role:'Registrar', phone:'0956 5977 279', dial:'+639565977279' },
  { name:'Jofel Valencia', role:'Registrar', phone:'0925 787 4791', dial:'+639257874791' }
];
const MAIN_LINE = CONFIG.contacts[1];   // the number the school has always published

CONFIG.payment = {
  bank:'Security Bank Corporation',
  accountName:'Cordillera School of Digital Arts, Inc.',
  accountNumber:'0000007820893',
  warning:'Before you send money: …',
  steps:[ '…five strings, call first, deposit third…' ]
};
```

`telLink(i)` builds a tap-to-call `<a>` from one record, so a number and its
`href` cannot disagree. `registrarLine()` renders *"Noelle Quitos on … or Jofel
Valencia on …"* for prose. Step 1 of `payment.steps` contains the literal
`{{registrars}}`, substituted at render time — the numbers are not retyped into
the step text.

The browser keeps registrar and payment display data in `CONFIG`; the brochure
has its print copy in `tools/brochure/data.json`. There is no Node mail provider:
the isolated Apps Script project sends guardian and staff messages only after
Sheet storage. Staff routing comes from the private `CDA_STAFF_EMAIL` Script
Property.

#### References and idempotency

Apps Script mints references only after obtaining its script lock and checking
the UUID request ID:

| Prefix | What it is |
|---|---|
| `CSDA-` | a durably stored enrollment request pending staff review |
| `NOTIFY-` | a durably stored guardian program-update request |

The browser never mints a success reference. Reusing a request UUID with the
same payload fingerprint returns the existing row and reference rather than
appending or emailing twice; changed details under that UUID are rejected.

### 7.5 The enrollment payload

Posted to `/api/enroll`:

| Field | Required | Notes |
|---|---|---|
| `requestId` | yes | UUID v4, reused for an in-page retry |
| `studentName` | yes | ≥ 2 chars |
| `grade` | yes | `Grade 4` … `Grade 10` |
| `mode` | yes | `Online` \| `Face to Face` |
| `guardianName`, `guardianPhone`, `guardianEmail` | yes | guardian correspondence only |
| `guardianAttestation` | yes | parent, legal guardian, or authorized adult |
| `privacyConsent`, `privacyVersion` | yes | must match approved public configuration |
| `notes` | no | ≤ 300 chars |
| `siblingName`, `siblingGrade` | if sibling discount | ignored otherwise |
| `plan`, `quotedTotal` | yes | quote is recorded for staff verification |
| `discounts` | yes | object of active discount flags |
| `website` | — | honeypot; must be empty |

There is no student-email field. Response success requires
`{ ok:true, stored:true, reference, parentEmailSent, staffEmailSent }`.
Per-field errors are returned on a 400; storage or webhook failures return
`stored:false` and never produce a success receipt.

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

One `<style>` block, 1,664 lines, in two halves separated by a loud banner:

```
1    – 1,176   THE PAGE LAYER      (the original landing page; scrolls the window)
1,177– 1,664   THE APP LAYER       (the phone frame and everything inside it)
```

The split is not cosmetic. The page layer was written when the ad was a long
document; the app layer was added on top and **re-anchors** the pieces it reuses
(`position:fixed → absolute`, `.modal` 38px → 40px close button, dark ink on
paper instead of white on photo). When the two disagree, the app layer is
right — that is the half a visitor actually sees. Everything that only the page
layer still used (the 4-up detail cards, the info bar, the wizard footer) has
been deleted, which is why the page layer is now mostly **material**: term-panel
artwork, the syllabus, the fee/plan cards, the receipt.

### The section map

| Lines | Section | Opens with |
|---|---|---|
| 19–72 | Tokens + reset | `:root` (colour, text hierarchy, type scale, leading), `*`, `body` |
| 84 | Background ambience | `.bg`, three blobs, `@keyframes drift` |
| 97 | Launch animation | `body:not(.loaded) .reveal`, `@keyframes rise` |
| 114 | Splash | `.splash`, `.splash-bar`, `body.splashing` |
| 146 | Term panels | `.terms`, `.term-panel`, `.tab`, `.badge`, `.meta`, `.lock` |
| 193 | Looping card artwork | `.strip-art` — four inline `data:` URIs, `@keyframes cardPan` |
| 260 | Tagline | the four coloured verbs |
| 312 | Modal | `.overlay`, `.modal`, `.modal-head`, `.modal-body` |
| 356 | Course outline | `.outline*`, `.outline-list`, `.ol-*` |
| 532 | Payment summary | `.pay-summary`, `.statement*`, form fields, `.discounts`, the receipt |
| 978 | Payment plans | `.plan`, `.plan-row`, `.perk-*` |
| 1125 | Responsive (page layer) | five media blocks — see below |
| **1177** | **`[hidden]` must always win** | one global `!important` — see below |
| 1189 | The frame | `.app-shell`, `.phone` |
| 1206 | App bar | `.app-bar*` |
| 1235 | Viewport + screens | `.viewport`, `.screen`, `.screen-pad`, `.screen-title` |
| 1263 | Hero | `.hero*` |
| 1297 | Countdown card | `.count-card*` |
| 1347 | 2 × 2 bento | `.stat-grid` |
| 1363 | Primary CTA row | `.cta-row`, `.cta-primary`, `.cta-brochure` |
| 1389 | Section head | `.sec-head`, `.link-more` |
| 1405 | Compact term rows | `.term-row*` |
| 1441 | Term cards as list rows | `.screen .term-panel*` — the restyle, not a rebuild |
| 1483 | Fees accordions + help | `.acc*`, `.price-lines`, `.contact-card` |
| 1542 | Push overlay | `.stack`, `.is-in`, `.is-out`, `@keyframes pushIn` |
| 1553 | Tab bar | `.tabbar`, `.tab`, `.tab--cta`, `.tab__knob` |
| 1589 | Toast | `.phone .toast` |
| 1599 | The journey, re-anchored | `.journey-view`, `.page-grid`, `.art-loop` |
| 1623 | Form rhythm inside the phone | `.enroll-submit`, `.plan-block`, `#enroll-screen-body .form` |
| 1651 | Narrow / short frames | `.phone` full-bleed under 520px, one field per row, 320px pad |

`grep -n '^  /\* -\+ ' index.html` regenerates the banner list.

**One caveat, unchanged:** the 400-line run between 419 and 950 — inside the
"course outline" and "payment summary" banners — holds the receipt, the
instalment schedule and the session list. It grew by accretion; if you cannot
find a component between the outline and the plans, look there.

### The one global `!important` that is deliberate

```css
[hidden]{display:none!important}
```

Ten components set `display:grid/flex` on their children. A class rule beats the
UA's `[hidden]{display:none}`, so a row hidden by JS kept painting — an empty
"2nd child" line appeared on **every** receipt. This is the one place a global
`!important` is the correct answer: `hidden` is a state, not a style, and it must
outrank layout. See §14.1.

### Tokens

Colour, text hierarchy, type scale and leading all live in one `:root` block.

```css
:root{
  /* surfaces */
  --ink:#221a3a; --ink-soft:#3a3358; --line:#e8e6df;
  --cream:#fdfcf8; --paper:#fffaf4;
  --slate:#2f3e4d; --red:#c1272d; --orange:#e67e22; --teal:#38a8c2;
  --emerald:#0a6b4f; --green:#025e46; --berry:#990340;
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

  /* leading — three values for the whole file */
  --lh-tight:1.1;  --lh-snug:1.3;  --lh-body:1.55;

  /* the frame's own metrics */
  --bar:60px; --tabs:66px; --pad:16px; --maxw:460px;
}
```

**Two palettes share these names, and the second one wins.** The app layer
re-declares its own `:root` at the top of the shell section:

| Token | Page layer | App layer | Why |
|---|---|---|---|
| `--paper` | `#ffffff` | `#fffaf4` | The frame is warm paper, never pure white |
| `--cream` | `#fdfcf8` | `#fbf5ec` | A step warmer for tinted rows |
| `--line` | `#e8e6df` | `#e9e0d4` | Warmer hairline under cream |
| `--green` | `#2f7d3a` | `#025e46` | Deeper for white-on-green counters (7.7:1) |
| `--berry` | — | `#990340` | New: the one saturated act colour |

Both `:root` blocks are in the same sheet, so **whatever is in the later one is
what the browser uses for every component**, page layer included. That is
intentional: the reused components are re-skinned, not re-written. If you edit a
colour, edit it in the app `:root` or it will be overridden.

Term colours are applied per panel via `.t1`–`.t4`; everything else is neutral
ink on paper. The app layer adds `--bar`/`--tabs`/`--pad`/`--maxw` so the frame
has exactly four numbers to tune.

**Why the tokens exist.** Before them the file had 30 font sizes (including
9.5 / 10.5 / 11.5 / 12.5 / 13.5 / 14.5), 14 line-heights, five near-identical
muted greys and four greens. That produced **40 text elements below WCAG AA**
without anybody noticing. After the consolidation and the app pass: **0 failures
across 393 text nodes** on eight surfaces, lowest 4.94:1.

Rules for keeping it that way:

1. A new text colour goes in `:root` as a `--t-*` token, not inline.
2. A new size picks the nearest existing step. If none fits, the scale is wrong —
   say so rather than adding `--fs-sm-plus`.
3. `--t-faint` is the floor, and **11px is only allowed on the plain paper
   ground** — on a tinted card the same colour measures 4.46:1.
4. White on the green count-card gradient is fine down to `.hero-kicker` at
   4.94:1. Do not "improve" that card to a flat lighter green; it creates
   failures. See §14.5.

### The media queries

They are **scattered through the stylesheet**, each immediately after the
component it fixes — there is no single responsive section to read. Five widths
plus four one-off queries.

| Width | What changes |
|---|---|
| **900 px** | `.page-grid` → one column, `.page-art` on its own `aspect-ratio`; `.journey-shell`; `.terms`, `.term-panel` |
| **700 px** | `.plan-row` → one column |
| **620 px** | journey top bar; `.art-loop` 3 rows → 2; `.fee-grid`, `.perk-row`, `.quick-facts`, `.rail-steps`, `.facts` |
| **560 / 520 px** | `.outline-head`; `.session-list`; `.terms`; `.term-panel` tab/meta/badge/lock; `.form .row` |
| **360 px** | `--pad:13px`, hero copy, `.hero-tag` — the 320px floor |
| **640 px + portrait + `hover:none`** | `.term-panel` only — keyed to the *device*, not the viewport |
| **`max-height:680px` + `min-width:521px`** | the desktop frame, so a short laptop window still shows a whole phone |

Plus `@media print` (not used by the ad — the brochure is the printable artefact)
and `@media (prefers-reduced-motion: reduce)` at the top of the file, before any
component rule, so it wins by source order.

Two details before you add a query:

- **The same width is spelled two ways** — `(max-width: 560px)` and
  `(max-width:560px)` both exist. They are equivalent, so source order decides.
  Match the no-space spelling.
- **A query can be about layout only.** Several blocks change one property. Check
  what is inside before restructuring around a breakpoint.

### Cascade rules learned the hard way

1. **Do not use `!important` to beat specificity.** Scope the selector one level
   deeper (`.outline .outline-list li::before`, not `li::before{...!important}`).
   The only `!important`s are reduced-motion, the global `[hidden]` above, the
   enrol button's hover (which has to beat `.btn-primary`), and one receipt
   footnote — see §14.1.
2. **Generic element selectors inside a modal are dangerous.** `.modal-body li`
   and `.modal-body li::before` reach *every* list inside a popup. Any new list
   in a modal needs its own reset. See §14.2.
3. **`display:none` on a `::before` is not enough** when the pseudo-element's
   parent is a grid — the pseudo can still occupy a grid cell. Reset with
   `content:none` as well.

---

## 10. JavaScript architecture

~2,000 lines in one `<script>` at the end of `<body>`. No modules, no bundler —
it executes after the DOM exists, which is why there is no `DOMContentLoaded`
wrapper.

### 10.1 Load order

```
CONFIG → calendar (TERM_PLAN…CALENDARS) → TERM1/SESSIONS → plans → PRICING
      → MANILA/earlyBirdState/computeTotal → TERMS → modal plumbing
      → OUTLINES/outlineBlock/termDatesBlock → showTerm
      → discounts → ENROLL_FORM_HTML/mountEnrollment/wireEnrollment → storage
      → toast → countdown → SCREENS/SHOW (the router) → stack
      → buildFees/wireFees → buildHelp → boot
```

Two constants are declared **late on purpose** (`SCREENS`, `ENROLL_FORM_HTML`):
they are only read at boot and on first navigation, so keeping them near the
code that uses them is cheaper than threading them through the data block.

### 10.2 Rendering

`innerHTML` templating with template literals. Every renderer is idempotent:
call it twice, get the same DOM. Renderers read state, never DOM values.

Only two surfaces are built at runtime — **Fees** (`buildFees()`) and **Help**
(`buildHelp()`) — because both are pure renderings of `PRICING` and one copy
block. Everything else is static markup in the file. That asymmetry is
deliberate: the enrolment form is *mounted* (not re-rendered) so a family's
half-typed answers survive a trip to Fees and back.

### 10.3 The discount engine

```js
function earlyBirdState()   // { active, deadline } — computed from the clock
function computeTotal()     // { total, lines[], discounts } — the one place money is added up
function renderDiscounts()  // writes the checkboxes, hiding expired offers
function updateTotal()      // paints #total-value, #total-note
function renderPaySummary() // mirrors the chosen plan into #pay-summary
function renderPlans()      // the three .plan cards + #plan-steps
```

Expired offers are **removed from the DOM**, not merely disabled — a disabled
checkbox still reads as an offer. `earlyBirdState()` is the gate, and it is
evaluated on every mount, which is why the form is mounted lazily: a page left
open over the 28 Dec deadline must not keep offering the early-bird price.

### 10.4 The router

```js
const SCREENS = ['home','terms','fees','enroll','help'];
const SCREEN_TITLES = { home:'Creative Digital Arts', terms:'Terms', … };

show(name, {hash, force, keepScroll})   // the only way a screen changes
setBar(name)                            // bar title + back arrow visibility
```

`show()` does six things in one pass, and they are deliberately inseparable:

1. toggles `[hidden]` on the five `.screen`s,
2. restarts `.is-entering` (one reflow, not a timeout),
3. resets `scrollTop` unless `keepScroll`,
4. writes `aria-selected` / `aria-current` on the five tabs,
5. calls `setBar()`, closes any open stack,
6. `history.replaceState` to `#name` **if** the change came from a tap.

Navigation is one delegated listener:

```js
document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-screen-go]');
  if (!go) return;
  e.preventDefault();
  show(go.dataset.screenGo, { hash: true });
});
```

Boot honours the hash (`#fees`, `#enroll`, `#term-2` → `showTerm(2)`), and a
`hashchange` listener keeps deep links working from the address bar. **Nothing
ever calls `pushState`** — a five-tab app that fills the back stack is a trap on
Android hardware keys.

### 10.5 The enrolment form

```js
const ENROLL_FORM_HTML = `…`;      // one string: heading, pay summary, fields, plans, submit
function mountEnrollment()         // writes the string once, stamps data-mounted, calls wireEnrollment()
function wireEnrollment()          // all listeners, after the innerHTML
```

Submit flow:

```
GET /api/config → keep disabled unless privacy + delivery are ready
   → validate #f-* fields, guardian attestation, and privacy consent
   → computeTotal() again (the displayed quote must be the quote sent)
   → POST CONFIG.endpoints.enroll with a UUID request ID
        |-- ok:true + stored:true → receipt + Apps Script reference
        |-- 400/429               → visible validation/rate error
        `-- timeout/network/5xx   → visible not-confirmed error; retry same UUID
```

The receipt echoes the validated form choices only after the server confirms
durable storage. **The page never claims a payment was taken or a seat was
reserved**: its payment instructions explicitly say to wait until the CSDA team confirms
enrollment and the exact amount.

### 10.6 Modal plumbing

`openModal(head, body)` / `closeModal()`. `lastFocus` is captured on open and
restored on close. Backdrop clicks are filtered through
`pressOnBackdrop`/`pressX`/`DRAG_TOLERANCE` so a text selection cannot dismiss
the form. `Escape` is handled once, globally, and closes the topmost layer only
(stack → modal → nothing).

**The modal is no longer the enrollment surface.** It now carries Terms 2–4 only
(outline, dates, price, guardian program-update form). The plain `click → closeModal` on `#modal-close`
is load-bearing: three earlier attempts at press-tracking the ✕ broke the drag
guard.

### 10.7 The predictive countdown

```js
COUNT_KEY = 'csda.countdown.term'
classStart(n)      // Term n's first session, 15:30 Asia/Manila
nextCountdown()    // the next term that has not started; wraps to next year's Term 1
paintCountdown()   // days / hrs / min / sec, plus the `#count-next` roll-over note
tick()             // every 1 s
```

All arithmetic is done in `Asia/Manila` via the `MANILA` formatter and `+08:00`
offsets — never on the visitor's local clock, or the countdown rolls at the wrong
moment for overseas families. `setInterval(tick, 1000)` is why every jsdom test of
this file must be wrapped in `timeout` (§14.9).

### 10.8 The toast

`toast(msg)` + `toastTimer`. One at a time; a second call replaces the first.
See §5.3 for the markup-vs-text guard.

---

## 11. Persistence

Only two non-PII browser keys remain:

| Key | Value | Purpose |
|---|---|---|
| `csda.splash.seen` | timestamp | Show the splash once per device |
| `csda.countdown.term` | term number | Announce a term roll with a toast, once |

Enrollment and notify-me details are never persisted in browser storage. Durable
records live only in the approved separate Sheet after the signed Apps Script
webhook confirms `stored:true`.

**Every `localStorage` access is wrapped in `try/catch`.** In private mode and
with cookies blocked, `localStorage` throws on *read*, not just write — an
unguarded `getItem` is a blank page. See §14.6.

---

## 12. Accessibility

What the file actually does:

- **Landmarks:** `header.app-bar`, `main.viewport`, `section.screen[aria-labelledby]`,
  `nav.tabbar[aria-label]`, `footer`; the walkthrough is a labelled `section`; the
  modal is `role="dialog" aria-modal="true" aria-labelledby="modal-title"`.
- **Tabs:** the five tabs are `role="tab"` with `aria-selected` and
  `aria-current="page"` kept in sync by `show()`. The bar is `role="tablist"`.
- **Focus:** moved into the modal on open, restored to `lastFocus` on close;
  `journeyPage()` focuses the new page's primary control; `show()` leaves focus on
  the tab that was tapped.
- **Keyboard:** term panels *and* term rows are `role="button" tabindex="0"` with
  Enter/Space handlers; `Escape` closes the topmost layer (stack → modal).
- **Live regions:** `#toast` is `role="status"`, form errors are `role="alert"`,
  the countdown is `aria-live="polite"`.
- **Images:** every decorative layer is `aria-hidden="true"`; artwork that carries
  meaning uses `role="img"` + `aria-label`. All icons are inline `<svg><path>`,
  so nothing depends on a font having the glyph.
- **Reduced motion:** a `prefers-reduced-motion` block parks all animation and
  pins the artwork to a deliberate still frame rather than frame one.
- **Contrast:** audited, not eyeballed — **393 text nodes across eight surfaces,
  0 AA failures, lowest 4.94:1**. The audit tool reads the *computed* background,
  which is why the count-card gradient is known-good and a flat lighter green is
  known-bad (§14.5).

What it does **not** do (worth knowing before you copy it):

- The modal has no focus **trap** — Tab can leave it. Add one if you need strict
  conformance.
- `.term-panel` / `.term-row` use `role="button"` on a `div` rather than a real
  `<button>`; the keyboard handlers make it workable, but a `<button>` would be
  better.
- Focus is not restored when a **screen** changes, only when a modal closes. A
  strict conformance pass would move focus to `.screen-title` on `show()`.
- The tab bar has no roving tabindex: all five tabs are in the tab order, which
  is fine for five and wrong for fifty.

---

## 13. Reusing this as a template

### Step 1 — replace the content layer

Everything you need to change is in the `<script>`, in this order:

| Order | Edit | Notes |
|---|---|---|
| 1 | `CONFIG` | School contacts, payment display data, and endpoint paths |
| 2 | `TERM_PLAN`, `CALENDARS`, `SESSIONS_PER_TERM`, `BREAK_WEEKS`, `HOLIDAYS` | Your dates and calendar rules |
| 3 | `PRICING` | Base rates and offers; early-bird dates derive from each publication window |
| 4 | `PLAN_SCHEDULE` | Only if the percentages change |
| 5 | `TERMS` | Titles, tags, colours, one-line descriptions |
| 6 | `OUTLINES` | 8 sessions × 4 terms; `[topic, one sentence]` |
| 7 | Static markup: hero, `.stat-grid`, footer, `.contact-card`, `buildHelp()` copy, `<noscript>` | The facts the script cannot derive |
| 8 | `SCREEN_TITLES` | The app bar's five names |

Then rebuild anything derived:

```bash
npm run dev                     # keep the local server running on :8000
node tools/brochure/dump.js     # second terminal; set CHROME_PATH if needed
node tools/brochure/build.js
```

### Step 2 — swap the brand

| What | Where |
|---|---|
| Colours | `:root` in the `<style>` block, plus `.t1`–`.t4` |
| Fonts | The `<link>` in `<head>`, then `body{font-family:…}` and the per-block stacks. There is **no** `--display` token — the CSS sets font families literally, so grep for `font-family` |
| Logo | `.splash-logo` **and** `.app-bar__logo` `src` (the same inline `data:`), the favicon, and `tools/brochure/build.js`'s `K.logo` |
| Artwork | `.t1`–`.t4` `background-image`, `.art-poster` / `.art-details`, `.term-row__art` |
| Frame metrics | `--bar`, `--tabs`, `--pad`, `--maxw` — the four numbers that size the phone |

### Step 3 — decide what to keep

| Keep it | Drop it if |
|---|---|
| The phone frame + tab bar | You want a long page after all — but then every screen has to be a section, not a route |
| The router (`show()` + hash) | You only need one screen |
| The derived-calendar pipeline | Your schedule is not "N sessions on a fixed weekday" |
| `computeTotal()` as the only money code | — always keep this |
| The guarded `localStorage` helpers | — always keep these |
| The receipt-from-response pattern | — always keep this |
| The lazy `mountEnrollment()` | Your form has no time-dependent prices |
| The predictive countdown | You have one start date and no rolling terms |
| The walkthrough (`.journey-*`) | You do not need a staged pitch |
| The brochure generator | You do not want a print artefact |

### Step 4 — points of genuine coupling

Things that are *not* cleanly separable, so plan for them:

1. **`index.html` must stay one file.** That is the deployment strategy (Vercel,
   no build). Splitting it into CSS/JS files is easy but then you lose the
   "open it from a USB stick" property — and the brochure already shows how far
   the single-file approach stretches.
2. **The `<script>` is one 2,000-line scope.** All state is module-level. Adding
   an IIFE is fine; converting to ES modules is not, without a build step.
3. **The form and the fees are HTML strings.** `ENROLL_FORM_HTML` and
   `buildFees()` write markup directly. If you move to a framework, rewrite those
   two first — everything else is portable.
4. **`tools/brochure` reads the page's global consts** through a headless browser
   dump — `PRICING`, `CALENDARS`, `TERMS`, `OUTLINES`, `PLAN_SCHEDULE`. Rename any
   of those and you must update `tools/brochure/dump.js` too.
5. **The screens are `[hidden]` siblings, not a router library.** Anything that
   assumes `location.pathname` changes will not work; the hash is the whole
   address space.

---

## 14. Known constraints and traps

Each of these cost real debugging time. The fix is recorded, not just the bug.
Fifteen of them, as of this revision.

### 14.1 `!important` is not the fix for a cascade problem

Every time it was tried for layout or cascade reasons it was backed out. Scope the
selector instead.

There are **36** live `!important`s in the file, and they fall into four groups —
only the first two are the pattern to copy:

| Where | Why it is legitimate |
|---|---|
| `@media (prefers-reduced-motion)` (5) | A user preference must beat any animation or background rule. |
| `[hidden]{display:none!important}` (1) | `hidden` is a *state*. Ten components set `display:grid/flex` on children, and any class rule beats the UA `[hidden]` rule — which is how an empty "2nd child" row painted on every receipt. This one global wins on purpose. |
| The app layer's term-card restyle (~24) | `.screen .term-panel …` re-skins a card that still has to lose every page-layer rule that targets the same element. The `!important`s are scoped under `.screen` and exist so the app layer wins *regardless of source order* — the alternative is moving 300 lines of page CSS. |
| `.enroll-submit` (5) and `.statement-foot` (3) | One button that must beat `.btn-primary`; one footnote that must beat the `p` rules it inherits. |

So the rule is: `!important` for **user preferences, `[hidden]`, and a layer
boundary** — nothing else. In particular, do not add one to win an ordinary
specificity fight inside the page layer.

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

The student-work strips are wide banner spreads (4.2:1 and 3.2:1). One conveyor
stretched to a tall panel means a ~3× blow-up. The solution is **three stacked
conveyors at the artwork's own scale**, each starting a third of the cycle later.
On the phone the journey panel drops to two, because three rows of artwork pushed
the syllabus below the fold:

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

### 14.15 Deleting a component leaves its CSS behind — and that CSS lies

When the app shell replaced the long page, ~200 lines of rules for components
that no longer existed stayed in the file: the 4-up detail cards, the info bar,
the wizard footer, `.learn-cols`, `.art-fallback`. They are not harmless. A
styles sheet is read as documentation, so a `[hidden]`-less `.total-bar` reads
as "there is a total bar somewhere" and the next editor builds one.

The check that works is a **live-DOM audit**, not a grep:

```js
// click through every screen, every accordion, every stack, then collect
document.querySelectorAll('*').forEach(el => el.classList.forEach(c => seen.add(c)));
// diff `seen` against the classes the stylesheet mentions
```

Anything in the stylesheet that never appears in that set is dead — with one
caveat: **state classes only exist in some states** (`.is-out`, `.show`,
`.soon`, `.is-open`, `.rc-plan-head`, `.ps-*` inside a receipt). Run the audit
after agreeing those are expected, not before.

### 14.16 The raised tab knob needs clearance at the *other* end

The centre Enrol button rises 19px above the tab bar. Two ways to stop content
colliding with it, and only one works:

- **A fade above the bar** (`::before` with a cream gradient) looks tidy in a
  screenshot and is wrong: it is a 22px scrim that dims whatever is under it. In
  the 1280 frame it sliced the "Request enrollment" row.
- **Bottom padding on the scrolling screen** equal to `var(--tabs) - 18px`, so the
  last block can always be scrolled clear of the knob. Nothing is dimmed, and at
  the top of the scroll the padding is invisible.

If you change `--tabs` or the knob's `top`, the padding follows automatically —
that is why it is written as a `calc()` and not `48px`.

### 14.17 A bezel is a layout decision, not decoration

The app was originally a 460×900 rounded frame floating on a wallpaper. Removing
the frame was not a matter of deleting three CSS lines: the frame's fixed height
**was** the layout. `.phone` was a flex column of `bar / viewport / tabbar` and
`.viewport{flex:1}` only knew how tall "1" was because the parent had an explicit
height. Drop the frame naively and the column collapses to its content height,
the tab bar rises into the middle of the page, and each `.screen` — which is
`position:absolute; inset:0` — has nothing to inset against.

The rule that replaced it:

```css
.app-shell{height:100dvh}      /* the one measurement */
.phone{height:100%}            /* not min-height */
.viewport{flex:1;min-height:0} /* min-height:0 or the child overflows */
```

**`min-height:0` on the flex child is load-bearing.** A flex item's default
`min-height:auto` refuses to shrink below its content, so a long screen would
push the tab bar off the bottom of the window instead of scrolling inside
`.viewport`. If the tab bar ever disappears on a long screen, this is the line.

Two consequences worth keeping:

- **Nothing may grow the document.** If `.app-shell` is 100dvh and the document
  scrolls, the bar and tabs scroll away with it. Test it as
  `document.documentElement.scrollHeight - clientHeight === 0`.
- **Screen-level padding, not element-level margins, absorbs the tab bar.** The
  clearance under the raised Enrol knob lives in `.screen-pad` (§14.16); a margin
  on the last block would collapse through the scroll container.

### 14.18 Duplicate ids silently shadow the copy you are looking at

The plan block exists twice: page 2 of the walkthrough, and the plan block inside
`ENROLL_FORM_HTML`. Both originally carried `id="plan-row"` / `plan-steps` /
`plan-note`. The walkthrough comes first in the document, so **every
`getElementById` in `renderPlans()` resolved to the hidden copy**: tapping a plan
on the Enrol screen repainted a schedule nobody could see, while the visible one
stayed on "Full payment".

Two lessons, both cheap to apply:

1. **Only one copy may own an id.** The walkthrough copy is now id-less and is
   painted by class (`.journey-plan-row`, `.journey-plan-steps`); the Enrol copy
   keeps the ids. `renderPlans()` writes both from one string so they cannot
   disagree.
2. **`getElementById` cannot report a duplicate.** Nothing warns you. Check for
   them mechanically:

   ```bash
   python3 - <<'EOF'
   import re, collections
   ids = re.findall(r'\sid="([^"]+)"', open('index.html').read())
   print({k: v for k, v in collections.Counter(ids).items() if v > 1})
   EOF
   ```

   This file is now at zero duplicates. Keep it there.

The same trap applies to `#pay-summary` and any component that graduates from a
journey page to a screen.

### 14.19 A global find-and-replace can empty a stylesheet without breaking the build

`tools/brochure/style.css` once contained **62 declarations reading `color::;`**
— the value had been replaced with nothing. `color::;` is not a parse error; the
browser simply drops the declaration, so every paragraph fell back to inherited
colour and every dark panel became **black text on a dark ground**. The brochure
built, the page loaded, the file was the right size, and every automated check
passed. Only looking at it caught it.

The rule: **after any scripted edit to a stylesheet, assert no declaration has an
empty value**, and look at the rendered page.

```bash
grep -nE ':[[:space:]]*;' tools/brochure/style.css      # empty values
grep -c 'color::' tools/brochure/style.css               # the specific failure
```

The repair is not a re-replacement: take the file back to the last good commit
and re-apply the *intended* changes one at a time, then diff the minus-side of
the bad commit against the repaired file to prove nothing else moved:

```bash
git show <good>:tools/brochure/style.css > /tmp/style.css   # restore
git diff <good> <bad> -- tools/brochure/style.css | grep '^-' | grep -v '^---'
# every line in that list must either be present again, or be a line you meant
# to change — there should be no third category
```

Then rebuild the artefact (`node tools/brochure/build.js`) so the generated HTML
inherits the fix, and re-shoot the pages that were dark.

### 14.20 Two probes that lied during development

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
| Shell | `app-back`, `bar-title`, `bar-pill`, `stack`, `overlay`, `toast` |
| Screens | `homeTitle`, `termsTitle`, `feesTitle`, `enrollTitle`, `helpTitle` |
| Home | `countdown`, `cd-d`, `cd-h`, `cd-m`, `cd-s`, `count-label`, `count-next` |
| Journey shell | `term1-journey`, `journey-scroll`, `journey-back`, `journey-close`, `rail-fill` |
| Journey page 1 | `term1-outline` |
| Journey page 2 | `plan-row`, `plans`, `plan-steps`, `plan-sched-head`, `plan-note` |
| Enrol screen | `enroll-screen-body`, `pay-summary`, `pay-title`, `pay-lines`, `pay-total-value`, `pay-note`, `journey-enroll`, `back-to-review` |
| Form | `enroll-form`, `f-name`, `f-grade`, `f-mode`, `f-email`, `f-parent`, `f-parent-name`, `f-phone`, `f-notes`, `f-sibling-name`, `f-sibling-grade`, `f-website`, `sibling-fields`, `discounts`, `discount-options`, `enroll-error`, `total-row`, `total-value`, `total-note` |
| Receipt | `enroll-success`, `enroll-summary`, `enroll-receipt`, `enroll-note`, `enroll-ref`, `enroll-mailto`, `rc-student`, `rc-grade`, `rc-mode`, `rc-plan`, `rc-discount`, `rc-sibling`, `rc-sib-row`, `rc-session-list`, `rc-total`, `rc-total-label`, `rc-extra` |
| Modal | `modal`, `modal-head`, `modal-body`, `modal-close`, `modal-title` |
| Notify (Terms 2–4) | `notify-form`, `notify-name`, `notify-phone`, `notify-email`, `notify-error`, `notify-success` |
| Journey exit | `journey-x`, `journey-skip` |
| Term cross-link | `cross-enroll`, `soon-jump` |
| Contact card | `contact-card__tel`, `contact-card__pill`, `contact-card__who`, `contact-card__addr` |
| Term schedule table | `term-table` (rows carry `data-term`) |
| Contact | `bar-pill`, `.app-bar__logo-link`, `.app-bar__fb` |

## Appendix B — function index

| Group | Functions |
|---|---|
| Calendar | `iso`, `parseISO`, `termCalendar`, `planDates`, `prettyDate` |
| Money | `pesoLite`, `earlyBirdState`, `computeTotal`, `renderPlans`, `renderPaySummary` |
| Content | `outlineBlock`, `termDatesBlock`, `showTerm`, `renderTerm1Outline`, `buildFees`, `wireFees`, `buildHelp` |
| Router | `show`, `setBar` |
| Stack | `openStack`, `parkStack`, `closeStack` |
| Journey | `journeyPage`, `openJourney`, `closeJourney` |
| Schedule table | `buildTermTable` (renders `#term-table` from `CALENDARS`) |
| Modal | `openModal`, `closeModal` |
| Discounts | `toggleSiblingFields`, `updateTotal`, `renderDiscounts` |
| Enroll | `mountEnrollment`, `wireEnrollment` |
| Submission | `newRequestId`, `privacyConsentMarkup`, `refreshSubmissionGates`, `loadSubmissionConfig`, `submitForm` |
| Feedback | `toast` |
| Countdown | `classStart`, `dayStart`, `firstSession`, `nextCountdown`, `paintCountdown`, `tick` |

---

## Document control

| | |
|---|---|
| **Describes** | The phone-shell UI and current secure-intake override; exact line counts intentionally omitted because embedded assets make them unstable |
| **Updated** | 2026-11-27 |
| **Scope** | The ad, overlays, data model, submission contract, and brochure generator |
| **Operational setup** | `README.md`, `DEPLOY.md`, `PRIVATE-SETUP.md`, and `apps-script/README.md` |
| **Verification** | Run `npm test` and `npm run test:browser`; re-render the brochure after brochure-source changes. |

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
