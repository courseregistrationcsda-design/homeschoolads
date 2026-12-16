# Mobile → Tablet → Desktop: How the Relayout Was Solved

**A complete record of converting a phone-only app into a responsive
mobile / tablet / desktop application — the navigation, the shell, the grids,
the overlays, and every bug that had to be killed on the way.**

Project: CSDA Homeschool ADS · `index.html`
Commits: `3a9cc17` → `62f09bd` · PRs #6–#10 · shipped `main` = `2a23058`

> Companion document: **`RESPONSIVE-PLAYBOOK.md`** holds the reusable rules and
> the generalised recipes. *This* document is the specific fix story: what was
> broken, what was changed, and the exact CSS that shipped.

---

## Contents

1. [The starting point](#1-the-starting-point)
2. [The target: what was actually built](#2-the-target-what-was-actually-built)
3. [Phase 1 — Finding the gate](#3-phase-1--finding-the-gate)
4. [Phase 2 — The shell becomes a grid](#4-phase-2--the-shell-becomes-a-grid)
5. [The bottom tab bar → the left sidebar](#5-the-bottom-tab-bar--the-left-sidebar)
6. [Phase 3 — Content reflow: how each screen relaid out](#6-phase-3--content-reflow-how-each-screen-relaid-out)
7. [Phase 4 — Overlays, modals, toasts, journey, stack](#7-phase-4--overlays-modals-toasts-journey-stack)
8. [Phase 5 — The bugs, in the order they appeared](#8-phase-5--the-bugs-in-the-order-they-appeared)
9. [Tablet: the in-between case](#9-tablet-the-in-between-case)
10. [The final responsive map](#10-the-final-responsive-map)
11. [Verification](#11-verification)
12. [Lessons](#12-lessons)

---

## 1. The starting point

The app shipped as a **phone column**, and it was good at that. But on any
larger screen it was a 480px strip in the middle of the window:

| Window | Width used | Empty |
|---|---|---|
| 1024 | 480px | **53%** |
| 1440 | 480px | **67%** |
| 1920 | 480px | **81%** |

```css
.app-shell { height:100dvh; display:flex; justify-content:center; }
.phone     { width:100%; max-width:480px; height:100%;
             display:flex; flex-direction:column;
             overflow:hidden; }
.viewport  { flex:1 1 auto; min-height:0; }
.screen    { position:absolute; inset:0; overflow-y:auto; }
```

The shell is **fixed-height with internal scroll** — `100dvh`, no document
scroll, each screen scrolls in its own box. That single decision caused most of
the difficulty later: widening the window produces a *shallow band* of content,
not a taller page. Width alone could never be the gate.

The second problem was not width at all. 13.5px body copy across the leftover
measure ran to roughly **110 characters per line** — past the point where text
stays comfortable. Widening without re-measuring would have made the site
worse, not better.

And the navigation was a **bottom tab bar**: five columns, icons over labels,
with a raised circular "Enroll" knob breaking the top edge.

```css
.tabbar { position:relative; z-index:80; flex:0 0 auto;
          display:grid; grid-template-columns:repeat(5,1fr);
          height:calc(var(--tabs) + env(safe-area-inset-bottom,0px));
          padding-bottom:env(safe-area-inset-bottom,0px);
          background:rgba(255,250,244,.94); backdrop-filter:blur(14px);
          border-top:1px solid var(--line); }
```

A bottom bar is a **thumb-reach** control. On a desktop with a mouse it is the
furthest possible target from where the eye is working. That is the real reason
the sidebar exists — not aesthetics.

---

## 2. The target: what was actually built

```
┌──────────────────────────── PHONE (<820px wide) ──────────────────────────┐
│  app-bar:  [←]        ●logo●                      60px, blurred, sticky    │
├───────────────────────────────────────────────────────────────────────────┤
│                                                                           │
│   .screen  (absolute; inset:0; overflow-y:auto)                           │
│     └ .screen-pad  (14px pad · scrolls under the bar)                     │
│          hero (2.4:1, max-h 20vh) · heading · date · copy · countdown     │
│          · CTA row (stacked) · term cards (swipe, 1 per screen)           │
│                                                                           │
├───────────────────────────────────────────────────────────────────────────┤
│  tabbar: [Home][Fees][◉ Enroll][Help][Messenger]   66px + safe-area       │
└───────────────────────────────────────────────────────────────────────────┘

┌───────────────── TABLET / DESKTOP (≥820px wide AND ≥560px tall) ──────────┐
│ 216px  │  app-bar  56px                                                    │
│ ┌────┐ ├──────────────────────────────────────────────────────────────────┤
│ │logo│ │  .viewport (grid-area: main)                                     │
│ │ 96 │ │    .screen                                                       │
│ ├────┤ │      .screen-pad  max-width 1080px, centred, 28px gutters        │
│ │Home│ │        ┌── pitch (2 cols @1100px) ──┐                             │
│ │Fees│ │        │ picture      │  copy       │   + term cards 2×2 @820     │
│ │Enrl│ │        │ (equal       │  eyebrow    │     → 4-across @1100        │
│ │Help│ │        │  height)     │  heading    │                             │
│ │    │ │        │              │  countdown  │                             │
│ │    │ │        │              │  CTAs       │                             │
│ │ 💬 │ │        └──────────────┴─────────────┘                             │
│ └────┘ │        footer (margin-top:auto → pinned to the bottom)           │
└───────────────────────────────────────────────────────────────────────────┘
   rail: flex column, masthead + 5 items, chat pinned to the foot
```

Five screens: `home`, `fees`, `enroll`, `help`, plus a Messenger link. The
journey (term detail) and the push-stack sit **above** everything and had to be
re-anchored.

---

## 3. Phase 1 — Finding the gate

### The decision: width **AND** height

```css
@media (min-width:820px) and (min-height:560px) { /* everything desktop */ }
```

This is the most important line in the whole conversion.

Because the shell is a fixed-height, internally-scrolling app, **width alone
does not describe a device**. A 900×400 landscape phone and a 900×1200 tablet
share a width and nothing else:

- the phone must keep its **bottom bar** (thumb reach, almost no vertical room);
- the tablet can afford a **left rail** (mouse reach, plenty of height).

`min-height:560px` is what separates them. It is also why **an iPhone in
landscape deliberately keeps the tab bar** — it is 844×390, wide enough for the
rail at 820 but far too short at 390.

### What was rejected before landing on 820

| Gate | Result |
|---|---|
| 768px | rail leaves 496px content; a two-column pitch is impossible |
| 900px | workable but the term grid is cramped; the phone landscape case leaks through |
| **820px + 560px tall** | **chosen** — rail leaves **548px**, one full-width column |

The 820 base is wide enough for one comfortable column plus the rail, and
nothing more. That is deliberate: **each additional column gets its own gate**
(§6), so the layout never has to do two things at once.

### Tokens are re-declared inside the gate

The cheapest possible lever. One block rescales the whole app rather than
forty rules:

```css
@media (min-width:820px) and (min-height:560px) {
  :root {
    --fs-xs:12px;  --fs-sm:13px;  --fs-base:14.5px;
    --fs-md:16px;  --fs-lg:20px;  --fs-xl:26px;
    --pad:28px;          /* was 16px */
    --rail:216px;        /* new */
    --content:1080px;    /* new */
  }
}
```

Phone values: `--pad:16px` (13px at ≤360), `--fs-base:13.5px`, `--maxw:480px`,
`--bar:60px`, `--tabs:66px`.

Note `--pad` is described in the sheet as *"the one horizontal gutter every
screen shares"*. Every screen, overlay, stack and journey reads it, so widening
the gutter at the gate is a single edit.

---

## 4. Phase 2 — The shell becomes a grid

The magic trick: **the phone column becomes the grid container itself.** No new
wrapper element, no duplicated markup, no JS.

```css
/* phone — unchanged */
.app-shell { height:100dvh; display:flex; justify-content:center; }
.phone     { width:100%; max-width:var(--maxw); height:100%;
             display:flex; flex-direction:column; overflow:hidden; }

/* ≥820 × 560 — the same element is now a two-area grid */
@media (min-width:820px) and (min-height:560px) {
  .app-shell { justify-content:stretch; }

  .phone {
    display:grid;
    grid-template-columns:var(--rail) minmax(0,1fr);
    grid-template-rows:auto minmax(0,1fr);
    grid-template-areas:
      "rail bar"
      "rail main";
    max-width:none;
    border-left:none; border-right:none;
  }

  .app-bar  { grid-area:bar;  height:56px; padding:0 var(--pad); }
  .viewport { grid-area:main; }

  .tabbar {
    grid-area:rail;
    display:flex; flex-direction:column;
    height:auto; padding:0;
    padding-bottom:env(safe-area-inset-bottom,0px);
    border-top:none;
    border-right:1px solid var(--line);
    background:var(--cream);
    backdrop-filter:none;
    overflow-y:auto;
  }
}
```

### Three details that are easy to get wrong

**1 · `minmax(0,1fr)`, never bare `1fr`.**
`1fr` resolves to `minmax(auto,1fr)`, and `auto` is the content's minimum size.
One wide child (a long unbreakable word, an image, a `<pre>`) then pushes the
content column wider than the viewport. `minmax(0,1fr)` removes that floor.
Same for `grid-template-rows: auto minmax(0,1fr)`.

**2 · `height:auto` on the rail.**
The rail is a grid item spanning two rows. It must not keep `height:100%` or a
`dvh` — it inherits its height from the rows it spans. `overflow-y:auto` lets it
scroll on a short-but-tall-enough window.

**3 · `grid-template-areas` makes the order explicit.**
`"rail bar" / "rail main"` says it: the rail is full height on the left, the bar
is the top of the content area *only*. That is why the masthead lives inside the
rail (`::before`) rather than in the app bar.

### Why no wrapper element

`display:contents` lets the phone's flat DOM become two columns without moving
anything:

```css
/* phone: these wrappers vanish */
#home-grid, .home-col { display:contents; }

/* desktop: they become real boxes again */
@media (min-width:820px) and (min-height:560px) {
  #home-grid { display:grid; grid-template-columns:minmax(0,1fr);
               gap:clamp(30px,3.4vw,46px); align-items:start; }
  .home-col  { display:block; min-width:0; }
}
```

Consequence: **reading order is DOM order on both layouts.** The pitch column
still reads picture → eyebrow → heading → date → copy → tags → countdown → CTA
on a phone; only the wrapping changes. This was verified as DOM order, not
assumed from a screenshot.

---

## 5. The bottom tab bar → the left sidebar

This is the centrepiece. It is not a different component — it is the same
`<nav class="tabbar" role="tablist">` with five children, restyled.

### The markup (unchanged across both layouts)

```html
<nav class="tabbar" role="tablist" aria-label="Main">
  <button class="tab is-active" role="tab" aria-selected="true" aria-current="page">
    <svg …/><span>Home</span>
  </button>
  <button class="tab" role="tab" aria-selected="false"><svg …/><span>Fees</span></button>

  <button class="tab tab--cta" role="tab" aria-selected="false">
    <span class="tab__knob"><svg …/></span>   <!-- the raised circle -->
    <span>Enroll</span>
  </button>

  <button class="tab" role="tab" aria-selected="false"><svg …/><span>Help</span></button>

  <a class="tab tab--link" href="https://m.me/…" target="_blank" rel="noopener">💬</a>
</nav>
```

### Phone: a five-column grid with a raised knob

```css
.tabbar { display:grid; grid-template-columns:repeat(5,1fr); z-index:80; }

.tab { display:flex; flex-direction:column;
       align-items:center; justify-content:center;
       gap:3px; padding:8px 2px 0;
       color:var(--t-muted); font-size:10px; font-weight:800;
       letter-spacing:.03em; }
.tab svg { width:22px; height:22px; fill:currentColor; }
.tab.is-active { color:var(--berry); }

/* the Enroll knob: a pseudo-element circle breaking the top edge */
.tab--cta { justify-content:flex-end; padding-bottom:8px; }
.tab--cta:before {
  content:""; position:absolute; top:-19px; left:50%;
  transform:translateX(-50%);
  width:48px; height:48px; border-radius:50%;
  background:var(--berry); border:4px solid var(--paper);
  box-shadow:0 10px 20px -8px rgba(153,3,64,.8);
  transition:transform .18s var(--ease), background .18s var(--ease);
}
.tab--cta .tab__knob { position:relative; z-index:1;
                       width:48px; height:48px; margin-top:-38px;
                       display:grid; place-items:center; color:#fff; }
.tab--cta:hover:before,
.tab--cta.is-active:before { background:var(--berry-dark);
                             transform:translateX(-50%) scale(1.05); }
```

The knob is a `::before` on the button plus a `-38px` negative margin on the
inner span. It reads as a floating action button and is the only saturated
surface in the UI.

### Desktop: a vertical rail

```css
@media (min-width:820px) and (min-height:560px) {

  /* the rail is a flex column; the knob must (mostly) go */
  .tabbar { grid-area:rail; display:flex; flex-direction:column;
            height:auto; overflow-y:auto;
            border-right:1px solid var(--line);
            background:var(--cream); }

  /* masthead: the school mark at the top of the rail */
  .tabbar::before {
    content:""; display:block; flex:0 0 auto;
    height:96px; margin:0 0 10px;
    background-image:var(--csda-logo);
    background-repeat:no-repeat;
    background-position:left 22px center;
    background-size:150px auto;
    border-bottom:1px solid var(--line);
  }

  /* icon-over-label becomes icon-beside-label */
  .tab { flex:0 0 auto;
         flex-direction:row; justify-content:flex-start;
         gap:12px; padding:11px 22px;
         font-size:var(--fs-base); font-weight:700; letter-spacing:0;
         border-radius:0; min-height:46px; }
  .tab svg { width:20px; height:20px; flex:0 0 auto; }

  /* active state: a berry edge on the left, not a colour swap */
  .tab.is-active { color:var(--berry); background:var(--paper);
                   box-shadow:inset 3px 0 0 var(--berry); }
  .tab:hover { background:rgba(255,250,244,.75); color:var(--ink); }

  /* chat pinned to the foot of the rail */
  .tab--link { margin-top:auto; }

  /* ---------- the raised knob is dismantled ---------- */
  .tab--cta { padding-top:11px; }
  .tab--cta:before { content:none; }             /* the circle disappears */
  .tab--cta .tab__knob {
    width:20px; height:20px; margin:0;
    display:grid; place-items:center;
    border-radius:0;
    background:none!important;                   /* was berry */
    box-shadow:none!important;
    transform:none!important;
  }
  .tab--cta .tab__knob svg { width:20px; height:20px; fill:currentColor; }
}
```

### The judgement call on the knob

The `!important` trio on `.tab__knob` is not laziness — the knob is styled in
several places for the phone, and the rail needs every one of them neutralised.
The three overrides say exactly what is being undone: background, shadow,
transform.

**Why remove the raised circle at all?** A thumb-reach affordance has nothing to
reach over in a vertical rail. Worse, a berry circle floating over the word
"Enroll" would obscure the label that makes the item scannable — the entire
reason a rail works. So the CTA keeps its emphasis through **position** (it sits
with the others, in the same reading flow) and loses it through **shape**.

The chat link gets `margin-top:auto`, which is the one place in the rail where
auto-margin is right: it pushes the least-used item to the foot.

### What the rail gives you for free

- **Scannability.** Five labelled rows read faster than five 10px labels under
  icons.
- **A 46px minimum target**, comfortably above the 44px guideline, with full
  width available rather than one fifth of it.
- **A masthead slot** (`::before`) that needs no extra element and disappears at
  the phone width along with the rest.
- **One active-state idiom** — the `inset 3px 0 0` berry edge reads as
  "you are here" against a vertical list, where the phone's colour-only swap
  relied on the icon being under the thumb.

### What it cost

- The app bar loses its logo at the gate (`.app-bar__logo-link{display:none}`)
  because the masthead is now in the rail — one logo, not two.
- The back button shifts from `left:8px` to `left:calc(var(--pad) - 6px)` so it
  aligns with the 28px gutter instead of hugging the window edge.
- `backdrop-filter` is dropped on both bar and rail: they are opaque surfaces
  over static content now, and blur is a real cost on large paint areas.

---

## 6. Phase 3 — Content reflow: how each screen relaid out

Every layout gets **its own gate**, so the page never changes two things at
once. The progression is: one column → two columns (for tiles) → two columns
(for the pitch).

### 6.1 · The content column

```css
@media (min-width:820px) and (min-height:560px) {
  .screen-pad {
    max-width:var(--content);      /* 1080px */
    margin-inline:auto;
    width:100%;
    padding:32px var(--pad) 48px;
    box-sizing:border-box;
  }
}
```

1080px is the cap because past it the measure exceeds ~100 characters at
14.5px. Note the phone version has bottom padding reserving the tab bar:
`calc(var(--tabs) - 18px + env(safe-area-inset-bottom,0px))` — the rail removes
that need entirely, so the desktop padding is plain `32px … 48px`.

### 6.2 · The home pitch → two columns at **1100px**

```css
@media (min-width:820px) and (min-height:560px) {
  .home-col--pitch {
    display:grid;
    grid-template-columns:minmax(0,1fr);   /* still one column */
    gap:24px;
    align-items:stretch;
  }
  .home-col--pitch > .pitch-media {
    display:block; min-width:0; max-width:100%;
    overflow:hidden; height:100%; box-sizing:border-box;
  }
  .home-col--pitch > .pitch-copy {
    display:flex; flex-direction:column;
    min-width:0; max-width:100%; box-sizing:border-box;
  }
}

@media (min-width:1100px) {
  .home-col--pitch {
    grid-template-columns:minmax(0,1fr) minmax(0,1.02fr);
    gap:clamp(24px,3vw,40px);
    align-items:stretch;
  }
}
```

**Why not at 820?** Arithmetic: `820 − 216 rail − 2×28 pad = 548px` of content.
Split that two ways and the copy gets **~260px** at the `1.02` share —

```
820  → 548px content → copy  260px     ✗ four-line wrap, button clipped
940  → 668px content → copy  321px     ✗ still too tight for the kicker
1100 → 828px content → copy  402px     ✓ fits comfortably
```

`Homeschoolers, Grades 4-10 · Creatives, Hobbyists` wraps to four lines at
260px and the primary button clips. At 1100 the copy column is ~400px and
everything fits.

The `1.02fr` on the copy side is a nudge, not a half: the text column needs a
few pixels more than the picture to keep lines even.

### 6.3 · The term cards: swipe → 2×2 → 4-across

```css
/* phone: one card per screen, horizontal scroll with snap */
.tsw__track { display:flex; gap:12px; overflow-x:auto; overflow-y:hidden;
              scroll-snap-type:x mandatory;
              scrollbar-width:none; }
.tsw__card  { flex:0 0 100%; scroll-snap-align:center; }

/* ≥820: a real 2×2 grid */
@media (min-width:820px) and (min-height:560px) {
  .tsw__track { display:grid;
                grid-template-columns:repeat(2,minmax(0,1fr));
                gap:16px; overflow:visible;
                padding:0; margin:0;
                scroll-snap-type:none; }
  .tsw__card  { flex:none; width:auto; min-width:0; }
  .tsw__dots, .tsw__arrow, .tsw__cue { display:none; }  /* swipe furniture goes */
}

/* ≥1100: four across, where a 240px card fits a one-line title */
@media (min-width:1100px) {
  .tsw__track { grid-template-columns:repeat(4,minmax(0,1fr)); }
}
```

The `.home-col--terms{grid-column:1 / -1}` makes the term block span the full
content width, sitting **below** the pitch, rather than sharing its row.

**Rejected:** four-across at 820. The content area is 548px, and four columns
with three 16px gaps gives **125px per card** — narrower than the phone card it
was replacing. At 1100 it is **195px per card**, and the titles fit one line.
Swapping a comfortable full-width card for a cramped quarter-card is a downgrade
dressed as an upgrade.

### 6.4 · Stat and fee grids

```css
.stat-grid { display:grid; grid-template-columns:1fr 1fr; }
@media (min-width:820px) and (min-height:560px) { .stat-grid { grid-template-columns:repeat(4,1fr); } }

.fee-grid  { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
@media (max-width:620px)  { .fee-grid { grid-template-columns:1fr; } }
@media (min-width:820px) and (min-height:560px) { .fee-grid { grid-template-columns:repeat(4,1fr); } }
```

Both only go four-up because **they genuinely hold four items**. A grid that
stretches three items into four columns looks broken.

`1fr` (not `minmax(0,1fr)`) is acceptable here because the cells contain short
numerals, not long words.

### 6.5 · The CTA row

```css
.cta-row { display:flex; flex-direction:column; gap:8px; }     /* phone: stacked */

@media (min-width:820px) and (min-height:560px) {
  .cta-row      { flex-direction:row; flex-wrap:wrap;
                  width:100%; max-width:100%; box-sizing:border-box; }
  .cta-primary  { flex:1 1 260px; }      /* grows, but never below a comfortable label */
  .cta-brochure { flex:0 1 auto; }       /* natural width */
}
```

`flex:1 1 260px` is the useful idiom: the primary button takes the space, but
wraps to its own row rather than shrinking below 260px. No media query needed
for the wrap.

### 6.6 · The footer, pinned to the bottom

```css
@media (min-width:820px) and (min-height:560px) {
  .screen[data-screen="home"]              { display:flex; flex-direction:column; }
  .screen[data-screen="home"] .screen-pad  { display:flex; flex-direction:column;
                                             flex:1 1 auto; min-height:100%; }
  .screen[data-screen="home"] #home-grid   { flex:0 0 auto; margin-bottom:34px; }
  .screen[data-screen="home"] footer       { margin-top:auto;
                                             width:100%; max-width:none;
                                             padding-top:22px; }
}
```

On a tall window the footer used to park itself under the last card, leaving the
rest of the page blank. `margin-top:auto` in a flex column is correct at **every**
height — no magic offset, so it cannot be wrong at a height you did not test.
The `min-height:100%` on `.screen-pad` is what gives the flex chain something to
distribute.

### 6.7 · The term (journey) page

```css
/* ≤900: stacks, art capped so it does not dominate */
@media (max-width:900px) {
  .page-grid { grid-template-columns:1fr; gap:20px; }
  .page-art  { width:100%; max-width:460px; margin:0 auto; aspect-ratio:3/2; }
}

/* ≥940: two columns, equal height */
@media (min-width:940px) {
  .page-grid { grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);
               gap:clamp(24px,3vw,44px); align-items:stretch; }
  .page-art  { order:0; margin:0; max-width:none;
               height:100%; min-height:0; max-height:none;
               aspect-ratio:auto; overflow:hidden; }
  .page-art .art-loop { height:100%; min-height:0; aspect-ratio:auto; }
}
```

**Why 940 and not 820?** At 820 the content area is 548px, so the copy column
would be **~256px** at the `1.05` share. At 940 it is **~321px** — the first
width where the fee table and the button row both fit without the label
clipping.

`order:0` matters: below the gate the art is `order:-1` (picture first, on a
phone). At the gate it returns to its DOM position — first in source, so `order:0`
is enough.

### 6.8 · The menu that collapses

```css
.journey-brand { /* flex:1; centred wordmark */ }
@media (max-width:620px) { .journey-brand { display:none; } }

.page-actions { display:flex; gap:10px; align-items:center; }
@media (max-width:620px) {
  .page-actions { flex-direction:column-reverse; }
  .page-actions .btn-journey, .page-actions .btn-ghost-sm { width:100%; }
}
```

`column-reverse` puts the primary action **last in the DOM but first visually**
in a stacked column — the thumb falls on it. This is a rare case where
`*-reverse` is the right tool rather than DOM order.

---

## 7. Phase 4 — Overlays, modals, toasts, journey, stack

Five layers float above the shell, and **all five were anchored to the phone
frame's edges**. Once the frame became a rail + content grid, every one of them
covered the sidebar or floated off-centre.

### 7.1 · The dimmed modal layer

```css
/* base: fixed to the window, centred */
.overlay { position:fixed; inset:0; z-index:200; display:grid;
           place-items:center; padding:20px; overflow-y:auto;
           background:rgba(20,16,40,.55); backdrop-filter:blur(6px); }

/* phone: confined to the phone frame, stopping above the tab bar */
.phone .overlay { position:absolute; inset:0; z-index:70; padding:10px;
                  transition:opacity .25s, bottom .28s var(--ease); }
.phone .overlay.open { bottom:calc(var(--tabs) + env(safe-area-inset-bottom,0px)); }

/* ≥820: start after the rail, and stop reserving the tab-bar height */
@media (min-width:820px) and (min-height:560px) {
  .phone .overlay, .overlay { left:var(--rail); right:0; top:0; bottom:0; }
  .phone .overlay.open      { bottom:0; }
}
```

**This was bug #1.** `.phone .overlay` is `(0,2,0)` and the wide
`.overlay{left:var(--rail)}` was `(0,1,0)` — it lost, silently, and the dim
layer sat over the navigation. The fix restates the rule **at matching
specificity** (`.phone .overlay`), later in the sheet.

The `.overlay.open{bottom:0}` is a second, separate fix: the phone deliberately
leaves the tab-bar height uncovered when a modal opens, so the bottom bar stays
tappable. At desktop there is no bottom bar — leaving 66px of gap just looks
like a bug.

### 7.2 · The toast

```css
/* base: bottom centre of the window */
.toast { position:fixed; left:50%; bottom:22px; transform:translate(-50%,20px); z-index:210; }

/* phone: just under the app bar, not under the thumb */
.phone .toast { position:absolute; left:50%; top:calc(var(--bar) + 10px);
                bottom:auto; z-index:60; transform:translate(-50%,-12px);
                max-width:calc(100% - 24px); text-align:center; }

/* ≥820: bottom of the CONTENT column, not the window */
@media (min-width:820px) and (min-height:560px) {
  .phone .toast, .toast {
    position:fixed;
    left:calc(50% + var(--rail) / 2);            /* centre of the content area */
    top:auto; bottom:28px;
    max-width:min(560px, calc(100% - var(--rail) - 2 * var(--pad)));
    text-align:center;
  }
}
```

**This was bug #2.** `.phone .toast` pinned the toast to the top of the frame;
on a desktop that is behind the rail. The `left:calc(50% + var(--rail)/2)` line
is the one worth stealing: `50% + half the rail` shifts the centre right by
exactly the rail, so the toast is centred in the **content column**, not the
window.

### 7.3 · The journey (term detail) view

```css
/* base: a full-window fixed layer, above the tab bar */
.journey-view { position:fixed; inset:0; z-index:90;
                display:flex; flex-direction:column;
                opacity:0; visibility:hidden;
                transition:opacity .32s ease, visibility .32s ease; }
.journey-view.open { opacity:1; visibility:visible; }

/* phone: absolute inside the shell, above the tab bar */
@media (max-width:819px) {
  .journey-view { position:absolute; inset:0; z-index:40;
                  border-radius:0; background:var(--paper); }
}

/* ≥820: offset past the rail */
@media (min-width:820px) and (min-height:560px) {
  .journey-view { left:var(--rail); right:0; top:0; bottom:0; }
}
```

**This was bug #3, and the most interesting one.** The journey view is a
**sibling of `.app-shell`**, not a descendant — it has to out-rank the tab bar at
`z-index:90` on a phone, and nothing inside the shell can paint over a sibling.
But that means `inset:0` is the **whole window**, so on a desktop it covered the
rail completely and the navigation vanished while reading a term.

The fix offsets it by `var(--rail)`. The rail stays visible and usable the whole
time a term is open — which is the correct behaviour for a sidebar.

### 7.4 · The push stack

```css
.stack { position:absolute; inset:0; z-index:40;
         display:flex; flex-direction:column; background:var(--paper); }

@media (min-width:820px) and (min-height:560px) {
  .phone .stack { position:absolute; left:var(--rail); right:0; top:0; bottom:0; }
  .stack-inner  { max-width:var(--content); margin-inline:auto;
                  padding:32px var(--pad) 40px; box-sizing:border-box; }
}
```

Same shape as the overlay. `.stack-inner` gets the content measure and the
gutter, so pushed screens line up with the screens underneath them instead of
running edge to edge.

### 7.5 · The modal itself

```css
.modal { width:min(600px,100%); }

@media (min-width:820px) and (min-height:560px) {
  .modal      { max-width:min(760px, calc(100% - 2*var(--pad))); }
  .modal-head { padding:30px 32px 0; }
  .modal-body { padding:20px 32px 32px; }
}
```

The dialog widens to 760px and gains 32px inner gutters. The `calc(100% - 2px*var(--pad))`
guard keeps the 28px gutter on narrow-but-tall windows where the dialog would
otherwise touch both edges.

---

## 8. Phase 5 — The bugs, in the order they appeared

Five bugs, **two of them the exact same root cause**. This ordering is the real
history.

### Bug A · The phone journey rendered on desktop

**Symptom.** Opening a term on a laptop gave hidden text and blown-up artwork.

**Cause.** Five phone-shaping rules were global, not fenced:

```css
.journey-view   { position:absolute; inset:0 }      /* inside the shell */
.journey-scroll { padding:0!important }
.journey-shell  { padding:14px … !important }
.page-grid      { display:flex!important; flex-direction:column }
.art-loop       { aspect-ratio:16/9!important; height:auto!important }
```

A desktop got a phone stack dropped into a 1080px canvas: no gutter, single
column, artwork stretched across the shell and cropped by its
`overflow:hidden`. **The baseline desktop rules were correct all along** and
were being overridden by `!important` phone rules.

**Fix.** Fence all of it to `@media (max-width:819px)`. The desktop rules then
survive, and the `!important`s can no longer reach a wide viewport.

```css
@media (max-width:819px) {
  .journey-view   { position:absolute; inset:0; z-index:40; border-radius:0; }
  .journey-topbar { display:none; }
  .journey-scroll { padding:0!important }
  .journey-shell  { border:none; border-radius:0; box-shadow:none;
                    padding:14px var(--pad) calc(var(--tabs) + 19px + env(safe-area-inset-bottom,0px))!important;
                    max-width:none; background:transparent; }
}
```

**The general rule:** *phone shaping must be fenced, never global.* A rule that
only makes sense in a 480px column is a rule that will break a 1080px one.

### Bug B · The modal dim sat over the navigation

**Cause.** Specificity. `.phone .overlay` `(0,2,0)` beat `.overlay` `(0,1,0)`.
**Fix.** Restate at `.phone .overlay` specificity, later. (§7.1)

### Bug C · The toast was behind the rail

**Cause.** Same specificity trap, `.phone .toast` `(0,2,0)`.
**Fix.** Restate at `.phone .toast` specificity with the rail-centre maths. (§7.2)

### Bug D · The journey covered the rail

**Cause.** Sibling positioning: `inset:0` is the window when you are not inside
the shell.
**Fix.** `left:var(--rail)`. (§7.3)

### Bug E · The footer floated mid-screen

**Cause.** No height to distribute — the footer sat directly after the content.
**Fix.** Flex column on the screen + `margin-top:auto`. (§6.6)

### Bug F · The hero photo lay across the heading *(later, separate task)*

**Cause.** `.phone .hero{max-height:20vh}` `(0,2,0)` beat the wide
`.hero{max-height:none}` `(0,1,0)`. A capped box that also carries an
`aspect-ratio` and an auto height **resolves its width from the cap** — so the
picture was sized by the viewport's *height*, not its grid track.

**Fix.** State every sizing property at a specificity that wins, and take the
photo out of flow so its intrinsic height cannot feed back into the row:

```css
@media (min-width:820px) and (min-height:560px) {
  .phone .hero, .pitch-media .hero, .hero {
    margin:0; width:100%; max-width:100%;
    height:100%; min-height:0; max-height:none;
    aspect-ratio:unset; overflow:hidden;
    border-radius:var(--r); position:relative;
  }
  .hero-photo {
    position:absolute; inset:0; display:block;
    width:100%; height:100%; max-width:100%;
    object-fit:cover; object-position:center;
    border-radius:inherit;
  }
}
```

### Bug G · Equal-height never applied

**Cause.** Two rules for `.page-grid` at the *same* specificity — `start` (in the
820px block) and `stretch` (nested in a 940px block). The stretch rule was later
and should have won… and did, in the browser. The test harness was wrong. See §11.

### The pattern

| Bugs | Root cause | Fix shape |
|---|---|---|
| B, C, F | a `(0,2,0)` phone rule beating a `(0,1,0)` wide rule | restate at matching specificity, later in the sheet |
| A | phone shaping written globally | fence to `max-width:819px` |
| D | a layer that is a sibling of the shell | offset by `var(--rail)` |
| E | no height to distribute | flex column + `margin-top:auto` |

**Four of the five were silent cascade losses.** The CSS looked correct in every
case; the correct declaration simply never applied.

---

## 9. Tablet: the in-between case

Tablet is not "smaller desktop". It gets its own treatment because it is often
taller than it is wide and has no mouse.

```css
/* portrait tablet: 560–819 wide — still a phone layout, but roomier */
@media (min-width:560px) and (max-width:819px) {
  :root      { --pad:22px; }
  .screen-pad{ max-width:640px; margin-inline:auto; }
  .stat-grid { grid-template-columns:repeat(2,1fr); }
}

/* the phone frame gains an edge when it stops touching the screen edge */
@media (min-width:521px) {
  .phone { border-left:1px solid var(--line); border-right:1px solid var(--line); }
}
```

Three deliberate decisions here:

1. **A portrait tablet keeps the tab bar.** 768px wide is below the 820 gate; it
   would in any case be 1024 tall, so vertically it *could* have a rail — but at
   768 wide the rail would leave only 452px for content. Keeping the bottom bar
   is correct.
2. **The measure is capped at 640px, not 768.** A single column of text that
   fills a 768px tablet runs to ~95 characters. 640 is the comfortable limit.
3. **The stat grid goes 2-up before anything else.** The four stats are the only
   thing on the page that genuinely wants a second column this early.

Landscape tablets (1024×768) hit the `820 × 560` gate and get the full rail
layout — correctly, because they have both the width and the height.

The `border-left/right` at 521px is a small thing that matters: below 521 the
column touches both screen edges (correct for a phone); above it there is
letterbox space, and the border makes the column read as a deliberate device
frame rather than a floating strip.

---

## 10. The final responsive map

```
┌ 0–359 ───────────────────────────────────────────────────────────────┐
│ tiny phone. --pad:13px. hero-tag 10px. count-card 12px pad.          │
│ stat numerals drop to --fs-base. contact-card "who" label hidden.    │
├ 360–519 ─────────────────────────────────────────────────────────────┤
│ phone. --pad:16px · --fs-base:13.5px · max-width:480px               │
│ app-bar 60px blurred · screen-pad 14px · hero 2.4:1, max-h:20vh      │
│ tabbar: 5-col grid, 66px, raised Enroll knob                         │
├ 520–559 ─────────────────────────────────────────────────────────────┤
│ large phone. same as above; frame gains left/right borders at 521.   │
├ 560–819 ─────────────────────────────────────────────────────────────┤
│ phone landscape / portrait tablet. --pad:22px · screen-pad 640px     │
│ stat-grid 2-up. bottom bar is RIGHT here (height < 560 → no rail).   │
│ ≤620: journey brand hidden, marquee 2 rows, fee/perk 1-col,          │
│       actions stack, quick-facts 2-up                                │
├ 820+ AND <560 tall ──────────────────────────────────────────────────┤
│ landscape phone. STILL A PHONE LAYOUT, deliberately. --pad:22px max. │
├ 820+ AND ≥560 tall ◄── THE GATE ─────────────────────────────────────┤
│ rail 216px + content 1080px. ::before masthead 96px.                 │
│ tabs become 176px rows, icon beside label, berry inset edge.         │
│ chat pinned to foot. Enroll knob dismantled.                         │
│ pitch: 1 column. term cards 2×2. stat/fee 4-up. CTA row horizontal.  │
│ footer margin-top:auto. overlays/toast/journey/stack offset by rail. │
├ 900–939 ─────────────────────────────────────────────────────────────┤
│ term page still stacked. art 460px max, 3:2, centred.               │
├ 940+ ────────────────────────────────────────────────────────────────┤
│ term page → 2 columns. art fills the row's height.                   │
├ 1100+ ───────────────────────────────────────────────────────────────┤
│ home pitch → 2 columns (copy ~400px). term cards → 4 across.         │
└ 1080px content cap ──────────────────────────────────────────────────┘
```

`--pad` progression: **13 → 16 → 22 → 28**
`--fs-base` progression: **13.5 → 14.5**
Content measure: **480 → 640 → 1080**

---

## 11. Verification

No browser engine was available in the build environment, so verification is
arithmetic: resolve the cascade, model the boxes, compare rectangles.

| Suite | Checks | What it proves |
|---|---|---|
| `responsive-audit` | 18 | every phone-shaping rule is **fenced or restated** |
| `layout-sim` | 138 | cascade resolved per viewport; boxes modelled; no overlap |
| `hero-overlap` | 174 | hero/art geometry, equal height, no cap, no ratio lock |
| `padding-sweep` | 10 | every block of copy has a padded ancestor |
| **`check-ui`** | **340** | all of the above, plus responsive |

### The 20-viewport sweep used for the equal-height work

```
 393×852  iPhone              768×1024  small tablet
 430×932  large phone         820×1180  iPad portrait  ← rail appears
 900×900  short tablet        940×700   term two-col begins
1024×600  short landscape    1024×768   iPad landscape
1100×900  pitch two-col      1180×820   laptop
1366×768  laptop             1440×900   laptop
1600×900  desktop            1920×1080  desktop
2560×1440 ultrawide          3440×1440  ultrawide
3840×2160 4K                1366×500    SHORT — the awkward one
```

The two short ones matter most. Every suite is run against them, because a
height gate is the thing most likely to differ from the width gate.

### Negative testing

Every suite was validated by **re-injecting the original bug**. For the
equal-height work this produced 30+ named failures — including
`drawn 410 vs track 480`, the width-from-height symptom — and went green again
on restore. A test that has never failed is not evidence.

### What the harness got wrong (and why it matters)

The `hero-overlap` suite initially reported `align-items:start` for a rule that
resolved to `stretch` in the browser. Four harness bugs, all producing **false
confidence**:

1. **Nested `@media` conditions were overwritten, not stacked.** The inner 940px
   rule lost its outer `min-height:560px` condition.
2. **Comments were not stripped from rule bodies.** A comment above
   `align-items:stretch` made the declaration invisible to a regex anchored at
   `^` or `;`.
3. **`!important` was not modelled.** It outranks specificity entirely; ignoring
   it lets a capped box pass.
4. **Selectors were not scoped.** `.hero` is used twice (a phone mock-up and the
   real hero) and `.page-grid` appears on two journey pages —
   `querySelector` returns the first.

---

## 12. Lessons

**1 · Width alone is not a device.**
Gate on width **and** height when the shell has a fixed height. `900×400` and
`900×1200` are not the same problem.

**2 · Fence phone shaping; never write it globally.**
A rule that only makes sense in a 480px column will break a 1080px one, and it
will do it silently. `@media (max-width:819px)` is cheap insurance.

**3 · One gate per decision.**
820 for the rail. 940 for the term page. 1100 for the pitch and 4-across terms.
Each gate answers one question. Stacking decisions on a single breakpoint is how
you get a layout that is wrong everywhere in between.

**4 · Do the arithmetic before choosing a breakpoint.**
`available = viewport − rail − 2×pad`. Divide by columns, add the gap, then ask
whether the longest real line fits in three lines. Every gate in this project
came out of that sum, not out of a device name. And **write down the rejected
layouts** — they stop the next person re-trying them.

**5 · Restate overrides at matching specificity.**
`.phone .overlay{left:0}` must be countered by `.phone .overlay{left:216px}`.
A lower-specificity rule beside it never applies, and nothing warns you.

**6 · Anything anchored to the frame needs re-anchoring to the rail.**
Overlays, toasts, the journey, the push stack — five layers, all of them. Use
`left:var(--rail)`, and for centring use `left:calc(50% + var(--rail)/2)`.

**7 · Reflow with `display:contents`, not duplicated markup.**
The wrappers vanish on phones and become real boxes at the gate. Source order is
preserved, the DOM stays one copy, and reading order is correct on both.

**8 · A layer that is a sibling of the shell sees the whole window.**
That is why the journey is `left:var(--rail)` and not `inset:0`.

**9 · Prefer `margin-top:auto` over a fixed footer offset.**
It is correct at every height, including the one you did not think to test.

**10 · A raised knob is a thumb affordance.**
In a vertical rail it has nothing to reach over — dismantle it and let the label
do the work.

---

## Appendix · The commits

| Commit | Title | Why |
|---|---|---|
| `3a9cc17` | Adapt the shell for tablets, laptops, desktops | The width+height gate, the rail, the 1080px column |
| `9169f39` | Fix wide-screen overlaps | Fence the phone journey; overlays past the rail; 940px term gate |
| `1ccbed1` | Fix the landing page on large screens | Overlay/toast specificity, footer to the bottom, terms as a grid |
| `6b1fa13` | Hero structurally incapable of overlapping | Kill the `20vh` cap that sized width from height |
| `62f09bd` | Equal-height media columns | The `height:100%` chain and the absolute image |

Tests added along the way: `layout-sim`, `responsive-audit`, `padding-sweep`,
`hero-overlap` — 340 UI checks wired into `npm run check-ui`.

**Shipped:** `main` = `2a23058`, deployment `dpl_EBUHpvHVdA7zNtDgZZrR8gbfaxQB`
READY / PROMOTED at `homeschoolads.vercel.app`.
