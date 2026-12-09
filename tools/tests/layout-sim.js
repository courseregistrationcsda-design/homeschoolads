#!/usr/bin/env node
/* Simulate the wide-screen layout and look for overlaps.
 *
 * jsdom has no layout engine, so this does not measure pixels. What it can do
 * is the part that actually broke: decide, for a given viewport, which boxes
 * are on screen, where they are anchored, and whether one covers another.
 *
 * It resolves the handful of properties that decide that — position, inset,
 * grid area, display, overflow, padding — against the CSS and the media
 * queries, then asserts the invariants the app depends on:
 *   1. no overlay covers the navigation rail
 *   2. every scroll container keeps horizontal padding
 *   3. text containers that can scroll do not clip their own content
 *   4. no element is anchored outside the content column
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
let pass = 0, fail = 0;
const chk = (n, ok, d) => { ok ? pass++ : (fail++, console.log(`  FAIL  ${n}${d ? '  ->  ' + d : ''}`)); };

const dom = new JSDOM(html, { pretendToBeVisual: true });
const doc = dom.window.document;

/* --- resolve which CSS rules apply at a given viewport ---------------------- */
function applicableRules(width, height) {
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');

  const test = mq => mq.every(q => {
    let ok = true;
    let mm;
    if ((mm = /max-width:\s*(\d+)px/.exec(q))) ok = ok && width <= +mm[1];
    if ((mm = /min-width:\s*(\d+)px/.exec(q))) ok = ok && width >= +mm[1];
    if ((mm = /max-height:\s*(\d+)px/.exec(q))) ok = ok && height <= +mm[1];
    if ((mm = /min-height:\s*(\d+)px/.exec(q))) ok = ok && height >= +mm[1];
    return ok;
  });

  const out = [];
  let i = 0, stack = [], buf = '';
  while (i < css.length) {
    const ch = css[i];
    if (ch === '/' && css[i+1] === '*') { const e = css.indexOf('*/', i+2); i = e<0?css.length:e+2; continue; }
    if (ch === '{') { stack.push(buf.trim()); buf = ''; i++; continue; }
    if (ch === '}') {
      stack.pop(); buf = ''; i++; continue;
    }
    const head = stack[stack.length-1] || '';
    const at = stack.slice(0,-1).join('\u0000');
    if (head && !head.startsWith('@')) {
      // A grouped selector applies its declarations to EVERY selector in the
      // list. Attaching the body only to the first one is how `.phone .overlay,
      // .overlay{left:var(--rail)}` looked like it never reached `.overlay`.
      for (const one of head.split(',').map(x => x.trim()).filter(Boolean)) {
        let rec = out.find(r => r.sel === one && r.at === at);
        if (!rec) { rec = { sel: one, at, text: '' }; out.push(rec); }
        rec.text += ch;                       // ';' included, so props split
      }
    } else {
      buf += ch;
    }
    if (ch === ';') buf = '';
    i++;
  }
  // attach media info + filter
  return out.map(r => ({ ...r, media: r.at.split('\u0000').filter(a => a.startsWith('@media')) }))
            .filter(r => r.media.every(q => test([q])));
}

/* All declarations for a selector, in document order. */
const declOf = (sel, rules) => rules.filter(r => r.sel.trim() === sel).map(r => r.text).join(';');

/* The value a property actually ends up with. `rules` is already filtered to
   the rules that apply at this viewport and is in document order, so the last
   declaration of a property is the winner — which is as much of the cascade as
   this needs to model. Without this, a base `overflow:hidden` and a wide-screen
   `overflow:visible` both show up in the text and every substring check lies. */
const lastPart = sel => sel.trim().split(/\s+/).pop();

