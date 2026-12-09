'use strict';

/**
 * legal/page.js — turns the legal markdown into the page's HTML sections.
 *
 *   node tools/legal-page.js
 *
 * The documents and the page must never disagree, so the page is generated from
 * the documents rather than retyped. Re-run this after editing anything in
 * `legal/`, then run `tools/tests/legalcheck.js`.
 *
 * Deliberately a small markdown subset — headings, tables, lists, bold, links,
 * blockquotes — because these documents use exactly that and a dependency would
 * be more to audit than it is worth here.
 */

const fs = require('fs');
const path = require('path');

// __dirname can resolve through a symlink; cwd is the repo root when run
// via npm, so prefer that and fall back to the module's own location.
const ROOT = process.env.REPO || process.cwd();

function inline(t) {
  let out = t
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/`(.+?)`/g, '<code>$1</code>');
  // Cross-references between the four documents become plain text: the page
  // shows all three, and a link between them would be an anchor to nowhere.
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
  return out;
}

function mdToHtml(md) {
  const lines = md.split('\n');
  const out = [];
  let i = 0;
  let guard = 0;

  while (i < lines.length) {
    if (++guard > 50000) throw new Error('converter loop at line ' + i);
    const line = lines[i];

    if (!line.trim()) { i += 1; continue; }

    /* table */
    if (line.trim().startsWith('|') && /^\|[\s:|-]+\|$/.test((lines[i + 1] || '').trim())) {
      const head = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
        i += 1;
      }
      out.push(
        '<div class="legal-table-wrap"><table class="legal-table"><thead><tr>'
        + head.map((c) => `<th>${inline(c)}</th>`).join('')
        + '</tr></thead><tbody>'
        + rows.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('')
        + '</tbody></table></div>'
      );
      continue;
    }

    /* The document's own `# Title` line is not a heading the reader needs: the
       screen already has an H1 with the same words, and emitting it as a
       paragraph printed a literal "# Terms and Conditions of Enrollment" above
       the letterhead. Drop it. */
    if (/^#\s+/.test(line)) { i += 1; continue; }

    /* heading — H2 becomes H3 on the page, since the screen title is H1 */
    const h = /^(#{2,4})\s+(.*)$/.exec(line);
    if (h) {
      const lvl = h[1].length === 2 ? 3 : h[1].length;
      out.push(`<h${lvl} class="legal-h">${inline(h[2])}</h${lvl}>`);
      i += 1;
      continue;
    }

    /* horizontal rule */
    if (/^---+$/.test(line.trim())) { out.push('<hr class="legal-rule" />'); i += 1; continue; }

    /* blockquote — may contain bullets and bold. Joining every line into one
       paragraph showed a parent literal "- " and "**", so lines are grouped:
       runs of bullets become a list, the rest a paragraph. */
    if (line.trim().startsWith('>')) {
      const buf = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        buf.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const parts = [];
      let para = [];
      const flush = () => {
        if (para.length) { parts.push(`<p class="legal-quote-p">${inline(para.join(' '))}</p>`); para = []; }
      };
      let bullets = null;
      for (const raw of buf) {
        const l = raw.trim();
        if (!l) { flush(); if (bullets) { parts.push(`<ul class="legal-list">${bullets.map((b) => `<li>${inline(b)}</li>`).join('')}</ul>`); bullets = null; } continue; }
        const b = /^[-*]\s+(.*)$/.exec(l);
        if (b) { flush(); bullets = bullets || []; bullets.push(b[1]); continue; }
        if (bullets) { parts.push(`<ul class="legal-list">${bullets.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`); bullets = null; }
        para.push(l);
      }
      flush();
      if (bullets) parts.push(`<ul class="legal-list">${bullets.map((b) => `<li>${inline(b)}</li>`).join('')}</ul>`);
      out.push(`<blockquote class="legal-quote">${parts.join('')}</blockquote>`);
      continue;
    }

    /* unordered list */
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i += 1;
      }
      out.push(`<ul class="legal-list">${items.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`);
      continue;
    }

    /* ordered list */
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i += 1;
      }
      out.push(`<ol class="legal-list">${items.map((x) => `<li>${inline(x)}</li>`).join('')}</ol>`);
      continue;
    }

    /* paragraph — gather until a blank line or a block starts. The index MUST
       advance here; an earlier version looped forever on a table row. */
    const buf = [];
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) break;
      if (l.trim().startsWith('|') || l.trim().startsWith('>')) break;
      if (/^#{2,4}\s+/.test(l)) break;
      if (/^\s*[-*]\s+/.test(l)) break;
      if (/^\s*\d+\.\s+/.test(l)) break;
      if (/^---+$/.test(l.trim())) break;
      buf.push(l.trim());
      i += 1;
    }
    if (buf.length) out.push(`<p class="legal-p">${inline(buf.join(' '))}</p>`);
    else i += 1; // defensive: never stall
  }

  return out.join('\n');
}

