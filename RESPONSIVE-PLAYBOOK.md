# Responsive Layout Playbook

**Everything learned building the CSDA Homeschool ADS app — reusable across other projects.**

Source: `courseregistrationcsda-design/homeschoolads`, commits `e6b020d` → `62f09bd`
(PRs #5–#10, 2026‑12‑09). Every number in this document was read out of the
shipped stylesheet or the git history, not reconstructed from memory.

---

## Table of contents

1. [The one-page summary](#1-the-one-page-summary)
2. [Screen-size breakpoint map](#2-screen-size-breakpoint-map)
3. [The shell: how it is built](#3-the-shell-how-it-is-built)
4. [Design tokens](#4-design-tokens)
5. [The big lesson: specificity is the recurring killer](#5-the-big-lesson-specificity-is-the-recurring-killer)
6. [Recipe: equal-height two-column media + copy](#6-recipe-equal-height-two-column-media--copy)
7. [Recipe: responsive shell (phone column → rail + content)](#7-recipe-responsive-shell-phone-column--rail--content)
8. [Recipe: photo that never overlaps text](#8-recipe-photo-that-never-overlaps-text)
9. [Recipe: stretching a CSS marquee without distorting the art](#9-recipe-stretching-a-css-marquee-without-distorting-the-art)
10. [Recipe: footer that sits at the bottom](#10-recipe-footer-that-sits-at-the-bottom)
11. [Recipe: overlays, modals, toasts on a rail layout](#11-recipe-overlays-modals-toasts-on-a-rail-layout)
12. [Short-viewport and landscape handling](#12-short-viewport-and-landscape-handling)
13. [Why each breakpoint is where it is](#13-why-each-breakpoint-is-where-it-is)
14. [Testing without a browser](#14-testing-without-a-browser)
15. [Copy-paste starters](#15-copy-paste-starters)
16. [Mistakes made today, and the rule that prevents each](#16-mistakes-made-today-and-the-rule-that-prevents-each)
17. [Checklist before shipping a responsive change](#17-checklist-before-shipping-a-responsive-change)

---

## 1. The one-page summary

If you read only one section, read this.

| Decision | Value | Why |
|---|---|---|
| Mobile-first shell | `max-width:480px`, `100dvh`, each screen scrolls internally | Fixed-height app shell, not a document |
| Primary gate | `(min-width:820px) and (min-height:560px)` | Width alone is not enough — see §13 |
| Content measure | `1080px` centred, `28px` gutters | Past ~1080 the line length gets uncomfortable |
| Navigation rail | `216px` fixed left column above the gate | Thumb bar → rail |
| Two-column pitch | `≥1100px` only | At 820 the copy column is 260px and the button clips |
| Two-column term page | `≥940px` only | At 820 the copy would be 256px |
| **Any** media stretching | `height:100%` on wrapper, `position:absolute` image, `object-fit:cover` | An in-flow image feeds its height back into the row |
| **Any** time a box goes on a ratio | pair it with a stacked `aspect-ratio` guard | `height:100%` under an auto-height parent collapses |
| Clipping | `overflow:hidden` on the media wrapper **only** | Clipping focus rings is an accessibility bug |
| Cap on a media box | **never** combine `max-height` + `aspect-ratio` + auto height | That trio sizes width from height — the overlap bug |

---

## 2. Screen-size breakpoint map

All 29 `@media` blocks (23 distinct conditions) in the shipped stylesheet.
`min-h` = `min-height`, `max-h` = `max-height`. Counted from the shipped
`index.html`, not estimated.

### Width-only gates

| Query | What it does |
|---|---|
| `max-width:359px` | Hide the contact-card "who" label on the tiniest phones |
| `max-width:360px` | `--pad:13px`; shrink hero tag, count card, stat numerals |
| `max-width:520px` | `.plan-block .plan-row` → single column (3 occurrences) |
| `max-width:560px` | Two blocks of layout trims |
| `max-width:620px` | Journey top bar compresses, marquee → 2 rows, fee/perk grids → 1 col, actions stack |
| `max-width:700px` | Hero and section trims |
| `max-width:819px` | **Phone shaping** — journey is a full-screen overlay, shell padding collapses. This is the fence for everything phone-specific |
| `min-width:560px` and `max-width:819px` | Tablet portrait tweak: `--pad:22px`, `screen-pad` max `640px`, stat grid 2‑up |
| `min-width:820px` and `min-height:560px` | **THE MAIN DESKTOP BLOCK** — rail, grid shell, content column |
| `max-width:900px` | Term page stacks; art `max-width:460px`, `aspect-ratio:3/2` |
| `min-width:940px` | Term page → two columns, equal height |
| `min-width:1100px` | Home pitch → two columns; term cards → four across |

### Height and orientation gates

| Query | What it does |
|---|---|
| `max-height:700px` | `.phone .hero` → `max-height:14vh`, count card tightens |
| `max-height:680px` | `.hero` → `max-height:26vh`, `aspect-ratio:auto` |
| `max-height:560px` and `orientation:landscape` | Hero `min-height:120px`, tighten padding |
| `max-height:560px` and `orientation:landscape` and `min-width:820px` | Release `.pitch-media` height when a split row is short |
| `max-width:640px` and `orientation:portrait` and `hover:none` | Touch-only portrait tweaks |

### Preference gates

| Query | What it does |
|---|---|
| `prefers-reduced-motion:reduce` (3 blocks) | Kill animations and transforms |

### The effective device ladder

```
  0 – 359     tiny phone
360 – 519     small phone          --pad 13–16px, tab bar at the bottom
520 – 559     large phone
560 – 819     phone landscape / tablet portrait   --pad 22px, 640px measure
        ↑ below this line: TAB BAR
─────────────────────────────────────────────────────────────────────
820+ and ≥560 tall   →  RAIL 216px + content 1080px
  820 – 939   term page stacks under the rail
  940 – 1099  term page two columns
 1100+        home pitch two columns, terms 4-across
        ↑ below 560 tall: stays a phone layout even at 1024 wide
```

---

## 3. The shell: how it is built

The app is a **fixed-height shell with internal scroll**, not a scrolling
document. That single decision drives almost every other rule.

```css
/* phone */
body        { min-height:100vh; overflow-x:hidden; }
.phone      { width:100%; max-width:480px; height:100%;
              display:flex; flex-direction:column;
              overflow:hidden; isolation:isolate; }
.viewport   { position:relative; flex:1 1 auto; min-height:0; }
.screen     { position:absolute; inset:0; overflow-y:auto;
              overscroll-behavior:contain; -webkit-overflow-scrolling:touch; }
.screen-pad { padding:14px var(--pad) calc(var(--tabs) - 18px + env(safe-area-inset-bottom)); }
```

```css
/* ≥820px wide AND ≥560px tall */
.app-shell  { justify-content:stretch; }
.phone      { display:grid;
              grid-template-columns:var(--rail) minmax(0,1fr);
              grid-template-rows:auto minmax(0,1fr);
              grid-template-areas:"rail bar" "rail main";
              max-width:none; }
.app-bar    { grid-area:bar; height:56px; padding:0 var(--pad); }
.viewport   { grid-area:main; }
.tabbar     { grid-area:rail; display:flex; flex-direction:column;
              height:auto; overflow-y:auto;
              border-right:1px solid var(--line); }
```

**Three things worth stealing:**

1. `min-height:0` on `.viewport` — flex children default to `min-height:auto`,
   which refuses to shrink, so the inner scroller grows past the shell.
2. `grid-template-rows: auto minmax(0,1fr)` — `auto` for the bar, `1fr` **with
   a 0 minimum** for the body. Using plain `1fr` re-introduces the overflow.
3. `isolation:isolate` on the shell so z-indexes stay local.

---

## 4. Design tokens

Tokens are declared in `:root` and **redeclared inside the 820px gate**. That is
the cheapest way to re-scale a whole layout — override the token, not 40 rules.

| Token | Phone | ≥820px | Meaning |
|---|---|---|---|
| `--pad` | 16px (13px ≤360) | 28px | the one horizontal gutter |
| `--rail` | — | 216px | nav column |
| `--content` | — | 1080px | content measure |
| `--maxw` | 480px | — | phone column cap |
| `--bar` | 60px | 56px | app bar height |
| `--tabs` | 66px | — | tab bar height + safe-area |
| `--r` | 16px | 16px | corner radius |
| `--fs-xs` | 11px | 12px | |
| `--fs-sm` | 12px | 13px | |
| `--fs-base` | 13.5px | 14.5px | |
| `--fs-md` | 15px | 16px | |
| `--fs-lg` | 18px | 20px | |
| `--fs-xl` | 22px | 26px | |
| `--fs-2xl` | 30px | — | |

**19 `clamp()` calls** do the fluid work in between:

```css
gap:clamp(24px,3vw,40px)          /* grid gap, home pitch */
gap:clamp(24px,3vw,44px)          /* grid gap, term page */
gap:clamp(20px,2.4vw,32px)        /* grid gap, stacked */
gap:clamp(30px,3.4vw,46px)        /* home grid row gap */
padding:clamp(24px,2.6vw,36px)    /* journey shell */
padding:clamp(20px,2.6vw,32px)    /* shell, base */
padding:clamp(22px,3vw,40px) clamp(20px,4vw,48px) clamp(32px,4vw,56px)  /* journey scroll */
padding:clamp(18px,3vw,36px) clamp(14px,4vw,40px) clamp(28px,4vw,48px)  /* screen pad */
font-size:clamp(26px,3.4vw,38px)  /* display heading */
font-size:clamp(28px,8.8vw,36px)  /* hero title (phone) */
font-size:clamp(26px,7.8vw,32px)
font-size:clamp(22px,6.4vw,27px)
font-size:clamp(20px,6.6vw,26px)
```

> **Note for reuse.** Mixed units here, worth knowing before copying:
>
> | Unit | Usage | Verdict |
> |---|---|---|
> | `px` | the bulk of type, padding, radii | predictable; the token layer absorbs it |
> | `vw` | 22 distinct values, all inside `clamp()` bounds | ✅ correct use — fluid *between* fixed limits |
> | `rem` | a handful of one-off values (`1rem`, `1.16rem`, `32rem`, `.86rem`) | ⚠️ not a systematic scale |
> | `dvh` | `100dvh` on the shell (2 places) | ✅ correct for a fixed-height app shell |
>
> **For a new project:** prefer `rem` for type so OS / in-app text zoom works,
> and keep `vw` **inside** `clamp()` — never as a bare size. `100dvh` (not
> `100vh`) is right for a shell that must not be pushed off-screen by mobile
> browser chrome.

### z-index ladder (audit this in any layered app)

```
  900  .splash
  210  .toast
  200  .overlay
   90  .journey-view (phone: above the tab bar)
   80  .tabbar
   70  .phone .overlay
   60  .phone .toast
   40  .stack  /  .journey-view (wide)
   30  .app-bar
    5  modal close, journey close
    1–6 inside cards
```

Rule: **every overlay/panel is above 30 and below 900, and each has exactly one
home.** If two layers fight, the higher-specificity one wins silently — see §5.

---

## 5. The big lesson: specificity is the recurring killer

Four separate bugs today had the **same shape**: the correct rule existed in the
stylesheet, lost the cascade, and lost it silently. Nothing errors. The CSS
"looks right".

| Bug | Rule that was supposed to win | Rule that actually won |
|---|---|---|
| Hero photo over the heading | `.hero{max-height:none}` (0,1,0) | `.phone .hero{max-height:20vh}` (0,2,0) |
| Modal dim over the rail | `.overlay{left:var(--rail)}` (0,1,0) | `.phone .overlay{left:0}` (0,2,0) |
| Phone journey on desktop | wide `.journey-view` padding | `.journey-scroll{padding:0!important}` |
| Equal-height not applying | `.page-grid{align-items:stretch}` (0,1,0) | same selector, earlier in the sheet |

### The four rules that follow

1. **State the override at equal or higher specificity, later in the sheet.**
   `.phone .overlay{left:0}` must be countered by `.phone .overlay{left:216px}`,
   not by `.overlay{left:216px}`.
2. **A guard must out-specify what it guards.** The stacked pitch guard uses
   `(0,3,0)` — `.home-col--pitch > .pitch-media > .hero` — specifically because
   the rules it has to beat are `(0,2,0)`.
3. **Source order decides same-specificity ties.** Two rules at `(0,1,0)`: the
   later one wins. Reordering a stylesheet can change the layout.
4. **`!important` outranks specificity entirely.** Never reason about
   specificity alone; audit importance first. (This bit me — my test harness
   ignored `!important` and blessed a capped box.) The sheet contains
   `!important` on `.page-grid{display:grid!important}`, `.art-loop{height:100%!important}`
   and `.journey-scroll{padding:0!important}` — exactly the rules that broke the
   term page on desktop (§16, mistake 2).

### How to find the real winner fast

Extract the stylesheet, flatten it keeping each rule's media condition, then:

```js
score = important ? 1_000_000 : 0
      + ids*10000 + classes*100 + tags
win  = max by (score, then source index)   // later index wins ties
```

Do **not** approximate this by eye. Every one of the four bugs above was found
by resolving the cascade mechanically.

---

## 6. Recipe: equal-height two-column media + copy

**Goal:** picture column stretches to exactly the copy column's height — from
the eyebrow's top edge to the last button's bottom edge.

### The failure this prevents

```css
/* BROKEN */
.row   { display:grid; grid-template-columns:1fr 1.05fr; align-items:start; }
.frame { aspect-ratio:16/9; }            /* no height */
.frame > img { width:100%; height:100%; }
```

Result: a **480×270** box beside a **~400px** copy column at 1100px. The picture
"stops halfway down".

### The working pattern

```css
/* 1 · the row shares one height */
.row {
  display: grid;
  grid-template-columns: minmax(0,1fr) minmax(0,1.05fr);
  gap: clamp(24px,3vw,44px);
  align-items: stretch;          /* not start, not center */
}

/* 2 · every holder passes the height through, inventing nothing */
.holder {
  min-width: 0; max-width: 100%;
  height: 100%;
  overflow: hidden;              /* the ONLY place clipping belongs */
  box-sizing: border-box;
}

/* 3 · the clipping box carries no size of its own */
.frame {
  margin: 0;
  width: 100%; max-width: 100%;
  height: 100%;
  min-height: 0;
  max-height: none;              /* no 34vh, no 270px */
  aspect-ratio: unset;           /* no ratio lock */
  overflow: hidden;
  position: relative;            /* so the image can be absolute */
  border-radius: var(--r);
}

/* 4 · the image fills the frame and keeps its proportions */
.frame > img {
  position: absolute; inset: 0;
  width: 100%; height: 100%;
  max-width: 100%;
  object-fit: cover;
  object-position: center;
  display: block;
  border-radius: inherit;
}
```

### Why the image must be `position:absolute`

This is the part that is easy to get wrong and impossible to see.

An in-flow `<img>` with `height:100%` still contributes its **intrinsic height**
to the row's sizing. The row can then never agree with the copy column: the
image wants to be 270px tall, the copy is ~400px, and one of them wins. Taking
the image out of flow (`position:absolute; inset:0`) makes the frame's height
come purely from the row. **Stretch the frame, not the pixels.**

### The mandatory stacked guard

`height:100%` under an auto-height parent resolves to `auto` — the box
collapses. Every wide `height:100%` needs a paired guard:

```css
@media (max-width: 1099px) {          /* or whatever the split gate is */
  .row > .holder > .frame {
    height: auto;
    aspect-ratio: 16/10;              /* ~16:10 keeps the picture alive */
    position: relative;
  }
  .row > .holder > .frame > img {
    position: absolute; inset: 0;
    width: 100%; height: 100%;
    object-fit: cover;
  }
  .row > .holder { height: auto; }    /* holder stops claiming 100% of a row it no longer fills */
}
```

**Two traps in that guard:**

- It must be the **last** block in the sheet and at **higher specificity** than
  the filling rules, or it loses (§5).
- It must **not** be nested inside a media query that excludes phones. See §16,
  mistake 4 — I had this guard inside `(min-width:820px)`, making it dead code
  for every phone it existed to protect.

### Exceptions: repeated classes

If `.hero` is used twice (a phone mock-up and the real hero), a bare `.hero`
rule hits both. Scope the guard: `.home-col--pitch > .pitch-media > .hero`.
When testing, `document.querySelector('.hero')` returns the **first** one — the
mock-up. Always scope test selectors too.

---

## 7. Recipe: responsive shell (phone column → rail + content)

```css
/* ---------- phone: a capped column, tab bar at the bottom ---------- */
.phone {
  width:100%; max-width:480px; height:100%;
  display:flex; flex-direction:column;
  overflow:hidden; isolation:isolate;
}

/* ---------- ≥820 wide AND ≥560 tall: rail + content ---------- */
@media (min-width:820px) and (min-height:560px) {
  .app-shell { justify-content:stretch; }

  .phone {
    display:grid;
    grid-template-columns:var(--rail) minmax(0,1fr);
    grid-template-rows:auto minmax(0,1fr);
    grid-template-areas:"rail bar" "rail main";
    max-width:none;
  }
  .app-bar  { grid-area:bar;  height:56px; padding:0 var(--pad); }
  .viewport { grid-area:main; }

  .tabbar {
    grid-area:rail;
    display:flex; flex-direction:column;
    height:auto;                 /* not 100dvh, not fixed */
    overflow-y:auto;
    border-right:1px solid var(--line);
    border-top:none;
  }
  .tab    { flex-direction:row; justify-content:flex-start;
            gap:12px; padding:11px 22px; min-height:46px; }
  .tab.is-active { box-shadow: inset 3px 0 0 var(--berry); }
  .tab--link { margin-top:auto; }   /* chat pinned to the foot */

  .screen-pad {
    max-width:var(--content);
    margin-inline:auto;
    padding:32px var(--pad) 48px;
  }
}
```

### Reorder without duplicating markup: `display:contents`

The phone layout is `hero, heading, date, copy, tags, countdown, CTA` — one
column. Desktop wants two. Instead of duplicating HTML, the wrappers vanish on
phones:

```css
@media (min-width:820px) and (min-height:560px) {
  .pitch-media, .pitch-copy { display:contents; }   /* phone: no wrapper */
  .home-col--pitch > .pitch-media { display:block; } /* wide: wrapper is real */
}
```

`display:contents` makes the wrapper transparent to layout, so source order is
preserved and the DOM stays one copy. **Verify the reading order in the DOM, not
visually** — `display:contents` has a chequered accessibility history in older
browsers, so keep the source order logical.

---

## 8. Recipe: photo that never overlaps text

The rule: **a box must never get its width from a height cap.**

```css
/* BROKEN — this trio sizes width from viewport height */
.hero {
  max-height: 20vh;
  aspect-ratio: 16/9;
  height: auto;
}
/* width = 20vh * 16/9  →  a wide, tall box that escapes its column */
```

A capped box that also has a ratio and an auto height computes its **width** from
the cap. The picture is then sized by the viewport's *height*, not by its grid
track, and spills into the neighbour.

```css
/* CORRECT */
.hero {
  margin: 0;
  width: 100%; max-width: 100%;
  height: auto;              /* the ratio sets it */
  max-height: none;          /* no cap, at any specificity */
  aspect-ratio: 16/9;
  overflow: hidden;
  position: static;          /* stays in flow, sized by the layout engine */
}
.hero-photo {
  display: block;
  width: 100%; height: 100%;
  object-fit: cover;
  object-position: center;
}
```

**Prefer a real `<img>` over a `background-image`.** An `<img>` has intrinsic
dimensions the layout engine accounts for; a background on an `inset:0` layer
contributes nothing to the box it fills, so the box can collapse or overflow
with no signal.

**Never put `overflow:hidden` on the copy column** — it clips button focus
rings, which is an accessibility failure. Clip the media wrapper only.

---

## 9. Recipe: stretching a CSS marquee without distorting the art

The term page's artwork is not an `<img>` — it is three `.track` rows of
`<span>`s painted with `background-image`. Stretching the *frame* must not
stretch the *art*.

### The structure that makes it work

```css
.frame  { display:flex; flex-direction:column; height:100%; min-height:0;
          max-height:none; aspect-ratio:auto; overflow:hidden; }
.loop   { flex:1 1 auto; height:100%; min-height:0; }   /* owns every spare pixel */
.track  { display:flex; height:100%; width:max-content; }
.track span {
  flex:0 0 auto; height:100%;
  aspect-ratio:1410/337;              /* the tile's OWN ratio */
  background-size:100% 100%;          /* correct — see below */
  background-repeat:no-repeat;
}
```

**Why `100% 100%` is safe here:** the tile has its own `aspect-ratio` and takes
its height from the track (`height:100%`). Change the track height and the
tile's *width* changes in lock-step. The picture scales proportionally — it can
never be squashed — and the background fills its own tile exactly.

**The override that looks safer and is wrong:**

```css
/* WRONG — sizes the picture by height alone */
.track span { background-size:auto 100%; background-repeat:repeat-x; }
```

This ignores the tile ratio. Whenever the declared ratio does not exactly match
the artwork file, the row repeats and shows a **visible tile seam**. If you find
yourself adding `repeat-x` to fix stretching, the real bug is the missing
`aspect-ratio` on the tile.

> Generalised: to protect a background image's proportions, give its **element**
> a ratio and let `background-size:100% 100%` fill it. Never try to protect it
> with `background-size:auto`.

---

## 10. Recipe: footer that sits at the bottom

A footer after the content parks itself mid-screen on a tall window.

```css
.screen[data-screen="home"]                { display:flex; flex-direction:column; }
.screen[data-screen="home"] .screen-pad    { display:flex; flex-direction:column;
                                             flex:1 1 auto; min-height:100%; }
.screen[data-screen="home"] footer         { margin-top:auto;   /* eats the leftover */
                                             width:100%; max-width:none;
                                             padding-top:22px; }
.screen[data-screen="home"] #home-grid     { flex:0 0 auto; margin-bottom:34px; }
```

`margin-top:auto` in a flex column is correct at **every** height, unlike a
fixed offset. Note `min-height:100%` on the inner pad — without it the flex
chain has no height to distribute.

---

## 11. Recipe: overlays, modals, toasts on a rail layout

Anything anchored to the phone frame's edges must be re-anchored past the rail.

```css
@media (min-width:820px) and (min-height:560px) {
  .phone .overlay, .overlay { left:var(--rail); right:0; top:0; bottom:0; }
  .phone .stack             { position:absolute;
                              left:var(--rail); right:0; top:0; bottom:0; }
  .journey-view             { left:var(--rail); right:0; top:0; bottom:0; }
  .phone .toast, .toast     { position:fixed;
                              left:calc(50% + var(--rail) / 2);  /* centre the content column */
                              bottom:28px;
                              max-width:min(560px, calc(100% - var(--rail) - 2 * var(--pad))); }
}
```

**Three details:**

- `left:calc(50% + var(--rail)/2)` centres within the content column, not the
  window. `50% + half the rail` moves the centre right by exactly the rail.
- The journey view is a **sibling of the shell** (it must out-rank the tab bar
  at `z-index:90` on a phone), so `inset:0` is the whole window and nothing
  inside the shell can paint over it. It must be offset by the rail explicitly.
- These declarations must match the specificity that set them on the phone —
  `.phone .overlay` (0,2,0), not `.overlay` (0,1,0).

---

## 12. Short-viewport and landscape handling

Width alone is not enough. This is a **fixed-height shell** (`100dvh`, no
document scroll), so widening a short window produces a shallow band.

```css
/* width alone is not a device */
@media (min-width:820px) and (min-height:560px) { /* rail layout */ }

/* a 900×400 landscape phone and a 900×1200 tablet share width and nothing else */
@media (max-height:560px) and (orientation:landscape) {
  .hero { max-height:26vh; aspect-ratio:auto; min-height:120px; }
  .screen-pad { padding-top:10px; }
}

/* a split row that is only ~500px tall cannot honour height:100% */
@media (max-height:560px) and (orientation:landscape) and (min-width:820px) {
  .pitch-media { height:auto; }
}

@media (max-height:680px) { .hero { max-height:26vh; aspect-ratio:auto; } }
@media (max-height:700px) { .phone .hero { max-height:14vh; } }
```

**The consistency rule:** whenever a height cap or ratio reappears, the box
above it must **stop claiming `height:100%`**. Otherwise a holder promises a
height the frame no longer fills. I shipped a bug of exactly this shape today
and closed it with the last query above.

Use `env(safe-area-inset-bottom, 0px)` on any fixed bottom furniture:

```css
.screen-pad { padding-bottom: calc(var(--tabs) - 18px + env(safe-area-inset-bottom, 0px)); }
.tabbar     { padding-bottom: env(safe-area-inset-bottom, 0px); }
```

---

## 13. Why each breakpoint is where it is

Breakpoints were chosen from **arithmetic on the available measure**, not from
device names. Steal the method.

| Gate | Available width | Per column | Verdict |
|---|---|---|---|
| 820px | **548px** after the rail | copy **260px** | ❌ two-column pitch — 4-line wrap, CTA clipped |
| 820px | **548px** after the rail | **256px** copy | ❌ two-column term page |
| 820px | **548px** after the rail | **125px** per card | ❌ term cards 4-across |
| 940px | **668px** after the rail | **~321px** copy | ✅ term page two columns |
| 1100px | **828px** after the rail | **~400px** copy | ✅ home pitch two columns |
| 1100px | **828px** after the rail | **195px** per card | ✅ terms 4-across |
| 1080px+ measure | — | ~100 chars/line at 14.5px | ❌ stop widening; cap the column |

**Method:** `available = viewport − rail − 2 × pad`. Divide by the column count
and add the gap. Then ask whether the longest real line of copy fits in three
lines at that width. If not, move the gate. Document the rejected layouts —
they stop the next person re-trying them.

Rejected layouts, recorded so they are not attempted again:

- 2×2 term grid at 820px — cards too narrow for the titles.
- 4-across terms at 820px — 125px per card, narrower than the phone card it
  replaced.
- Two-column pitch at 820px — copy 260px, button clipped.

---

## 14. Testing without a browser

No browser engine was available, so the layout was verified by resolving the
cascade in Node + jsdom and modelling the boxes arithmetically. This found bugs
a screenshot would not have, and it runs in ~1s.

### The four harness bugs worth memorising

These are subtle, they all produce **false confidence**, and every one of them
bit me today:

1. **Grouped selectors must be scored per matched selector.**
   `.a, .b, .c` scores the selector in the list that *matches*, not the whole
   string. Scoring the whole string makes `.a, .b, .c` look stronger than
   `.a .b`, and a deliberately injected bug passes.
2. **Nested `@media` conditions stack, they do not replace.**
   ```js
   // WRONG — drops the outer condition
   if (head.startsWith('@media')) walk(body, head);
   // RIGHT
   if (head.startsWith('@media')) {
     const q = head.replace(/^@media\s*/, '');
     walk(body, media ? media + ' and ' + q : q);
   }
   ```
   Overwriting loses `(min-height:560px)` on an inner rule and the modelled
   cascade resolves to the wrong value.
3. **Strip comments from rule bodies before extracting properties.**
   A regex anchored at `^` or `;` is blind to a declaration that follows `*/`.
   A comment directly above `align-items:stretch` made that declaration
   invisible, and the test reported `start`.
4. **Model `!important`.**
   `!important` outranks specificity entirely. Ignoring it lets a capped box
   pass. Take the last declaration when a body repeats a property.

### Also

- Scope selectors to the element under test — `.hero` and `.page-grid` each
  appeared twice, and `querySelector` returns the first.
- **Validate the harness by re-injecting the bug.** A test that has never failed
  is not evidence. Today's negative test produced 30+ named failures including
  the *width-drawn-from-height* symptom, then went green on restore.

### Viewport matrix to test

Ten viewports cover the whole ladder:

```
393×852    iPhone              768×1024   small tablet
430×932    large phone         820×1180   iPad portrait  ← rail appears
1024×768   iPad landscape      1366×768   laptop         ← term two-col
1440×900   laptop              1920×1080  desktop
2560×1440  ultrawide           3840×2160  4K
```

Plus the awkward ones: `1366×500` and `1024×500` (short landscape).

### The suites in this project

| Suite | Checks | Covers |
|---|---|---|
| `responsive-audit` | 18 | every phone-shaping rule is fenced or restated |
| `layout-sim` | 138 | cascade resolved per viewport, boxes modelled |
| `hero-overlap` | 174 | hero/art boxes, equal height, no caps |
| `padding-sweep` | 10 | every block of copy has a padded ancestor |
| **`npm run check-ui`** | **340** | all of the above |

---

## 15. Copy-paste starters

### A · Equal-height split (media + copy), starting from scratch

```css
.split {
  display: grid;
  grid-template-columns: minmax(0,1fr) minmax(0,1fr);
  gap: clamp(24px,3vw,40px);
  align-items: stretch;
}

.split__media {
  min-width: 0; max-width: 100%;
  height: 100%;
  overflow: hidden;
  box-sizing: border-box;
}

.split__frame {
  margin: 0; width: 100%; max-width: 100%;
  height: 100%; min-height: 0; max-height: none;
  aspect-ratio: unset;
  overflow: hidden;
  position: relative;
  border-radius: 16px;
}

.split__frame > img {
  position: absolute; inset: 0;
  display: block;
  width: 100%; height: 100%; max-width: 100%;
  object-fit: cover; object-position: center;
  border-radius: inherit;
}

.split__copy {
  display: flex; flex-direction: column;   /* so a button can be pushed to the end */
  min-width: 0; max-width: 100%;
}
.split__copy > * { width: 100%; max-width: 100%; min-width: 0; }

/* guard: stacked, the frame must invent a height */
@media (max-width: 1099px) {
  .split__media { height: auto; }
  .split__frame { height: auto; aspect-ratio: 16/10; position: relative; }
  .split__frame > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
}
```

### B · Rail shell

```css
:root { --rail:216px; --content:1080px; --pad:28px; }

.shell { height:100dvh; display:flex; justify-content:center; }

@media (min-width:820px) and (min-height:560px) {
  .shell { justify-content:stretch; }
  .shell__inner {
    display:grid;
    grid-template-columns:var(--rail) minmax(0,1fr);
    grid-template-rows:auto minmax(0,1fr);
    grid-template-areas:"rail bar" "rail main";
    width:100%;
  }
  .shell__bar     { grid-area:bar;  height:56px; padding:0 var(--pad); }
  .shell__main    { grid-area:main; position:relative; min-height:0; }
  .shell__rail    { grid-area:rail; display:flex; flex-direction:column;
                    height:auto; overflow-y:auto;
                    border-right:1px solid #e8e6df; }
  .shell__content { max-width:var(--content); margin-inline:auto;
                    padding:32px var(--pad) 48px; box-sizing:border-box; }
  .overlay, .toast { left:var(--rail); }
}
```

### C · Bottom-anchored footer inside a fixed shell

```css
.screen      { position:absolute; inset:0; overflow-y:auto; }
.screen__pad { display:flex; flex-direction:column; flex:1 1 auto; min-height:100%; }
.screen__body{ flex:0 0 auto; }
.screen__foot{ margin-top:auto; width:100%; padding-top:22px; }
```

### D · Ratio guard for any height:100% box

```css
/* wide: fill the row */
@media (min-width: 1100px) {
  .frame { height:100%; aspect-ratio:unset; }
}

/* narrow: invent a height, and stop the holder promising one */
@media (max-width: 1099px) {
  .frame  { height:auto; aspect-ratio:16/10; }
  .holder { height:auto; }
}

/* short: a cap reappeared, so release the holder again */
@media (max-height:560px) and (orientation:landscape) and (min-width:820px) {
  .holder { height:auto; }
}
```

---

## 16. Mistakes made today, and the rule that prevents each

| # | Mistake | Symptom | Rule |
|---|---|---|---|
| 1 | Left the work uncommitted | User reported the bug from `origin/main`; the fix was in a working tree | Ship, then verify the **deployed** bytes |
| 2 | Guard nested in the wrong media block | Stacked guard sat inside `min-width:820px` — dead code on every phone | A guard must be reachable by the viewports it protects |
| 3 | `background-size:auto 100%` + `repeat-x` on a ratio'd tile | Tile seam; ratio ignored | Give the **element** a ratio; let `100% 100%` fill it |
| 4 | Test harness ignored `!important` | A capped box passed | Model importance as the top cascade tier |
| 5 | Harness overwrote nested `@media` | Modelled the wrong winner | Nesting **stacks** conditions |
| 6 | Harness blind to comments | Declaration after `*/` invisible | Strip comments before extracting |
| 7 | `querySelector('.hero')` on a duplicated class | Measured the phone mock-up | Scope to the element under test |
| 8 | `.pitch-media` kept `height:100%` where the hero regained a ratio | Holder promised a height the frame did not fill | When a ratio returns, release `height:100%` above it |
| 9 | Trusted a green test that had never failed | — | Re-inject the bug; the test must fail |

---

## 17. Checklist before shipping a responsive change

Copy this into the PR description.

- [ ] **Cascade audited mechanically** — no rule relies on beating a more
      specific one.
- [ ] **No new `max-height` + `aspect-ratio` + `auto height`** combination
      anywhere (width-from-height bug).
- [ ] Every new `height:100%` has a **stacked `aspect-ratio` guard**, and the
      guard is reachable at those widths.
- [ ] Every place a cap or ratio **returns**, the holder above it stops claiming
      `height:100%`.
- [ ] Media boxes: **frame stretches, pixels don't** — `object-fit:cover` only.
- [ ] `overflow:hidden` on **media wrappers only**, never on copy columns.
- [ ] Tested at **all ten viewports** plus short landscape (`1366×500`).
- [ ] **Negative test**: re-inject the original bug, confirm the suite fails,
      restore, confirm green.
- [ ] Full suite green: `npm run check-ui` (340 checks).
- [ ] Shipped, then **verified against the deployed commit**, not the local file.

---

## Appendix · Commit log (2026‑12‑09)

| Commit | Title | Effect |
|---|---|---|
| `e6b020d` | Six interface changes | Centred logo bar, swipeable terms, direct brochure link |
| `3a9cc17` | Adapt the shell for tablets, laptops, desktops | Width+height gate, rail, 1080px content column |
| `9169f39` | Fix wide-screen overlaps | Fenced phone shaping to `max-width:819px` |
| `1ccbed1` | Fix the landing page on large screens | Overlay/toast past the rail, footer at the bottom, terms as a grid |
| `6b1fa13` | Hero structurally incapable of overlapping | Killed the `20vh` cap that sized width from height |
| `62f09bd` | Equal-height media columns | `height:100%` chain, absolute image, guarded stacked ratio |

**Shipped baseline:** `main` = `2a23058`, production deployment
`dpl_EBUHpvHVdA7zNtDgZZrR8gbfaxQB` READY / PROMOTED.