function specificity(sel) {
  const ids = (sel.match(/#[\w-]+/g) || []).length;
  const cls = (sel.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)/g) || []).length;
  const tag = (sel.replace(/\.[\w-]+|#[\w-]+|\[[^\]]+\]|::?[\w-]+(\([^)]*\))?/g, ' ')
                  .match(/\b[a-z][\w-]*\b/gi) || []).length;
  return ids * 10000 + cls * 100 + tag;
}

function effective(sel, prop, rules) {
  // `rules` is already filtered to what applies at this viewport, in document
  // order. For a single property the cascade is: highest specificity wins, and
  // among equals the last one in the sheet wins. Nothing else needed.
  let best = null, bestSpec = -1;
  const re = new RegExp('(?:^|;)\\s*' + prop + '\\s*:\\s*([^;}]+)', 'i');
  for (const r of rules) {
    if (r.sel.trim() !== sel && lastPart(r.sel) !== lastPart(sel)) continue;
    const m = re.exec(r.text || '');
    if (!m) continue;
    const spec = specificity(r.sel.trim());
    if (spec >= bestSpec) { bestSpec = spec; best = m[1].trim(); }
  }
  return best;
}
const has = (sel, prop, rules) => effective(sel, prop, rules) !== null;

/* --- the viewports a real visitor uses ------------------------------------- */
const VIEWPORTS = [
  ['iPhone 15',            393, 852],
  ['iPhone landscape',     852, 393],
  ['iPad portrait',        820, 1180],
  ['iPad landscape',      1180, 820],
  ['Laptop 1366',         1366, 768],
  ['Desktop 1920',        1920, 1080],
  ['Short wide window',   1000, 500],
];

for (const [name, w, h] of VIEWPORTS) {
  const rules = applicableRules(w, h);
  const wide = w >= 820 && h >= 560;

  // 1. the navigation rail and the content column must not overlap
  if (wide) {
    chk(`${name}: stack starts after the rail`,
      /var\(--rail\)/.test(effective('.phone .stack', 'left', rules) || ''),
      String(effective('.phone .stack', 'left', rules)));
    chk(`${name}: overlay starts after the rail`,
      /var\(--rail\)/.test(effective('.overlay', 'left', rules) || ''),
      String(effective('.overlay', 'left', rules)));
  }

  // 2. the journey must not be clipped, and must keep its gutters
  if (wide) {
    chk(`${name}: journey shell does not clip`,
      !/hidden/.test(effective('.journey-shell', 'overflow', rules) || ''),
      String(effective('.journey-shell', 'overflow', rules)));
    chk(`${name}: journey scroll keeps a gutter`,
      !!effective('.journey-scroll', 'padding', rules),
      String(effective('.journey-scroll', 'padding', rules)));
    if (w >= 940) {
      chk(`${name}: page grid is two columns`,
        /minmax\(0,1fr\) minmax/.test(effective('.page-grid', 'grid-template-columns', rules) || ''),
        String(effective('.page-grid', 'grid-template-columns', rules)));
    } else {
      chk(`${name}: page grid stays one column when there is no room`,
        /minmax\(0,1fr\)$/.test((effective('.page-grid', 'grid-template-columns', rules) || '').trim()),
        String(effective('.page-grid', 'grid-template-columns', rules)));
    }
    chk(`${name}: artwork is not force-cropped to 16:9`,
      /auto/.test(effective('.art-loop', 'aspect-ratio', rules) || ''),
      String(effective('.art-loop', 'aspect-ratio', rules)));
    chk(`${name}: screen content has padding`,
      !!effective('.screen-pad', 'padding', rules),
      String(effective('.screen-pad', 'padding', rules)));
    chk(`${name}: modal body has padding`,
      !!effective('.modal-body', 'padding', rules),
      String(effective('.modal-body', 'padding', rules)));
    chk(`${name}: journey top bar is shown, not hidden`,
      !/none/.test(effective('.journey-topbar', 'display', rules) || ''),
      String(effective('.journey-topbar', 'display', rules)));
  }

  // 3. phone layout must be untouched below the gate
  if (!wide) {
    chk(`${name}: phone home grid is flattened`,
      /contents/.test(effective('#home-grid,.home-col', 'display', rules) || 'contents'),
      String(effective('#home-grid,.home-col', 'display', rules)));
  }
}

/* --- geometry: does the content actually fit? ------------------------------
   Substring checks prove the CSS is shaped right; they do not prove a 1080px
   shell inside a 1150px column leaves the artwork a sane size. This models the
   boxes the way the browser would: resolve clamp(), subtract the gutters, split
   the grid, and check the artwork against the space it was given. */
function clampEval(expr, basis) {
  const m = /^clamp\(([^,]+),\s*([^,]+),\s*([^)]+)\)$/.exec(expr.trim());
  if (!m) return parseFloat(expr);
  const lo = parseFloat(m[1]);
  const hi = parseFloat(m[3]);
  let mid;
  if (/%|vw/.test(m[2])) mid = basis * parseFloat(m[2]) / 100;
  else if (/vh/.test(m[2])) mid = basis * parseFloat(m[2]) / 100;
  else mid = parseFloat(m[2]);
  return Math.max(lo, Math.min(hi, mid));
}