function stripStatus(md) {
  // The status blockquote and its rule are a note to the maintainer, not to a
  // parent reading the page. They stay in the document.
  return md.replace(/^>[^\n]*(\n>[^\n]*)*\n\n---\n\n/, '');
}

function section(screen, title, lede, body) {
  return `
    <!-- ░░ LEGAL: ${screen.toUpperCase()} ░░ -->
    <section class="screen" id="legal-${screen}" data-screen="legal-${screen}" aria-labelledby="legal-${screen}Title" hidden>
      <div class="screen-pad legal-pad">
        <h1 class="screen-title" id="legal-${screen}Title">${title}</h1>
        <p class="screen-lede">${lede}</p>
        <p class="legal-meta">Cordillera School of Digital Arts, Inc. &middot; Version 1.0 &middot; Effective 1 December 2026</p>
        <article class="legal-doc">
${body}
        </article>
        <p class="legal-back"><a href="#help" data-nav="help">&larr; Back</a></p>
      </div>
    </section>
`;
}

const DOCS = [
  ['terms', 'Terms &amp; Conditions',
    'The agreement an enrollment makes, written to match what the site actually does.',
    'legal/TERMS-AND-CONDITIONS.md'],
  ['refunds', 'Refund &amp; Withdrawal Policy',
    'When a refund is due, how much, and what a promotional discount does to it.',
    'legal/REFUND-AND-WITHDRAWAL-POLICY.md'],
  ['privacy', 'Privacy Notice',
    'What we collect, who sees it, how long we keep it, and your rights under RA 10173.',
    'legal/PRIVACY-POLICY.md']
];

const begin = '<!-- ░░ LEGAL SECTIONS: generated by tools/legal-page.js from legal/*.md — do not edit by hand ░░ -->';
const end = '<!-- ░░ END LEGAL SECTIONS ░░ -->';

function main() {
  const html = DOCS.map(([screen, title, lede, file]) => {
    const md = stripStatus(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    return section(screen, title, lede, mdToHtml(md));
  }).join('');

  const indexPath = path.join(ROOT, 'index.html');
  let page = fs.readFileSync(indexPath, 'utf8');

  const block = `${begin}${html}${end}`;

  if (page.includes(begin)) {
    /* Slice rather than regex: the markers contain slashes and em dashes, and
       building a RegExp from them silently failed to match — the page kept the
       PREVIOUS generation while this script reported success. A stale generate
       step is the worst kind: the source is right, the output is old. */
    const at = page.indexOf(begin);
    const to = page.indexOf(end, at);
    if (to === -1) throw new Error('end marker missing — refusing to guess');
    page = page.slice(0, at) + block + page.slice(to + end.length);
  } else {
    const anchor = '    <section class="screen" data-screen="help" aria-labelledby="helpTitle" hidden>';
    if (!page.includes(anchor)) throw new Error('help screen not found — cannot place the legal sections');
    page = page.replace(anchor, block + '\n' + anchor);
  }

  fs.writeFileSync(indexPath, page);
  console.log('legal sections written:', DOCS.map((d) => d[0]).join(', '));
  console.log('index.html is now', (page.length / 1024).toFixed(0) + 'kb');
}

if (require.main === module) main();
module.exports = { mdToHtml, stripStatus };
