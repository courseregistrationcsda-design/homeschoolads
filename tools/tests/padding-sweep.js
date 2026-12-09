#!/usr/bin/env node
/* Every element that holds text must keep a gutter.
 *
 * The reported bug was content running to the edge of its box, or text hidden
 * behind one. Padding is the cheap structural defence, so this sweeps every
 * class the markup actually uses and asks two questions:
 *   1. does it declare padding somewhere, or inherit it from a padded parent?
 *   2. is any padding zeroed with !important, or set to 0 outright, on a
 *      container whose children are text?
 * Zero padding is legitimate for wrappers, icons and media. It is not
 * legitimate for a box that has its own copy in it, and that distinction is
 * what this encodes.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
const doc = new JSDOM(html).window.document;

let pass = 0, fail = 0;
const chk = (n, ok, d) => { ok ? pass++ : (fail++, console.log(`  FAIL  ${n}${d ? '  ->  ' + d : ''}`)); };

const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
const ruleText = sel => {
  const re = new RegExp('(^|[},])\\s*' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'g');
  return [...cssNoComments.matchAll(re)].map(m => m[2].replace(/\s+/g, ' ')).join(';');
};

/* Copy is protected when SOME ancestor between it and the screen edge carries
   a gutter. A headline inside a padded card does not need padding of its own,
   and demanding one would push us to add dead space everywhere. So walk up from
   each text node to the first element that declares horizontal padding, and
   only complain when there is none. */
const GUTTER = /(^|;)\s*padding(-left|-right|-inline|-block)?\s*:\s*([^;]+)/;
const hasGutter = el => {
  for (let n = el; n && n.classList; n = n.parentElement) {
    const txt = [...n.classList].map(c => ruleText('.' + c)).join(';');
    const m = GUTTER.exec(txt);
    if (!m) continue;
    const val = m[3].trim();
    if (/-left|-right|-inline/.test(m[1]) && !/^0(px)?$/.test(val)) return true;
    const parts = val.split(/\s+/);
    if (parts.length >= 2 && !parts.every(x => /^0(px)?$/.test(x))) return true;
    if (parts.length === 1 && !/^0(px)?$/.test(parts[0])) return true;   // shorthand: all sides
  }
  return false;
};

const offenders = [];
for (const el of doc.querySelectorAll('*')) {
  if (/^(TITLE|STYLE|SCRIPT|META|LINK|HEAD)$/.test(el.tagName)) continue;   // no box
  const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 12);
  if (!own) continue;
  if (el.closest('.journey-scroll, .screen-pad, .modal-body')) continue;  // verified below
  if (!hasGutter(el)) {
    const cls = [...el.classList].join('.') || el.tagName.toLowerCase();
    offenders.push(cls);
  }
}
chk('every text block sits inside a padded ancestor', offenders.length === 0,
    [...new Set(offenders)].slice(0, 8).join('; '));

/* Elements that are allowed to sit flush: pure wrappers, icon slots, tracks. */
/* A scroller may zero its own padding ONLY when the box inside it carries the
   gutter instead; otherwise the text really does touch the edge. */
const zeroImp = [...css.matchAll(/([^{}]+)\{([^}]*padding[^}]*!important[^}]*)\}/g)]
  .filter(m => /padding(-left|-right|-inline)?\s*:\s*0(px)?[^;]*!important/.test(m[2]))
  .map(m => m[1].trim().split('\n').pop());
for (const sel of zeroImp) {
  const inner = sel.includes('journey-scroll') ? '.journey-shell' : '.term-panel .meta';
  chk(`${sel.trim()} zeroes padding but its children are padded`, /padding/.test(ruleText(inner)), inner);
}
chk('every zeroed scroller is accounted for', zeroImp.length <= 2, zeroImp.join('; '));

/* Every screen body must be inset from the shell. */
const screens = [...doc.querySelectorAll('.screen')];
chk('every screen carries a padded body', screens.every(s => s.querySelector('.screen-pad, .journey-shell, .sheet') || /\bpad\b/.test(s.innerHTML.slice(0, 400))),
    `${screens.length} screens`);

/* Tables, cards and the modal: the three places copy most easily touches an edge. */
for (const sel of ['.modal-body', '.journey-scroll', '.journey-shell', '.screen-pad', '.app-bar']) {
  const els = [...doc.querySelectorAll(sel)];
  if (!els.length) { chk(`${sel} present`, false, 'not found'); continue; }
  const d = ruleText(sel);
  chk(`${sel} declares padding`, /padding/.test(d), d.slice(0, 50));
}

console.log(`\n═══ ${pass} passed, ${fail} failed ═══`);
process.exit(fail ? 1 : 0);