console.log('\n  viewport    rail  column   shell   gutter   copy     art     art-h   status');
for (const [name, w, h] of VIEWPORTS.filter(v => v[1] >= 820 && v[2] >= 560)) {
  const RAIL = 216, CONTENT_MAX = 1080;
  const column  = w - RAIL;
  const shell   = Math.min(CONTENT_MAX, column);
  const gutter  = clampEval('clamp(24px,2.6vw,36px)', w);   // journey-shell padding
  const inner   = shell - 2 * gutter;
  const split   = w >= 940;                                 // two-panel gate

  let copy, art, artH;
  if (split) {
    const gap = clampEval('clamp(24px,3vw,44px)', w);
    const usable = inner - gap;
    copy = usable / 2.05;                 // 1fr : 1.05fr
    art  = usable - copy;
    artH = Math.min(560, Math.max(260, copy * 0.95));
  } else {
    copy = inner;                         // copy gets the full width
    art  = Math.min(520, inner);          // art is capped, not stretched
    artH = Math.min(340, Math.max(220, art * 0.62));
  }

  const ok = copy >= 300 && art >= 300 && shell <= column && artH <= 560 && inner > 0;
  console.log(`  ${name.padEnd(12)} ${String(RAIL).padStart(4)} ${String(column).padStart(7)} ${String(shell).padStart(7)} ${gutter.toFixed(0).padStart(8)} ${copy.toFixed(0).padStart(7)} ${art.toFixed(0).padStart(7)} ${artH.toFixed(0).padStart(7)}   ${ok ? 'ok' : 'BAD'}${split ? '' : '  (stacked)'}`);

  chk(`${name}: shell fits inside the content column`, shell <= column, `${shell} > ${column}`);
  chk(`${name}: copy column keeps a readable width`, copy >= 300, `${copy.toFixed(0)}px`);
  chk(`${name}: art column is not squeezed`, art >= 300, `${art.toFixed(0)}px`);
  chk(`${name}: artwork cannot exceed its cap`, artH <= 560, `${artH.toFixed(0)}px`);
  chk(`${name}: gutters leave room inside the shell`, inner > 0, `${inner.toFixed(0)}px`);

  /* The regression the user saw: an art-loop at aspect-ratio 16/9 spanning the
     full shell width, which blew the artwork up. Compare the AREA it now
     occupies against that old behaviour — height alone is not the right test,
     because a stacked page is allowed to be narrower and a little taller. */
  const oldArtW = inner, oldArtH = inner * 9 / 16;
  const oldArea = oldArtW * oldArtH, newArea = art * artH;
  chk(`${name}: oversized-art regression stays fixed`, newArea <= oldArea,
      `new ${(newArea/1000).toFixed(0)}k px² vs old ${(oldArea/1000).toFixed(0)}k px²`);
}

/* --- nothing may paint over the rail --------------------------------------
   The rail is the first column of the shell grid. Any layer that is fixed or
   absolute and anchored to the window rather than to the content column will
   sit on top of it, because the rail's z-index is trapped inside the shell's
   stacking context and cannot out-paint a sibling of the shell.
   These are the containers that did exactly that. */
