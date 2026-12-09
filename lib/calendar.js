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

/* ══════════════════════════════════════════════════════════════════════════
   EARLY BIRD — one rule, shared by the page and the server
   ──────────────────────────────────────────────────────────────────────────
   index.html used to own this. That was fine while only the page needed to
   know, but the enrollment now preselects the best applicable promo, and the
   server re-prices the same enrollment for the emails. Two copies of a date
   rule is how the brochure ended up advertising a deadline the page had
   already changed. So the rule lives here and both sides read it.
   ══════════════════════════════════════════════════════════════════════════ */

const DAY_MS = 24 * 60 * 60 * 1000;

/* Term 1's advertised deadline. A payment dated the 27th is inside it, so the
   exclusive end is the first instant of the 28th. */
const EARLY_BIRD_FIXED_END = '2026-12-27';

/* Fallback for terms whose enrollment opens after that deadline. */
const EARLY_BIRD_DAYS = 15;

/* Enrollment for a later term opens when the previous term's notice goes out —
   the same NOTICE_DAYS before its first session that index.html uses. */
const NOTICE_DAYS = 7;

/* Term 1's publication date is a decision, not a derivation. Every later term
   is published NOTICE_DAYS before the previous term's first session, which is
   when that previous term stops taking new enrollments. */
const TERM1_PUBLISHED = '2026-12-01';

const PUBLISHED = (() => {
  const map = {};
  CALENDARS.forEach((cal, i) => {
    if (i === 0) {
      map[cal.term] = TERM1_PUBLISHED;
    } else {
      const prev = CALENDARS[i - 1];
      map[cal.term] = iso(new Date(parse(prev.first).getTime() - NOTICE_DAYS * DAY_MS));
    }
  });
  return map;
})();

function manilaMidnight(isoDate) {
  return new Date(isoDate + 'T00:00:00+08:00').getTime();
}

/* Returns the window as half-open [start, end): a payment at 23:59 on the last
   named day is inside it, at 00:00 the next morning is not. */
function earlyBirdFor(termNo) {
  const published = PUBLISHED[termNo];
  const start = published ? manilaMidnight(published) : NaN;

  const fixedEnd = manilaMidnight(EARLY_BIRD_FIXED_END) + DAY_MS;

  /* Term 1 is the advertised deadline, full stop. Later terms cannot use a
     fixed date, because their enrollment does not open until after it. Taking
     the earlier of the two ends would make those windows end before they
     start, so the rule is a choice: book any term before the deadline and that
     term's early bird is honoured; after it, each later term falls back to its
     own window from publication. */
  const derivedEnd = start + EARLY_BIRD_DAYS * DAY_MS;
  const beforeDeadlineBooking = start < fixedEnd;
  const end = beforeDeadlineBooking ? Math.max(derivedEnd, fixedEnd) : derivedEnd;

  return { start, end, published, fixedEnd, beforeDeadlineBooking };
}

/* The form's friendly view of the same window: is it open now, how long is
   left, and what date should be printed. */
function earlyBirdState(termNo, nowMs) {
  const term = termNo || CALENDARS[0].term;
  const now = nowMs || Date.now();
  const { start, end } = earlyBirdFor(term);
  const msLeft = end - now;
  const daysLeft = Math.ceil(msLeft / DAY_MS);
  const label = (ms) => new Date(ms).toLocaleDateString('en-PH', {
    timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric'
  });
  return {
    active: now >= start && msLeft > 0,
    notYet: now < start,
    daysLeft: Math.max(0, daysLeft),
    endingSoon: now >= start && msLeft > 0 && daysLeft <= 7,
    opens_label: label(start),
    // The last day the promo is live, not the midnight after it.
    deadlineLabel: label(end - 1),
    deadlineIso: iso(new Date(end - 1))
  };
}

/* Which promo the enrollment should arrive with already ticked.
   Deliberately conservative: only the early bird, because it is the one the
   calendar can prove. A sibling or trial claim is a fact about the family
   that only they can assert, so those stay unticked and opt-in. */
function preselectedDiscounts(nowMs) {
  return { earlyBird: earlyBirdState(CALENDARS[0].term, nowMs).active };
}

module.exports = {
  SESSIONS_PER_TERM,
  BREAK_WEEKS,
  TERM_PLAN,
  HOLIDAYS,
  NOTICE_DAYS,
  EARLY_BIRD_DAYS,
  EARLY_BIRD_FIXED_END,
  PUBLISHED,
  manilaMidnight,
  earlyBirdFor,
  earlyBirdState,
  preselectedDiscounts,
  easterSunday,
  termCalendar,
  CALENDARS,
  TERM1,
  iso
};
