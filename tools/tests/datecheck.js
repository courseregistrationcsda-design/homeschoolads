/* datecheck — every date a family can read must agree with the calendar.
 *
 * The app computes its dates; the brochure, the emails and the docs mostly
 * restate them as text. Restating is how "December 15" survived in a printed
 * brochure after the site had moved to "December 27", and how an old set of
 * session dates stayed in the PDF after the term moved a week.
 *
 * This walks every date-bearing surface and checks it against lib/calendar.js
 * and index.html. Run it before any deploy that touches a date.
 *
 *   node tools/tests/datecheck.js
 */
'use strict';

const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '../..');
const cal = require(path.join(REPO, 'lib/calendar.js'));

let pass = 0;
let fail = 0;
const chk = (name, ok, got) => {
  if (ok) { pass += 1; return; }
  fail += 1;
  console.log('  FAIL', name, got === undefined ? '' : '| got: ' + JSON.stringify(got));
};

const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

const longDate = (iso) => new Date(iso + 'T00:00:00Z')
  .toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
const shortDate = (iso) => new Date(iso + 'T00:00:00Z')
  .toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });

/* The one deadline, stated in each place it appears. */
const DEADLINE_ISO = '2026-12-27';
const DEADLINE_LONG = 'December 27, 2026';
const MATERIALS_ISO = '2027-01-11';
const MATERIALS_LONG = 'January 11, 2027';

const index = read('index.html');
const brochure = read('assets/CSDA-Creative-Digital-Arts-Brochure.html');
const brochureData = JSON.parse(read('tools/brochure/data.json'));
const emailJs = read('lib/email.js');

/* ── 1. Term 1: the start date everywhere it is stated ─────────────────── */
const t1 = cal.CALENDARS[0];
const t1First = longDate(t1.dates[0]);
const t1Last = longDate(t1.dates[t1.dates.length - 1]);

chk('index.html names the Term 1 start', index.includes(t1First), t1First);
chk('index.html names the Term 1 end', index.includes(t1Last), t1Last);
chk('lib/email.js names the Term 1 start', emailJs.includes(t1First), t1First);
chk('brochure names the Term 1 start', brochure.includes(t1First), t1First);
chk('brochure names the Term 1 end', brochure.includes(t1Last), t1Last);

/* No stale Term 1 END may survive: March 5 is the new last session, so a
   February 26 by itself proves nothing — it is legitimately session 7 of the
   new calendar. What must be gone is the old start, and any claim that the
   term ends in February. */
chk('index.html is free of the old start "January 8, 2027"',
  !index.includes('January 8, 2027'));
chk('brochure is free of the old start "January 8, 2027"',
  !brochure.includes('January 8, 2027'));
chk('lib/email.js is free of the old start "January 8, 2027"',
  !emailJs.includes('January 8, 2027'));
chk('index.html does not end Term 1 in February',
  !/January 15\s*&ndash;\s*February 26/.test(index));
chk('brochure does not end Term 1 in February',
  !/January 15, 2027 \u2013 February 26, 2027/.test(brochure));

/* ── 2. Every session date, in every term, in the brochure ─────────────── */
cal.CALENDARS.forEach((term) => {
  const missing = term.dates.filter((d) => !brochure.includes(longDate(d)));
  chk('brochure lists all ' + term.dates.length + ' dates for Term ' + term.n,
    missing.length === 0, missing.map(longDate));
});

/* ── 3. data.json — the brochure's source — matches the calendar ───────── */
chk('data.json has four calendars', brochureData.calendars.length === 4, brochureData.calendars.length);
brochureData.calendars.forEach((c, i) => {
  const expected = cal.CALENDARS[i].dates;
  chk('data.json Term ' + (i + 1) + ' dates match the calendar',
    JSON.stringify(c.dates) === JSON.stringify(expected),
    { data: c.dates, calendar: expected });
});

/* ── 4. The early-bird deadline, in all five places ────────────────────── */
chk('data.json earlyBird.endsOn is ' + DEADLINE_ISO,
  brochureData.pricing.earlyBird.endsOn === DEADLINE_ISO, brochureData.pricing.earlyBird.endsOn);
chk('brochure prints ' + DEADLINE_LONG, brochure.includes(DEADLINE_LONG));
chk('brochure does not print the old December 15 deadline',
  !brochure.includes('December 15, 2026'));