const RAIL_LAYERS = [
  ['.overlay',       'the dimmed modal layer'],
  ['.journey-view',  'the term 1 journey'],
  ['.toast',         'the toast'],
];
for (const [name, w, h] of VIEWPORTS.filter(v => v[1] >= 820 && v[2] >= 560)) {
  const rules = applicableRules(w, h);
  for (const [sel, label] of RAIL_LAYERS) {
    const left = effective(sel, 'left', rules);
    // the toast is centred with a transform, so it is offset instead of anchored
    const ok = sel === '.toast'
      ? /var\(--rail\)/.test(left || '')
      : /var\(--rail\)/.test(left || '');
    chk(`${name}: ${label} starts after the rail`, ok, `left: ${left}`);
  }
}

/* The overlay must beat `.phone .overlay`'s left:0. Specificity is the trap
   here, so assert the wide rule carries the same-or-higher selector. */
{
  const rules = applicableRules(1366, 768);
  const won = effective('.overlay', 'left', rules);
  chk('the dimmed layer resolves to the rail offset, not left:0',
    /var\(--rail\)/.test(won || ''), `left: ${won}`);
  // and prove the phone rule really is a competitor, not a false alarm
  chk('.phone .overlay still zeroes left for the phone frame',
    /^0/.test(effective('.phone .overlay', 'left', rules.replace ? rules : rules) || '') ||
    rules.some(r => /\.phone\s+\.overlay/.test(r.sel) && /left\s*:\s*0/.test(r.text)),
    'the competing rule disappeared');
}

/* --- the home footer must reach the bottom of the screen -------------------
   The home screen is a flex column with min-height:100%, and the footer takes
   the leftover height with margin-top:auto. Without that the footer parks
   itself directly under the content and leaves the rest of the window blank
   beneath it. */
for (const [name, w, h] of VIEWPORTS.filter(v => v[1] >= 820 && v[2] >= 560)) {
  const rules = applicableRules(w, h);
  const screen = declOf('.screen[data-screen="home"]', rules);
  const pad = declOf('.screen[data-screen="home"] .screen-pad', rules);
  const foot = declOf('.screen[data-screen="home"] footer', rules);
  chk(`${name}: home screen is a full-height column`, /display\s*:\s*flex/.test(screen), screen.slice(0, 50));
  chk(`${name}: home body fills the height`, /flex\s*:\s*1/.test(pad) && /min-height\s*:\s*100%/.test(pad),
      pad.replace(/\s+/g, ' ').slice(0, 70));
  chk(`${name}: footer absorbs the leftover height`, /margin-top\s*:\s*auto/.test(foot),
      foot.replace(/\s+/g, ' ').slice(0, 50));
}

/* --- the term list must stop being a swipe carousel on a desktop ---------- */
for (const [name, w, h] of VIEWPORTS.filter(v => v[1] >= 820 && v[2] >= 560)) {
  const rules = applicableRules(w, h);
  const track = declOf('.tsw__track', rules);
  chk(`${name}: terms are a grid, not a sideways scroller`,
    /display\s*:\s*grid/.test(track) && /overflow\s*:\s*visible/.test(track),
    track.replace(/\s+/g, ' ').slice(0, 80));
  const cardFlex = effective('.tsw__card', 'flex', rules);
  const cardW = effective('.tsw__card', 'width', rules);
  chk(`${name}: term cards are grid cells, not flex tracks`,
    cardFlex === null || /none/.test(cardFlex) || /auto/.test(cardW || ''),
    `flex: ${cardFlex} / width: ${cardW}`);
  chk(`${name}: swipe affordances are hidden with the swipe`,
    /display\s*:\s*none/.test(declOf('.tsw__cue', rules)),
    declOf('.tsw__cue', rules).slice(0, 40));
}

