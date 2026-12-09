#!/usr/bin/env node
/* Builds the printed brochure.
 *
 *   node tools/brochure/build.js
 *
 * Writes assets/CSDA-Creative-Digital-Arts-Brochure.html — open it in a browser
 * and print to PDF (A4, margins: none, background graphics: on). The design is
 * A4-native and fully self-contained, so the printed PDF and the on-screen
 * preview cannot drift apart.
 *
 * Every price, date and session comes from tools/brochure/data.json, which is
 * dumped from index.html (see tools/brochure/README.md). Nothing is retyped.
 */
const fs = require('fs');
const path = require('path');

const here = __dirname;
const root = path.resolve(here, '../..');
const data = JSON.parse(fs.readFileSync(path.join(here, 'data.json'), 'utf8'));
const pages = require('./pages.js');
const css = fs.readFileSync(path.join(here, 'style.css'), 'utf8');

const b64 = (p, mime) => 'data:' + mime + ';base64,' + fs.readFileSync(path.join(root, p)).toString('base64');
const K = {
  logo: b64('assets/csda-logo.png', 'image/png'),
  'band-1': b64('assets/term1-spread-1.png', 'image/png'),
  'band-2': b64('assets/term1-spread-2.png', 'image/png'),
  'art-1': b64('assets/term-art-1.jpg', 'image/jpeg'),
  'art-2': b64('assets/term-art-2.jpg', 'image/jpeg'),
  'art-3': b64('assets/term-art-3.jpg', 'image/jpeg'),
  'art-4': b64('assets/term-art-4.jpg', 'image/jpeg')
};

const D = data;
/* The early bird is now an advertised deadline, not a day-count from
   publication: the site says 27 December 2026, so the printed brochure has to
   say the same thing or the two disagree on the only date a parent checks.
   `endsOn` is the last day you can still enroll; the boundary itself is
   midnight at the start of the next day. Falls back to the old day-count for
   any older data.json that has no endsOn. */
const eb = D.pricing.earlyBird;
const published = new Date(eb.published + 'T00:00:00+08:00');
const deadline = eb.endsOn
  ? new Date(new Date(eb.endsOn + 'T00:00:00+08:00').getTime() + 86400000 - 1)
  : new Date(published.getTime() + eb.days * 86400000 - 1);
const fmt = (opts) => deadline.toLocaleDateString('en-PH', Object.assign({ timeZone: 'Asia/Manila' }, opts));
K.ebWindow = fmt({ month: 'long', day: 'numeric' }) + (eb.endsOn ? '' : ' (first ' + eb.days + ' days)');
K.ebOpen = published.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'long', day: 'numeric' });
K.deadlineFull = fmt({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
K.deadlineShort = fmt({ month: 'long', day: 'numeric', year: 'numeric' });
K.today = new Date().toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'long', year: 'numeric' });
const c1 = D.calendars[0];
const longDate = (iso) => new Date(iso + 'T00:00:00Z')
  .toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
K.term1Line = 'Term 1 runs ' + longDate(c1.dates[0]) + ' to ' + longDate(c1.dates[c1.dates.length - 1]);

const p = pages(D, K);
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>CSDA — Creative Digital Arts Program — Brochure</title>
<meta name="description" content="Cordillera School of Digital Arts: the Creative Digital Arts Program, four terms, fees, offers, dates and course outlines.">
<style>${css}</style>
</head>
<body>
${p.p1}
${p.p2}
${p.o1}
${p.o2}
${p.o3}
${p.o4}
${p.p6}
${p.p7}
${p.p8}
${p.p9}
</body>
</html>
`;

const out = path.join(root, 'assets/CSDA-Creative-Digital-Arts-Brochure.html');
fs.writeFileSync(out, html);
console.log('wrote ' + path.relative(root, out) + '  (' + Math.round(html.length / 1024) + ' KB, 10 pages)');
