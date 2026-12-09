/* calendarcheck — the server's calendar must equal the page's calendar.
 *
 * The browser derives the term dates in index.html; lib/calendar.js restates
 * the same rule for the server, because the enrollment slip lists the eight
 * dates being sold. Two copies of one rule drift. This is the test that
 * notices, and it runs without a browser, so it can sit in front of every
 * deploy.
 *
 *   node tools/tests/calendarcheck.js
 */
'use strict';

const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
const server = require(path.join(REPO, 'lib/calendar.js'));

let pass = 0;
let fail = 0;
const chk = (name, ok, got) => {
  if (ok) { pass += 1; return; }
  fail += 1;
  console.log('  FAIL', name, '| got:', typeof got === 'object' ? JSON.stringify(got) : got);
};

/* ── 1. Pull the same three constants out of the page ───────────────────── */
const grab = (name) => {
  const m = new RegExp('const ' + name + '\\s*=\\s*([^;\\n]+);').exec(html);
  return m ? m[1].trim() : null;
};

const pageSessions = Number(grab('SESSIONS_PER_TERM'));
const pageBreak = Number(grab('BREAK_WEEKS'));
chk('page declares SESSIONS_PER_TERM = 8', pageSessions === 8, pageSessions);
chk('server declares SESSIONS_PER_TERM = 8', server.SESSIONS_PER_TERM === 8, server.SESSIONS_PER_TERM);
chk('session counts agree', pageSessions === server.SESSIONS_PER_TERM, [pageSessions, server.SESSIONS_PER_TERM]);
chk('break weeks agree', pageBreak === server.BREAK_WEEKS, [pageBreak, server.BREAK_WEEKS]);

const pageFirst = /first:\s*'(\d{4}-\d{2}-\d{2})'/.exec(html);
chk('page declares a Term 1 start', Boolean(pageFirst), pageFirst && pageFirst[1]);
chk('Term 1 start agrees', pageFirst && pageFirst[1] === server.TERM_PLAN[0].first,
  [pageFirst && pageFirst[1], server.TERM_PLAN[0].first]);

/* ── 2. The holiday list: every page entry the server also knows ────────── */
const pageHolidays = [...html.matchAll(/'(\d{4}-\d{2}-\d{2})':\s*'(?:[^'\\]|\\.)*'/g)]
  .map((m) => m[1])
  .filter((d) => /^2027-/.test(d));

/* Only dates inside a holiday block matter; the page has plenty of other
   dates. Filter to those the server also treats as holidays, and require the
   server's Holy Week pair to be present in the page. */
chk('server computes Good Friday 2027 as 26 March',
  server.HOLIDAYS['2027-03-26'] === 'Good Friday', server.HOLIDAYS['2027-03-26']);
chk('server computes Maundy Thursday as 25 March',
  server.HOLIDAYS['2027-03-25'] === 'Maundy Thursday', server.HOLIDAYS['2027-03-25']);
chk('page no longer lists 2 April as Good Friday',
  !/'2027-04-02':\s*'Good Friday'/.test(html), 'still present');
chk('page lists the computed Holy Week dates',
  pageHolidays.includes('2027-03-25') && pageHolidays.includes('2027-03-26'), pageHolidays.filter((d) => /-03-/.test(d)));

/* ── 3. Every term: eight Fridays, none on a holiday, all sequential ────── */
server.CALENDARS.forEach((cal) => {
  chk(`Term ${cal.n} has ${server.SESSIONS_PER_TERM} sessions`, cal.dates.length === server.SESSIONS_PER_TERM, cal.dates.length);

  const weekday = new Date(cal.dates[0] + 'T00:00:00Z').getUTCDay();
  chk(`Term ${cal.n} starts on a Friday`, weekday === 5, weekday);

  const onHoliday = cal.dates.filter((d) => server.HOLIDAYS[d]);
  chk(`Term ${cal.n} skips holidays`, onHoliday.length === 0, onHoliday);

  /* Seven days apart, unless a holiday was skipped, in which case fourteen. */
  for (let i = 1; i < cal.dates.length; i += 1) {
    const gap = (new Date(cal.dates[i] + 'T00:00:00Z') - new Date(cal.dates[i - 1] + 'T00:00:00Z')) / 86400000;
    chk(`Term ${cal.n} session ${i + 1} is 7 or 14 days on`, gap === 7 || gap === 14, gap);
  }
});

/* ── 4. The terms do not overlap and are in order ───────────────────────── */
for (let i = 1; i < server.CALENDARS.length; i += 1) {
  const prev = server.CALENDARS[i - 1];
  const cur = server.CALENDARS[i];
  chk(`Term ${cur.n} starts after Term ${prev.n} ends`,
    new Date(cur.first) > new Date(prev.end), [prev.end, cur.first]);
  const gap = (new Date(cur.first + 'T00:00:00Z') - new Date(prev.end + 'T00:00:00Z')) / 86400000;
  chk(`Term ${cur.n} starts after a one-week break`, gap === 14, gap);
}

console.log(`\n═══ ${pass} passed, ${fail} failed ═══\n`);
process.exit(fail ? 1 : 0);
