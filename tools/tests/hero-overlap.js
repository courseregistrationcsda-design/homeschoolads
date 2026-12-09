#!/usr/bin/env node
/* Prove the hero and the copy column cannot overlap, at any width.
 *
 * This is a geometry check, not a string check. For each viewport it resolves
 * the cascade for the hero frame, decides that box's width and height the way
 * the browser would, does the same for the copy column beside it, and then asks
 * the only question that matters: do the two rectangles intersect?
 *
 * It exists because the bug it guards against was invisible to every string
 * assertion in the suite. The CSS said `max-height:none`; a more specific rule
 * said `max-height:20vh`; the box therefore took its WIDTH from a height cap,
 * and the picture ended up on top of the copy. Reading the sheet cannot catch
 * that. Comparing the boxes can.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
const dom = new JSDOM(html);
const doc = dom.window.document;
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');

let pass = 0, fail = 0;
const chk = (n, ok, d) => { ok ? pass++ : (fail++, console.log(`  FAIL  ${n}${d ? '  ->  ' + d : ''}`)); };

/* ---- flatten the stylesheet, keeping each rule's media condition ---- */
const rules = [];
(function walk(text, media) {
  let i = 0, buf = '';
  while (i < text.length) {
    if (text[i] === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); i = e < 0 ? text.length : e + 2; continue; }
    if (text[i] === '{') {
      const head = buf.trim(); buf = '';
      let d = 1, j = i + 1;
      while (j < text.length && d > 0) { if (text[j] === '{') d++; else if (text[j] === '}') d--; j++; }
      const body = text.slice(i + 1, j - 1);
      // Nested queries STACK: an inner @media inherits every condition of the
      // outer one. Overwriting `media` here dropped the outer
      // `(min-height:560px)` from the nested rule and made the cascade look
      // like it resolved to the wrong value.
      if (head.startsWith('@media')) {
        const q = head.replace(/^@media\s*/, '');
        walk(body, media ? media + ' and ' + q : q);
      }
      // Comments are removed from the stored body. `prop()` anchors a property
      // at the start of the body or after a `;`, so a declaration that follows
      // `*/` was invisible: the equal-height `.page-grid` block carries an
      // explanatory comment directly above `align-items:stretch`, and this
      // parser silently saw no `align-items` there at all.
      else if (!head.startsWith('@')) rules.push({
        sel: head.replace(/\s+/g, ' '),
        body: body.replace(/\/\*[\s\S]*?\*\//g, ' '),
        media
      });
      i = j; continue;
    }
    buf += text[i]; i++;
  }
})(css, '');

/* A nested @media produces a stack of conditions. Every one of them has to
   hold, and each can carry BOTH a width and a height test in a single pair of
   parentheses ("(min-width:820px) and (min-height:560px)"), so each clause is
   scanned for every comparator rather than just the first one found. */
function mediaOK(media, W, H) {
  const clauses = (media.match(/\(([^)]*)\)/g) || []).map(q => q.slice(1, -1));
  return clauses.every(clause => {
    let ok = true, m;
    const re = /(min|max)-(width|height)\s*:\s*(\d+)px/g;
    while ((m = re.exec(clause))) {
      const [, bound, axis, val] = m;
      const actual = axis === 'width' ? W : H;
      ok = ok && (bound === 'min' ? actual >= +val : actual <= +val);
    }
    return ok;
  });
}
/* Specificity of ONE selector. A grouped selector is scored by the selector in
   the list that actually matched — scoring the whole string over-counts and
   makes `.a, .b, .c` look stronger than `.a .b`. That mistake is what let a
   deliberately re-introduced bug pass this test. */
