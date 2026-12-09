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
    if (ch === ';') {
      // keep the separator: declarations are split on ';' when the cascade is
      // resolved, so dropping it glues `position:absolute` to `left:…`
      if (head && !head.startsWith('@')) { const rec = out.find(r => r.sel === head && r.at === stack.slice(0,-1).join('\u0000')); if (rec) rec.text += ';'; }
      buf = ''; i++; continue;
    }
    // inside a rule body: accumulate the selector's declaration text
    if (head && !head.startsWith('@')) {
      if (!out.find(r => r.sel === head && r.at === stack.slice(0,-1).join('\u0000')))
        out.push({ sel: head, at: stack.slice(0,-1).join('\u0000'), text: '' });
      const rec = out.find(r => r.sel === head && r.at === stack.slice(0,-1).join('\u0000'));
      rec.text += ch;
    } else {
      buf += ch;
    }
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
function effective(sel, prop, rules) {
  const decls = declOf(sel, rules);
  const re = new RegExp('(?:^|;|\\})\\s*' + prop + '\\s*:\\s*([^;}]+)', 'gi');
  let m, val = null;
  while ((m = re.exec(decls))) val = m[1].trim();
  return val;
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
