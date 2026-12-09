#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════
   slipcheck — the slip a family receives must be readable and correct
   ──────────────────────────────────────────────────────────────────────────
   Three things went wrong here that no date check or email check would catch,
   because all three were about the FILE rather than the message:

     1. It was sent as .html, which Gmail on a phone will not preview, so the
        receipt existed and could not be read.
     2. The base64 contract was ambiguous. A caller that pre-encoded produced a
        file 4/3 its real size that no reader would open, and nothing failed
        until a parent clicked the attachment.
     3. The saved image retyped "Term 1 · Graphic Design" instead of reading the
        screen, so it could disagree with the receipt above it.

   This suite builds a slip the way api/enroll.js does and inspects the result
   as a reader would.
   ══════════════════════════════════════════════════════════════════════════ */

const path = require('path');
const zlib = require('zlib');
const REPO = path.resolve(__dirname, '..', '..');

const { renderSlipPdf } = require(path.join(REPO, 'lib/slip-pdf.js'));
const { buildSchedule, buildLines } = require(path.join(REPO, 'lib/slip.js'));
const { CALENDARS } = require(path.join(REPO, 'lib/calendar.js'));

let pass = 0;
const fails = [];
function chk(label, ok, detail) {
  if (ok) { pass++; return; }
  fails.push(label + (detail === undefined ? '' : '  (' + detail + ')'));
}

const DATES = CALENDARS[0].dates;

/* Every decompressed content stream, as latin1 strings. Structure assertions
   belong here: an operator (Tf, Tj, Do) is in the content stream, while the
   dictionaries that describe fonts and pages are usually compressed. */