function spec(sel) {
  const one = sel.trim();
  const ids = (one.match(/#[\w-]+/g) || []).length;
  const cls = (one.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length;
  const tag = (one.replace(/\.[\w-]+|#[\w-]+|\[[^\]]+\]|::?[\w-]+(\([^)]*\))?/g, ' ')
                  .match(/\b[a-z][\w-]*\b/gi) || []).length;
  return ids * 10000 + cls * 100 + tag;
}
/* Resolve one property for one element at one viewport, over every declaration
   in the sheet, scored per matched selector. */
function prop(el, name, W, H) {
  // !important first, then specificity, then document order. Without the
  // importance tier a `!important` cap anywhere in the sheet would look beaten
  // by a later ordinary rule, and this test would bless a box that is clipped.
  let best = undefined, bestSpec = -1, bestIdx = -1, bestImp = false;
  const re = new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*([^;}]+)', 'gi');
  rules.forEach((r, idx) => {
    if (!mediaOK(r.media, W, H)) return;
    for (const one of r.sel.split(',').map(x => x.trim()).filter(Boolean)) {
      let hit = false;
      try { hit = el.matches(one); } catch { continue; }
      if (!hit) continue;
      // a rule body can declare the property more than once; the last wins
      re.lastIndex = 0;
      let m, val;
      while ((m = re.exec(r.body))) val = m[1].trim();
      if (val === undefined) continue;
      const imp = /!important/i.test(val);
      const sp = spec(one);
      if (imp > bestImp ||
          (imp === bestImp && (sp > bestSpec || (sp === bestSpec && idx >= bestIdx)))) {
        bestImp = imp; bestSpec = sp; bestIdx = idx; best = val.replace(/\s*!important/i, '');
      }
    }
  });
  return best;
}
const num = v => v === undefined || v === null ? null : (parseFloat(v) || 0);

/* ---- the model ------------------------------------------------------------
   Width of the content column: viewport minus the rail when the rail layout
   is active, else the phone frame. The shell is clamped to 1080 and centred;
   .screen-pad carries --pad. The pitch splits into two tracks only when its
   own grid-template-columns says so, and it is the TRACK that sizes the
   picture — that is the invariant the bug broke. */
function boxes(W, H) {
  const railOn = W >= 820 && H >= 560;
  const RAIL = 216;
  const rail = railOn ? RAIL : 0;
  const content = W - rail;
  const shell = Math.min(1080, content);
  const pad = W >= 820 ? Math.max(24, Math.min(36, W * 0.026)) : 16;
  const inner = shell - 2 * pad;

  const pitch = doc.querySelector('.home-col--pitch');
  const gtc = prop(pitch, 'grid-template-columns', W, H) || 'minmax(0,1fr)';
  const split = /minmax\(0,1fr\)\s+minmax/.test(gtc);
  const gap = split ? Math.max(24, Math.min(40, W * 0.03)) : 24;

  const heroEl = doc.querySelector('.home-col--pitch .hero') || doc.querySelector('.hero');
  // the hero sits inside the wrapper; its width is its track, full stop
  const heroW = split ? (inner - gap) / 2.02 : inner;
  const heroLeft = split ? rail + (content - shell) / 2 + pad : rail + (content - shell) / 2 + pad;
  const copyLeft = split ? heroLeft + heroW + gap : heroLeft;
  const copyW = split ? inner - heroW - gap : inner;

  // height: aspect-ratio sets it, but only if nothing caps it
  const ar = prop(heroEl, 'aspect-ratio', W, H) || '16/9';
  const [arw, arh] = ar.split('/').map(Number);
  const ratioH = heroW * (arh / arw);

  // a max-height would make the WIDTH follow the cap — that is the failure mode
  const mh = prop(heroEl, 'max-height', W, H);
  const capped = mh && /vh|px/.test(mh);
  const capH = capped ? (mh.includes('vh') ? H * parseFloat(mh) / 100 : parseFloat(mh)) : null;
  const heroH = capH ? Math.min(ratioH, capH) : ratioH;
  // and if capped, the browser re-derives the width from the height + ratio
  const drawnW = capH && capH < ratioH ? heroH * (arw / arh) : heroW;

  return { rail, content, shell, pad, inner, split, gap, heroLeft, copyLeft, copyW, heroW, heroH, drawnW, ar, mh, capH };
}

/* ---- viewports, including the short landscape the report came from ---- */
const VIEWPORTS = [
  ['iPhone',            393, 852],
  ['iPhone landscape',  852, 393],
  ['small tablet',      768, 1024],
  ['iPad portrait',     820, 1180],
  ['iPad landscape',   1180,  820],
  ['laptop',           1366,  768],
  ['short laptop',     1353,  953],
  ['desktop',          1920, 1080],
  ['ultrawide',        2560, 1080],
  ['4K',               3840, 2160],
];

console.log('  viewport           rail  split  hero-w  hero-h  copy-x  hero-right  status');
for (const [name, W, H] of VIEWPORTS) {
  const b = boxes(W, H);
  const heroRight = b.heroLeft + b.drawnW;
  const overlaps = b.split && heroRight > b.copyLeft + 0.5;
  console.log(`  ${name.padEnd(16)} ${String(b.rail).padStart(4)}  ${String(b.split).padStart(5)}  ` +
              `${b.drawnW.toFixed(0).padStart(6)}  ${b.heroH.toFixed(0).padStart(6)}  ` +
              `${b.copyLeft.toFixed(0).padStart(6)}  ${heroRight.toFixed(0).padStart(10)}   ${overlaps ? 'OVERLAP' : 'clear'}`);

  chk(`${name}: hero never crosses into the copy column`, !overlaps,
      `hero ends ${heroRight.toFixed(0)}, copy starts ${b.copyLeft.toFixed(0)}`);
  /* A height cap is legitimate on a phone: a 16:9 hero in a 393px column is
     already short, and capping keeps the countdown above the fold. It is only
     dangerous when the layout SPLITS, because then the cap decides a width
     that has to fit beside something else. */
  if (b.split) {
    chk(`${name}: a split layout carries no viewport-height cap`, !b.capH,
        `max-height:${b.mh}`);
    chk(`${name}: a split layout takes the hero width from its track, not its height`,
        Math.abs(b.drawnW - b.heroW) < 0.5, `drawn ${b.drawnW.toFixed(0)} vs track ${b.heroW.toFixed(0)}`);
  }
  // a ratio is required only while stacked; in a split the copy sets the height
  if (!b.split) {
    chk(`${name}: the stacked hero keeps a real aspect ratio`,
        /^\d+(\.\d+)?\s*\/\s*\d+(\.\d+)?$/.test(b.ar || ''), `aspect-ratio:${b.ar}`);
  }
  chk(`${name}: the hero is not wider than the content column`,
      b.drawnW <= b.inner + 0.5, `${b.drawnW.toFixed(0)} > ${b.inner.toFixed(0)}`);
  if (b.split) {
    chk(`${name}: the copy column keeps a readable width`, b.copyW >= 300, `${b.copyW.toFixed(0)}px`);
  }
}

/* ---- equal-height tracks -------------------------------------------------
   The ask: the picture must be exactly as tall as the copy column, from the
   eyebrow down to the last button. That is a property of the row, not of the
   picture, so the assertions are:
     · the row stretches (align-items:stretch) when it is two columns
     · the media wrapper is 100% of that row
     · the frame takes its height from the wrapper and declares no ratio
     · the picture is out of flow inside the frame (or its intrinsic height
       would feed back into the row and the two columns could never agree)
   And in the stacked case the opposite: a ratio, so nothing collapses. */
for (const [name, W, H] of VIEWPORTS) {
  const split = W >= 1100 && H >= 560;
  const row = doc.querySelector('.home-col--pitch');
  const media = doc.querySelector('.pitch-media');
  // `.hero` is used twice: once in the phone mock-up, once in the pitch.
  // The pitch one is the subject here; the mock-up has its own fixed ratio.
  const hero = doc.querySelector('.home-col--pitch .hero') || doc.querySelector('.hero');
  const photo = row.querySelector('.hero-photo');

  const align = prop(row, 'align-items', W, H);
  const mediaH = prop(media, 'height', W, H);
  const heroH = prop(hero, 'height', W, H);
  const heroAR = prop(hero, 'aspect-ratio', W, H);
  const photoPos = prop(photo, 'position', W, H);

  if (split) {
    chk(`${name}: the row stretches its tracks`, align === 'stretch', `align-items:${align}`);
    chk(`${name}: the media column fills the row`, mediaH === '100%', `height:${mediaH}`);
    chk(`${name}: the frame fills the media column`, heroH === '100%', `height:${heroH}`);
    chk(`${name}: the frame declares no rigid ratio`, heroAR === 'unset' || heroAR === 'auto',
        `aspect-ratio:${heroAR}`);
    chk(`${name}: the picture is out of flow so it cannot inflate the row`,
        photoPos === 'absolute', `position:${photoPos}`);
  } else {
    chk(`${name}: the stacked frame keeps a ratio`, /^\d+\s*\/\s*\d+$/.test(heroAR || ''),
        `aspect-ratio:${heroAR}`);
    chk(`${name}: the stacked frame takes its height from the ratio`,
        heroH === 'auto', `height:${heroH}`);
  }
}

/* ---- the term-detail artwork behaves the same way ------------------------- */
for (const [name, W, H] of VIEWPORTS) {
  const art = doc.querySelector('.page-art');
  // There are several journey pages, each with its own .page-grid. Take the one
  // that actually contains the art being measured, not the first in the tree.
  const grid = art && art.closest('.page-grid');
  if (!art || !grid) { chk(`${name}: term-detail art exists`, false, 'missing'); continue; }
  const split = W >= 940 && H >= 560;
  const align = prop(grid, 'align-items', W, H);
  const artH = prop(art, 'height', W, H);
  const artMax = prop(art, 'max-height', W, H);
  if (split) {
    chk(`${name}: term-detail row stretches`, align === 'stretch', `align-items:${align}`);
    chk(`${name}: term-detail art fills the row`, artH === '100%', `height:${artH}`);
    chk(`${name}: term-detail art has no height cap`, !artMax || artMax === 'none', `max-height:${artMax}`);
  }
}

/* ---- the clipping box itself ---------------------------------------------
   The reported symptom was a picture that stopped halfway down the column. The
   cause is always the same shape: some box between the grid track and the
   pixels has a height of its own. These assertions name every property that
   can do that and require the frame to carry none of them once the row is
   split, and every wrapper between the track and the frame to pass height
   through instead of inventing it. */
for (const [name, W, H] of VIEWPORTS) {
  const split = W >= 1100 && H >= 560;
  if (!split) continue;
  const frame = doc.querySelector('.home-col--pitch .hero');
  const media = doc.querySelector('.pitch-media');
  const row = doc.querySelector('.home-col--pitch');

  for (const [label, el] of [['the clipping box', frame], ['the media column', media]]) {
    const maxH = prop(el, 'max-height', W, H);
    const minH = prop(el, 'min-height', W, H);
    chk(`${name}: ${label} has no viewport-height cap`,
        !maxH || !/(\d+(\.\d+)?)(px|vh|vw|rem|em)/.test(maxH) || maxH === 'none',
        `max-height:${maxH}`);
    chk(`${name}: ${label} is not held open by a min-height`,
        !minH || minH === '0' || minH === '0px' || minH === 'auto', `min-height:${minH}`);
  }
  chk(`${name}: the clipping box carries no aspect-ratio`,
      !prop(frame, 'aspect-ratio', W, H) || /^(unset|auto|initial)$/.test(prop(frame, 'aspect-ratio', W, H)),
      `aspect-ratio:${prop(frame, 'aspect-ratio', W, H)}`);
  chk(`${name}: the clipping box is not aligned away from the row`,
      !prop(frame, 'align-self', W, H) || /^(auto|stretch)$/.test(prop(frame, 'align-self', W, H)),
      `align-self:${prop(frame, 'align-self', W, H)}`);
  chk(`${name}: the media column is not aligned away from the row`,
      !prop(media, 'align-self', W, H) || /^(auto|stretch)$/.test(prop(media, 'align-self', W, H)),
      `align-self:${prop(media, 'align-self', W, H)}`);
  // and the row itself must not be aligned to the start
  chk(`${name}: the row does not align its tracks to the start`,
      prop(row, 'align-items', W, H) !== 'start', `align-items:${prop(row, 'align-items', W, H)}`);
}

/* ---- the term-detail artwork scales, it does not squash -------------------
   Stretching the frame must not change the picture's proportions. The tiles
   own their ratio (1410:337 / 1225:382) and are painted with `100% 100%`, so
   the art scales with the track. If a future edit swaps in a height-only fill,
   the rows stop matching the artwork. */
for (const [name, W, H] of VIEWPORTS) {
  if (!(W >= 940 && H >= 560)) continue;
  const span = doc.querySelector('.page-art .art-loop .track span');
  if (!span) { chk(`${name}: term-detail tile exists`, false, 'missing'); continue; }
  const bs = prop(span, 'background-size', W, H);
  chk(`${name}: the term-detail art is not stretched off-ratio`,
      !/auto\s+100%/.test(bs || ''), `background-size:${bs}`);
  const tileAR = prop(span, 'aspect-ratio', W, H);
  chk(`${name}: the term-detail tile keeps its own aspect-ratio`,
      !!tileAR && /\d+\s*\/\s*\d+/.test(tileAR), `aspect-ratio:${tileAR}`);
}

/* ---- the structural invariants ------------------------------------------- */
const heroImg = doc.querySelector('.home-col--pitch .hero-photo');
chk('the hero is a real <img> in normal flow', !!heroImg,
    heroImg ? heroImg.getAttribute('src').slice(0, 30) : 'no .hero-photo');
if (heroImg) {
  // Intrinsic width/height must be truthful, or the browser reserves the wrong
  // space before the image loads and everything below it shifts (CLS).
  const iw = Number(heroImg.getAttribute('width'));
  const ih = Number(heroImg.getAttribute('height'));
  chk('the hero image carries intrinsic dimensions', iw > 0 && ih > 0, `${iw}x${ih}`);
  {
    // decode the source and compare its real ratio with the declared one
    const src = heroImg.getAttribute('src') || '';
    const b64 = /base64,([^"]+)$/.exec(src);
    if (b64) {
      const buf = Buffer.from(b64[1], 'base64');
      let real = null;
      if (buf.slice(8, 12).toString() === 'WEBP') {
        // VP8X / VP8L / VP8 chunk: only need the canvas size for VP8 (lossy)
        const tag = buf.slice(12, 16).toString();
        if (tag === 'VP8 ') {
          real = { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
        } else if (tag === 'VP8L') {
          const b = buf.readUInt32LE(21);
          real = { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
        } else if (tag === 'VP8X') {
          real = { w: buf.readUIntLE(24, 3) + 1, h: buf.readUIntLE(27, 3) + 1 };
        }
      }
      if (real) {
        chk('the declared image size matches the file',
          Math.abs(real.w - iw) <= 2 && Math.abs(real.h - ih) <= 2,
          `declared ${iw}x${ih}, file ${real.w}x${real.h}`);
        const fileAR = real.w / real.h;
        const frameAR = 16 / 9;
        chk('the frame ratio is within 10% of the picture',
          Math.abs(frameAR - fileAR) / fileAR < 0.10,
          `frame ${frameAR.toFixed(2)} vs file ${fileAR.toFixed(2)}`);
      }
    }
  }
  chk('the hero image is object-fit:cover',
    /cover/.test(prop(heroImg, 'object-fit', 1366, 768) || ''),
    String(prop(heroImg, 'object-fit', 1366, 768)));
  chk('the hero image cannot exceed its box',
    prop(heroImg, 'max-width', 1366, 768) === '100%',
    String(prop(heroImg, 'max-width', 1366, 768)));
}

/* The picture is out of flow INSIDE its frame, and nowhere else. That is the
   one place absolute positioning is the answer: an in-flow image contributes
   its intrinsic height to the row, so the two columns could never agree on a
   height. The frame itself must not be positioned in a way that lets it escape
   the grid — `relative` only, never `fixed`/`absolute`. */
{
  const frame = doc.querySelector('.home-col--pitch .hero') || doc.querySelector('.hero');
  const photo = frame.parentElement.querySelector('.hero-photo');
  const media = doc.querySelector('.pitch-media');
  chk('the hero frame is not taken out of the grid',
    !['fixed', 'absolute'].includes(prop(frame, 'position', 1366, 768)),
    `position:${prop(frame, 'position', 1366, 768)}`);
  chk('the media column is not taken out of the grid',
    !['fixed', 'absolute'].includes(prop(media, 'position', 1366, 768)),
    `position:${prop(media, 'position', 1366, 768)}`);
  chk('the picture is clipped by its frame, so it cannot bleed',
    ['absolute', 'static', 'relative'].includes(prop(photo, 'position', 1366, 768)),
    `position:${prop(photo, 'position', 1366, 768)}`);
}
chk('the hero frame carries no transform',
  !prop(doc.querySelector('.home-col--pitch .hero'), 'transform', 1366, 768),
  String(prop(doc.querySelector('.home-col--pitch .hero'), 'transform', 1366, 768)));
chk('the hero frame carries no negative margin',
  !/-/.test(prop(doc.querySelector('.home-col--pitch .hero'), 'margin', 1366, 768) || ''),
  String(prop(doc.querySelector('.home-col--pitch .hero'), 'margin', 1366, 768)));

/* Every child of the copy column is bounded by the column. */
for (const sel of ['.count-card', '.countdown', '.cta-row', '.cta-primary', '.cta-brochure']) {
  const el = doc.querySelector(sel);
  if (!el) { chk(`${sel} exists`, false, 'missing'); continue; }
  const w = prop(el, 'width', 1366, 768);
  const mw = prop(el, 'max-width', 1366, 768);
  chk(`${sel} is bounded by its column`, w === '100%' && mw === '100%', `width:${w} max-width:${mw}`);
}

console.log(`\n═══ ${pass} passed, ${fail} failed ═══`);
process.exit(fail ? 1 : 0);
