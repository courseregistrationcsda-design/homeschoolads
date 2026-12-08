'use strict';

/**
 * lib/calendar.js — the term calendar, on the server.
 *
 * The browser already owns this logic in index.html. The server needs it too,
 * because the enrollment slip has to list the eight dates actually being sold
 * and cannot ask a page that may have been edited. Rather than duplicate the
 * rule in prose and let it drift, this module states it once and the server
 * uses only this.
 *
 * If you change TERM_PLAN, HOLIDAYS or SESSIONS_PER_TERM in index.html, change
 * them here too. lib/slip.js and api/enroll.js read only from this file, and
 * tools/tests/calendarcheck.js fails if the two disagree.
 */

const SESSIONS_PER_TERM = 8;
const BREAK_WEEKS = 1;
const DAY = 86400000;

/* The four terms, in order. Term 1's first session is the only typed date;
   every later term is derived from the one before it. */
const TERM_PLAN = [
  { n: 1, title: 'Graphic Design', first: '2027-01-15' },
  { n: 2, title: 'Digital Illustration' },
  { n: 3, title: 'Motion Graphics' },
  { n: 4, title: 'Video Editing' }
];

/* Easter, by the anonymous Gregorian algorithm. Movable feasts are computed,
   not typed: the typed version was a week out. */
function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function iso(date) {
  return date.toISOString().slice(0, 10);
}

function parse(isoDate) {
  return new Date(isoDate + 'T00:00:00Z');
}

const HOLIDAYS = (() => {
  const fixed = {
    '2027-01-01': "New Year's Day",
    '2027-04-09': 'Araw ng Kagitingan',
    '2027-05-01': 'Labor Day',
    '2027-06-12': 'Independence Day',
    '2027-08-21': 'Ninoy Aquino Day',
    '2027-08-30': 'National Heroes Day',
    '2027-11-01': "All Saints' Day",
    '2027-11-30': 'Bonifacio Day',
    '2027-12-25': 'Christmas Day',
    '2027-12-30': 'Rizal Day'
  };
  const easter = easterSunday(2027);
  const back = (n) => iso(new Date(easter.getTime() - n * DAY));
  fixed[back(3)] = 'Maundy Thursday';
  fixed[back(2)] = 'Good Friday';
  return fixed;
})();

/* Walk weekly from `first`, skipping any date that is a holiday. A skipped
   week pushes the rest of the term back one week; the term still ends with
   eight real class dates. */
function termCalendar(first) {
  const dates = [];
  const shifted = [];
  let cursor = parse(first);
  let guard = 0;

  while (dates.length < SESSIONS_PER_TERM && guard < 60) {
    const key = iso(cursor);
    if (HOLIDAYS[key]) {
      shifted.push({ date: key, holiday: HOLIDAYS[key] });
    } else {
      dates.push(key);
    }
    cursor = new Date(cursor.getTime() + 7 * DAY);
    guard += 1;
  }
  return { dates, shifted };
}

/* Each term starts BREAK_WEEKS + 1 weeks after the previous term's last
   session — one clear week between terms. */
const CALENDARS = (() => {
  const out = [];
  let next = TERM_PLAN[0].first;
  TERM_PLAN.forEach((term) => {
    const cal = termCalendar(next);
    out.push({
      n: term.n,
      term: term.n,
      title: term.title,
      first: cal.dates[0],
      dates: cal.dates,
      shifted: cal.shifted,
      start: cal.dates[0],
      end: cal.dates[cal.dates.length - 1]
    });
    next = iso(new Date(parse(cal.dates[cal.dates.length - 1]).getTime() + (BREAK_WEEKS * 7 + 7) * DAY));
  });
  return out;
})();

const TERM1 = CALENDARS[0];

module.exports = {
  SESSIONS_PER_TERM,
  BREAK_WEEKS,
  TERM_PLAN,
  HOLIDAYS,
  easterSunday,
  termCalendar,
  CALENDARS,
  TERM1,
  iso
};