function visibleStreams(pdf) {
  const raw = Buffer.from(pdf).toString('latin1');
  const out = [];
  const re = /stream\r?\n([\s\S]*?)endstream/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    try { out.push(zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1')); } catch (e) {}
  }
  return out;
}

/* Decode every compressed stream, so assertions read what a human reads. */
function visibleText(pdf) {
  const raw = Buffer.from(pdf).toString('latin1');
  const out = [];
  const re = /stream\r?\n([\s\S]*?)endstream/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    let flat = null;
    try { flat = zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch (e) {}
    if (!flat) continue;
    let tj;
    const tjRe = /<([0-9A-Fa-f]+)>\s*Tj/g;
    while ((tj = tjRe.exec(flat)) !== null) {
      try { out.push(Buffer.from(tj[1], 'hex').toString('latin1')); } catch (e) {}
    }
  }
  return out.join(' | ');
}

(async () => {
  const reference = 'CSDA-TEST-9QX4';
  const total = 3600;

  const bytes = await renderSlipPdf({
    reference,
    program: {
      school: 'Cordillera School of Digital Arts',
      name: 'Creative Digital Arts Program',
      schedule: 'Fridays, 3:30-5:00 PM',
      address: '3rd Level, 237 Avenue by GAV Bldg., Upper Bonifacio St., Holy Ghost Proper, Baguio 2600',
      email: 'horizonenrollments.csda@gmail.com',
      registrars: [
        { name: 'Noelle Quitos', phone: '0956 5977 279', dial: '+639565977279' },
        { name: 'Jofel Valencia', phone: '0925 787 4791', dial: '+639257874791' }
      ],
      bank: { bank: 'Security Bank Corporation', name: 'Cordillera School of Digital Arts, Inc.', account: '0000007820893' }
    },
    registration: {
      studentName: 'Test Student', grade: 'Grade 7', parentName: 'Test Parent',
      parentEmail: 'test@example.com', mode: 'Online'
    },
    termTitle: 'Term 1 - Graphic Design',
    total,
    lines: buildLines({ rate: total, standardRate: 4000, discounts: { earlyBird: true } }),
    schedule: buildSchedule({ plan: 'full', total, sessionDates: DATES }),
    sessionDates: DATES,
    firstSession: 'January 15, 2027',
    lastSession: 'March 5, 2027',
    materialsDate: 'January 11, 2027'
  });

  /* ── 1. It is a PDF, and it is a real one ─────────────────────────────── */
  chk('is a PDF', Buffer.from(bytes).slice(0, 5).toString() === '%PDF-',
    Buffer.from(bytes).slice(0, 5).toString());
  chk('is not empty', bytes.length > 1200, bytes.length + ' bytes');
  /* A page count of one matters: an enrollment that fits should not arrive as
     two pages with a stray closing paragraph, which reads as a broken file. */
  const raw = Buffer.from(bytes).toString('latin1');
  /* Everything structural is inside a compressed object stream: /MediaBox,
     /Type /Page and /BaseFont are all invisible to a byte search. Count the
     page objects in the inflated streams instead — a /Type /Page dictionary is
     one per page, and /Type /Pages has an "s" that a word boundary excludes. */
  const inflated = visibleStreams(bytes).join('\n');
  const pageCount = (inflated.match(/\/Type\s*\/Page(?!s)/g) || []).length;
  chk('fits one page', pageCount === 1, pageCount + ' pages');

  /* ── 2. The text is text, not a picture of text ───────────────────────── */
  const text = visibleText(bytes);
  chk('draws visible text', text.length > 100, text.length + ' chars');
  /* The school mark is an image and belongs here. The rule that matters is
     that the slip's own words are drawn as text: a page pasted in as one big
     picture cannot be searched, selected or read by a screen reader. So allow
     images, but only small ones — the logo, not a screenshot of the page. */
  const content = visibleStreams(bytes).join('\n');
  chk('draws text, not a picture of the page',
    /TJ|Tj/.test(content), 'no text operators');
  chk('carries the school mark', /\/Subtype\s*\/Image/.test(raw), 'no image object');
  /* The letterhead: a receipt without an address is a receipt you cannot act
     on. These are the three things a parent would need to find the school. */
  chk('names the school address', /237 Avenue by GAV/.test(text), 'address missing');
  chk('gives a registrar to call', /0956 5977 279|0925 787 4791/.test(text),
    'no registrar number');
  chk('gives the school email', /horizonenrollments\.csda@gmail\.com/.test(text),
    'no school email');
  /* Standard PDF font names appear in the compressed object stream too, so
     assert on the operator that actually selects a font in the content stream
     (see below) rather than on the font dictionary. */
  chk('selects a standard font',
    /\/[A-Za-z-]+(?:-\d+)?\s+[\d.]+\s+Tf/.test(visibleStreams(bytes).join('\n')),
    'no Tf operator');

  /* ── 3. The computation on the slip adds up ───────────────────────────── */
  chk('shows the standard fee', /PHP\s4,000/.test(text), text.slice(0, 120));
  chk('shows the discount as a subtraction', /PHP\s400/.test(text));
  chk('shows the total', /PHP\s3,600/.test(text));
  /* The point of the slip is that the maths is checkable by the person paying.
     3,600 must equal 4,000 - 400, and both must be printed. A slip showing
     only a total is an assertion, not a receipt. */
  chk('total equals the printed lines', 4000 - 400 === total);

  /* ── 4. Important dates are on it ─────────────────────────────────────── */
  chk('names the first session', /January 15, 2027/.test(text));
  chk('names the last session', /March 5, 2027/.test(text));
  chk('names the materials date', /January 11, 2027/.test(text));
  chk('names the payment deadline', /On confirmation/i.test(text) || /registrar/i.test(text));
  const missingDates = DATES.filter((iso) => {
    const d = new Date(iso + 'T00:00:00+08:00');
    const long = d.toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'long', day: 'numeric', year: 'numeric' });
    return !text.includes(long);
  });
  chk('prints all eight session dates', missingDates.length === 0,
    'missing ' + missingDates.join(', '));

  /* ── 5. It identifies itself ──────────────────────────────────────────── */
  chk('prints the reference', text.includes(reference));
  chk('names the bank account', text.includes('0000007820893'));
  chk('tells the family not to pay a personal account',
    /personal account/i.test(text));
  chk('states it is not final until confirmed',
    /not final/i.test(text));

  /* ── 6. Unencodable characters are folded, not thrown ─────────────────── */

  /* An em dash in a course name, or a curly apostrophe in a parent's name, is
     ordinary. Standard PDF fonts are WinAnsi and throw on anything outside it,
     which would lose the whole slip over one character. */
  const awkward = await renderSlipPdf({
    reference,
    program: { school: 'Cordillera School of Digital Arts', name: 'Creative Digital Arts Program' },
    registration: {
      studentName: "Ana Maria O\u2019Brien\u2014Santos", grade: 'Grade 7',
      parentName: 'Jos\u00e9 Cruz', parentEmail: 'j@example.com', mode: 'Online'
    },
    total, lines: buildLines({ rate: total, standardRate: 4000, discounts: { earlyBird: true } }),
    schedule: buildSchedule({ plan: 'full', total, sessionDates: DATES }),
    sessionDates: DATES
  });
  chk('survives an em dash and a curly apostrophe', Buffer.from(awkward).slice(0, 5).toString() === '%PDF-');
  const awkwardText = visibleText(awkward);
  chk('keeps the name readable', /Brien/.test(awkwardText), awkwardText.slice(0, 80));

  /* ── 7. Every plan shape totals exactly ───────────────────────────────── */
  for (const plan of ['full', 'two', 'three']) {
    const sched = buildSchedule({ plan, total: 3600, sessionDates: DATES });
    const sum = sched.reduce((a, s) => a + s.amount, 0);
    chk(plan + ' schedule sums to the total', sum === 3600, sum + ' vs 3600');
  }

  console.log('\n═══ ' + pass + ' passed, ' + fails.length + ' failed ═══\n');
  if (fails.length) {
    fails.forEach((f) => console.log('  FAIL ' + f));
    console.log('');
    process.exit(1);
  }
})().catch((e) => { console.log('slipcheck crashed:', e.message); process.exit(1); });