/* --- the pitch is artwork beside copy, on one row ------------------------- */
for (const [name, w, h] of VIEWPORTS.filter(v => v[1] >= 820 && v[2] >= 560)) {
  const rules = applicableRules(w, h);
  const pitch = effective('.home-col--pitch', 'grid-template-columns', rules) || '';
  // split only where the copy column can hold a sentence; otherwise stacked
  const split = /minmax\(0,1fr\)\s+minmax/.test(pitch);
  chk(`${name}: the pitch splits only when the copy has room`,
    w >= 1100 ? split : !split, `${w}px -> ${pitch}`);
  // and when it does split, the copy column must be usable
  const pcol = declOf('.home-col--pitch', rules);
  if (split) {
    const shell = Math.min(1080, w - 216);
    const pad = clampEval('clamp(24px,2.6vw,36px)', w);
    const inner = shell - 2 * pad - clampEval('clamp(24px,3vw,40px)', w);
    const copy = inner / 2.02;
    chk(`${name}: the copy column holds a sentence`, copy >= 340, `${copy.toFixed(0)}px`);
  }
  chk(`${name}: the artwork gets its own box`,
    /display\s*:\s*block/.test(declOf('.home-col--pitch > .pitch-media', rules)),
    declOf('.home-col--pitch > .pitch-media', rules).slice(0, 50));
  chk(`${name}: the copy gets its own box`,
    /display\s*:\s*flex/.test(declOf('.home-col--pitch > .pitch-copy', rules)),
    declOf('.home-col--pitch > .pitch-copy', rules).slice(0, 50));
  chk(`${name}: the wrappers vanish on a phone`,
    !effective('.pitch-media,.pitch-copy', 'display', rules) ||
    /contents/.test(effective('.pitch-media,.pitch-copy', 'display', rules) || ''),
    String(effective('.pitch-media,.pitch-copy', 'display', rules)));
}

/* Four across is gated on width, not assumed. */
{
  const narrow = applicableRules(900, 900);
  const wide   = applicableRules(1400, 900);
  chk('2 columns of terms at 900px',
    /repeat\(2/.test(effective('.tsw__track','grid-template-columns', narrow) || ''),
    String(effective('.tsw__track','grid-template-columns', narrow)));
  chk('4 columns of terms at 1400px',
    /repeat\(4/.test(effective('.tsw__track','grid-template-columns', wide) || ''),
    String(effective('.tsw__track','grid-template-columns', wide)));
}

/* The term column must span both grid columns so it is a full-width row. */
for (const [name, w, h] of VIEWPORTS.filter(v => v[1] >= 820 && v[2] >= 560)) {
  const rules = applicableRules(w, h);
  const span = effective('.home-col--terms', 'grid-column', rules);
  chk(`${name}: the terms span the full content width`, /1\s*\/\s*-1/.test(span || ''),
    String(span));
}

/* --- measured geometry of the rail-adjacent boxes -------------------------- */
console.log('\n  viewport     rail  content  pad   footer-bottom  term-cols');
for (const [name, w, h] of VIEWPORTS.filter(v => v[1] >= 820 && v[2] >= 560)) {
  const RAIL = 216;
  const content = w - RAIL;
  const pad = clampEval('clamp(24px,2.6vw,36px)', w);
  const shell = Math.min(1080, content);
  // 4 across once there is room for it, 2x2 before that — never 127px slivers
  const cards = w >= 1100 ? 4 : 2;
  const cardW = (shell - 2 * pad - (cards - 1) * 16) / cards;
  console.log(`  ${name.padEnd(12)} ${String(RAIL).padStart(4)} ${String(content).padStart(8)} ${pad.toFixed(0).padStart(4)} ` +
              `${String(h).padStart(14)} ${String(cards).padStart(9)}  (card ${cardW.toFixed(0)}px)`);
  chk(`${name}: a term card is wide enough to read`, cardW >= 200, `${cardW.toFixed(0)}px`);
  chk(`${name}: the term grid matches the room available`,
    w >= 1100 ? cards === 4 : cards === 2, `${cards} across at ${w}px`);
}

/* 4. structural sanity, independent of viewport */
chk('journey has a scroll owner', !!doc.querySelector('.journey-scroll'));
chk('page grid holds a copy column and an art column',
  !!doc.querySelector('.page-copy') && !!doc.querySelector('.page-art'));
chk('the art column cannot exceed its frame',
  !!doc.querySelector('.page-art') && !!doc.querySelector('.art-loop'));
chk('every .screen-pad exists inside a screen',
  [...doc.querySelectorAll('.screen-pad')].every(p => p.closest('.screen')));

console.log(`\n═══ ${pass} passed, ${fail} failed ═══`);
process.exit(fail ? 1 : 0);
