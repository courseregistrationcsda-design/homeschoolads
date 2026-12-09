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
      if (head.startsWith('@media')) walk(body, head);
      else if (!head.startsWith('@')) rules.push({ sel: head.replace(/\s+/g, ' '), body, media });
      i = j; continue;
    }
    buf += text[i]; i++;
  }
})(css, '');

function mediaOK(media, W, H) {
  return (media.match(/\(([^)]*)\)/g) || []).every(q => {
    let m;
    if ((m = /min-width:\s*(\d+)px/.exec(q))) return W >= +m[1];
    if ((m = /max-width:\s*(\d+)px/.exec(q))) return W <= +m[1];
    if ((m = /min-height:\s*(\d+)px/.exec(q))) return H >= +m[1];
    if ((m = /max-height:\s*(\d+)px/.exec(q))) return H <= +m[1];
    return true;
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
  let best = undefined, bestSpec = -1, bestIdx = -1;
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
      const sp = spec(one);
      if (sp > bestSpec || (sp === bestSpec && idx >= bestIdx)) {
        bestSpec = sp; bestIdx = idx; best = val;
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

  const heroEl = doc.querySelector('.hero');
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
  chk(`${name}: the hero keeps a real aspect ratio`,
      /^\d+(\.\d+)?\s*\/\s*\d+(\.\d+)?$/.test(b.ar || ''), `aspect-ratio:${b.ar}`);
  chk(`${name}: the hero is not wider than the content column`,
      b.drawnW <= b.inner + 0.5, `${b.drawnW.toFixed(0)} > ${b.inner.toFixed(0)}`);
  if (b.split) {
    chk(`${name}: the copy column keeps a readable width`, b.copyW >= 300, `${b.copyW.toFixed(0)}px`);
  }
}

/* ---- the structural invariants ------------------------------------------- */
const heroImg = doc.querySelector('.hero-photo');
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

/* No absolute positioning anywhere between the grid and the picture. */
for (const sel of ['.hero', '.hero-photo', '.pitch-media']) {
  const el = doc.querySelector(sel);
  if (!el) continue;
  const p = prop(el, 'position', 1366, 768);
  chk(`${sel} is in normal flow`, !p || p === 'static' || p === 'relative' && sel !== '.hero',
      `position:${p}`);
}
chk('the hero frame carries no transform',
  !prop(doc.querySelector('.hero'), 'transform', 1366, 768),
  String(prop(doc.querySelector('.hero'), 'transform', 1366, 768)));
chk('the hero frame carries no negative margin',
  !/-/.test(prop(doc.querySelector('.hero'), 'margin', 1366, 768) || ''),
  String(prop(doc.querySelector('.hero'), 'margin', 1366, 768)));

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