chk('index.html states the deadline in its no-JS fallback', index.includes(DEADLINE_LONG));
chk('index.html constant matches', index.includes("EARLY_BIRD_FIXED_END = '" + DEADLINE_ISO + "'"),
  (index.match(/EARLY_BIRD_FIXED_END = '([^']+)'/) || [])[1]);

/* ── 4b. Both emails name the whole term, not just its start ───────────── */
const { schoolNotification, studentConfirmation } = require(path.join(REPO, 'lib/templates.js'));
const sampleReg = {
  reference: 'CSDA-TEST-0001', studentName: 'Test Student', grade: 'Grade 7',
  mode: 'Online', parentEmail: 'r@example.com', parentName: 'Test Parent',
  parentPhone: '09170000000', plan: 'full', planInstalments: 1, quotedTotal: 3600,
  submittedAt: '8 Dec 2026, 3:04 pm', discounts: { earlyBird: true }
};
const span = t1First + ' \u2013 ' + t1Last;
const studentMail = studentConfirmation(sampleReg);
const schoolMail = schoolNotification(sampleReg);
chk('parent email names the term span', studentMail.html.includes(span) || studentMail.text.includes(span), span);
chk('school email names the term span', schoolMail.html.includes(span) || schoolMail.text.includes(span), span);
chk('parent email carries the materials date',
  studentMail.html.includes(MATERIALS_LONG) || studentMail.text.includes(MATERIALS_LONG));
chk('parent email has no stale start',
  !/January 8, 2027/.test(studentMail.html + studentMail.text));
chk('school email has no stale start',
  !/January 8, 2027/.test(schoolMail.html + schoolMail.text));

/* The old rule as prose, not as a date: these survived the date sweep because
   they contain no date to sweep. A family reads "the first 15 days after a term
   is published" and a deadline two paragraphs above it and cannot tell which
   governs. Assert the rule is gone everywhere a reader can find it. */
const PROSE_RULE = /first 15 days after the term|first 15 days after a term|first N days/i;
chk('brochure does not describe the old day-count rule',
  !PROSE_RULE.test(brochure), 'said "first 15 days" while naming Dec 27');
chk('index.html does not describe the old day-count rule',
  !PROSE_RULE.test(index));

chk('brochure promises the class link by the materials date',
  brochure.includes('January 11, 2027'),
  'brochure must tell families when links arrive');

/* ── 5. Materials date, stated in email and terms ──────────────────────── */
chk('lib/email.js promises materials by ' + MATERIALS_LONG,
  emailJs.includes(MATERIALS_LONG), MATERIALS_LONG);
chk('index.html (rendered terms) promises materials by ' + MATERIALS_LONG,
  index.includes(MATERIALS_LONG));
chk('materials date precedes the first session',
  new Date(MATERIALS_ISO) < new Date(t1.dates[0]), [MATERIALS_ISO, t1.dates[0]]);

/* ── 6. The schedule time is 3:30–5:00 PM everywhere ───────────────────── */
chk('index.html uses 3:30–5:00', /3:30[^0-9]*5:00/.test(index));
chk('lib/email.js uses 3:30–5:00', /3:30[^0-9]*5:00/.test(emailJs));

/* ── 7. The enrollment slip shows the real dates ───────────────────────── */
const slip = require(path.join(REPO, 'lib/slip.js'));
const slipHtml = slip.renderSlip({
  registration: { reference: 'CSDA-TEST-0001', studentName: 'Test', plan: 'full' },
  program: { term: 'Term 1: Graphic Design' },
  total: 3600,
  sessionDates: t1.dates,
  firstSession: t1.dates[0],
  lastSession: t1.dates[t1.dates.length - 1]
});
chk('slip shows the first session', slipHtml.includes(t1First), t1First);
chk('slip shows the last session', slipHtml.includes(t1Last), t1Last);
chk('slip shows the total', slipHtml.includes('PHP 3,600'), 'total missing');
chk('slip carries the reference', slipHtml.includes('CSDA-TEST-0001'));
chk('slip does not show a stale date', !slipHtml.includes('January 8, 2027'));

/* ── 8. The printed artwork ───────────────────────────────────────────────
   The posters are flattened JPEGs. Every string check in this file passed for
   weeks while assets/poster.jpg — the social-share image, and the poster that
   was handed out — still announced "TERM 1 Starts JANUARY 8, 2027" and
   "FRIDAYS 3:00 - 4:30pm". No grep in the repo could see it.

   A test cannot read the pixels back into words without OCR, and a pixel
   similarity check is not a proof: antialiasing and JPEG noise drown a single
   digit. What it CAN do is refuse to let the file change silently. The two
   corrected posters are pinned by content hash, with the corrected wording
   recorded next to the hash, so any future edit to either file has to come
   here and restate what the artwork says. That is the review that was missing.
   ────────────────────────────────────────────────────────────────────────── */
const crypto = require('crypto');

/* sha256 of each poster as corrected. If you re-export the artwork, replace the
   hash AND read the new file to confirm the printed date is January 15, 2027
   and the schedule is 3:30 - 5:00pm. */
const PRINTED_ARTWORK = [
  { file: 'assets/poster.jpg', sha256: 'c2b9054f98cf64d4270930bd1c2468ee8f00c01a8eaba067b0c4b6e975c24576',
    says: 'TERM 1 Starts JANUARY 15, 2027 · FRIDAYS 3:30 - 5:00pm' },
  { file: 'assets/v1-term1-poster.jpg', sha256: '8a0cc7daa4bc7ccfe0da681d63f5ff08f60c2b77c5e5757de6326984c5db4b50',
    says: 'TERM 1 Starts JANUARY 15, 2027' }
];

for (const art of PRINTED_ARTWORK) {
  const digest = crypto.createHash('sha256')
    .update(fs.readFileSync(path.join(REPO, art.file))).digest('hex');
  chk(art.file + ' is the reviewed artwork (prints "' + art.says + '")',
    digest === art.sha256, digest);
}
console.log(`\n═══ ${pass} passed, ${fail} failed ═══\n`);
process.exit(fail ? 1 : 0);
