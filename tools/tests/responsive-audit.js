#!/usr/bin/env node
/* Audit the stylesheet for rules that break the wide layout.
 *
 * The app began as a phone column, so a lot of CSS assumes a narrow, inset
 * canvas: overlays are position:absolute inside the shell, scroll areas carry
 * padding:0!important, grids are forced to one column, artwork is stretched to
 * 16:9. Any of those reaching a desktop produces the same class of bug —
 * content hidden behind a clipped shell, or an image far larger than its frame.
 *
 * This walks the CSS and reports, for every rule, which viewports it can
 * actually apply to. A rule that shapes the phone AND is unconditional is
 * flagged: that is exactly how the journey panel ended up with no padding on a
 * laptop.
 */
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');

let pass = 0, fail = 0;
const chk = (name, ok, detail) => {
  if (ok) { pass++; }
  else { fail++; console.log(`  FAIL  ${name}${detail ? '  ->  ' + detail : ''}`); }
};

/* --- a very small CSS block scanner: records each rule with its at-rule stack --- */
function scan(text) {
  const rules = [];
  let i = 0, buf = '', body = '', stack = [];
  while (i < text.length) {
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); i = e < 0 ? text.length : e + 2; continue; }
    if (ch === '{') {
      const head = buf.trim(); buf = '';
      stack.push(head);
      if (head.startsWith('@')) { /* at-rule: keep going */ }
      i++; continue;
    }
    if (ch === '}') {
      const head = stack[stack.length - 1] || '';
      if (head && !head.startsWith('@')) {
        const ats = stack.slice(0, -1).filter(h => h.startsWith('@media'));
        rules.push({ selector: head, media: ats, decls: body });
      }
      stack.pop(); buf = ''; body = ''; i++; continue;
    }
    // a declaration run ends a rule body only at '}'; collect heads otherwise
    if (ch === ';') { body += buf + ';'; buf = ''; i++; continue; }
    if (stack.length && !(stack[stack.length-1]||'').startsWith('@')) { body += ch; i++; continue; }
    buf += ch; i++;
  }
  return rules;
}

const rules = scan(css);
chk('stylesheet scanned', rules.length > 400, `${rules.length} rules`);

/* Which of these can reach a >=820px-wide viewport? */
const wideReachable = r => r.media.every(m =>
  !/max-width:\s*(\d+)px/.test(m) || Number(m.match(/max-width:\s*(\d+)px/)[1]) >= 820);

/* A rule that hard-shapes the phone must be either fenced below the rail
   breakpoint, or explicitly re-stated inside it. The second half is what
   matters: a phone rule that is still global is only acceptable when the wide
   block puts the property back, and that is what `wideFix` names. */
const PHONE_SHAPES = [
  // selector            label                        wide-style property that must be restored
  [/\.journey-scroll$/, 'journey scroll padding',    /padding/],
  [/\.page-grid$/,      'page grid layout',          /grid-template-columns|display:\s*grid/],
  [/\.art-loop$/,       'artwork aspect',            /aspect-ratio:\s*auto/],
  // `inset` OR the four longhands — the rail offset is written as longhands so
  // it can override only `left` without restating the rest.
  [/\.journey-view$/,   'journey positioning',       /inset|left/],
  [/\.journey-shell$/,  'journey shell padding',     /padding|overflow/],
  [/\.journey-topbar$/, 'desktop top bar visibility',/display:\s*flex/],
  [/^\.stack$/,         'push overlay geometry',      /left|inset/],
  [/\.overlay$/,        'modal overlay geometry',     /left|inset/],
];

const wideRules = rules.filter(r => r.media.some(m => /min-width:\s*820px/.test(m)));
/* Declaration text for a selector, taken only from rules inside the wide block.
   Matches on the selector's last simple part so `.page-art .art-loop` answers
   for `.art-loop` — the same element, addressed from a different ancestor. */
const lastPart = sel => sel.trim().split(/\s+/).pop();
const wideDecl = sel => rules
  .filter(r => r.media.some(m => /min-width:\s*820px/.test(m)))
  .filter(r => {
    const a = lastPart(r.selector), b = lastPart(sel);
    return r.selector.trim() === sel || a === b || r.selector.trim().endsWith(' ' + sel);
  })
  .map(r => r.decls || '')
  .join('\n');

for (const [re, label, wideFix] of PHONE_SHAPES) {
  const offenders = rules.filter(r => re.test(r.selector.trim()) && wideReachable(r));
  if (!offenders.length) { chk(`${label}: nothing reaches desktop unfenced`, true); continue; }
  const restored = offenders.every(o => wideFix.test(wideDecl(o.selector.trim())));
  chk(`${label} is fenced, or restated for the rail`, restored,
      offenders.map(o => o.selector + ' @ ' + (o.media.join('|') || 'GLOBAL')).join('; '));
}

/* Every wide-screen container that holds text must carry horizontal padding. */
for (const sel of ['.screen-pad', '.stack-inner', '.journey-scroll', '.journey-shell', '.modal-head', '.modal-body', '.journey-shell', '.app-bar']) {
  const d = wideDecl(sel);
  if (!d) { chk(`${sel} has a wide-screen definition`, false, 'missing'); continue; }
  chk(`${sel} keeps a horizontal gutter on wide screens`, /padding/.test(d), d.replace(/\s+/g,' ').slice(0, 70));
}

/* Nothing in the wide block may set a fixed pixel width on a container. */
{
  const ICON = /(^|[\s,>])(svg|img|i)\b|\.i\b|__knob|__logo|__x\b|arrow|dot|chev/i;
  const bad = wideRules.filter(r => {
    if (ICON.test(r.selector)) return false;         // icons are meant to be fixed
    const d = wideDecl(r.selector.trim());
    return /(^|;)\s*width:\s*\d+px/.test(d) && !/max-width/.test(d);
  });
  chk('no fixed pixel widths on wide-screen containers', bad.length === 0,
      bad.map(b => b.selector + ' -> ' + (wideDecl(b.selector).replace(/\s+/g,' ').slice(0,60))).join('; '));
}

console.log(`\n═══ ${pass} passed, ${fail} failed ═══`);
process.exit(fail ? 1 : 0);
