'use strict';

/**
 * lib/slip.js — the enrollment slip.
 *
 * One document, rendered from one function, used in three places:
 *
 *   1. attached to both emails (the school's copy and the family's copy),
 *   2. shown on the thank-you screen so the family can save or print it,
 *   3. printable on its own, because it is a standalone HTML file.
 *
 * It is deliberately dependency-free and environment-free: no fs, no window,
 * no network, no fonts to fetch. The same bytes render in a serverless
 * function, in the browser, and in a mail client.
 *
 * The rule that matters: the figures on this slip are computed HERE, from the
 * plan and the rate, and never read off the page. A quote that exists in two
 * places drifts; a quote that exists in one place cannot.
 */

/* Money is spelled "PHP 3,600", never with a peso sign. U+20B1 is absent from
   both webfonts and from some mail clients' default stacks, where it renders
   as a tofu box — and a price that renders as a box is worse than one spelled
   out. */
function peso(n) {
  const value = Number(n);
  if (!Number.isFinite(value)) return 'PHP 0';
  return 'PHP ' + value.toLocaleString('en-PH', { maximumFractionDigits: 0 });
}

/* Dates are handled as 'YYYY-MM-DD' strings and formatted in UTC, so the slip
   cannot show a different day depending on which server rendered it. Manila
   is UTC+8; a build machine is UTC. Only the string matters. */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function parseDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function longDate(iso) {
  const d = parseDay(iso);
  if (!d) return '';
  return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
}

function weekdayDate(iso) {
  const d = parseDay(iso);
  if (!d) return '';
  return DAYS[d.getUTCDay()] + ', ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
}

function addDays(iso, days) {
  const d = parseDay(iso);
  if (!d) return '';
  d.setUTCDate(d.getUTCDate() + Number(days));
  return d.toISOString().slice(0, 10);
}

/* Everything a visitor typed goes through this. The slip is an HTML file that
   is emailed and can be opened from disk; a name containing a tag must not be
   able to change the document. */
function esc(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ── The payment schedule ────────────────────────────────────────────────
   The rule the site already applies, expressed once:

     full  — one payment, on confirmation
     two   — 50% on confirmation, 50% before session 5
     three — 50% on confirmation, 30% before session 6, 20% before session 8

   Stage 1 is not a calendar date. A seat cannot be paid for before a
   registrar has verified it, so it falls due on confirmation, backstopped by
   the first session: a seat is not held past the day class starts. */
const PLAN_SHAPES = {
  full: { label: 'Full payment', pct: [100] },
  two: { label: 'Two installments', pct: [50, 50] },
  three: { label: 'Three stages', pct: [50, 30, 20] }
};
const FIRST_PAYMENT_GRACE_DAYS = 3;

function buildSchedule(opts) {
  const o = opts || {};
  const shape = PLAN_SHAPES[o.plan] || PLAN_SHAPES.full;
  const total = Number(o.total) || 0;
  const dates = Array.isArray(o.sessionDates) ? o.sessionDates : [];
  const firstSession = dates[0] || '';

  /* Percentages are applied to the total and any rounding remainder is swept
     onto the last row, so 50/30/20 always adds back to the total exactly. A
     schedule that is a peso short makes a parent distrust the whole slip. */
  const amounts = shape.pct.map(function (p) { return Math.round((total * p) / 100); });
  const drift = total - amounts.reduce(function (a, b) { return a + b; }, 0);
  if (amounts.length) amounts[amounts.length - 1] += drift;

  const later = {
    1: { session: 5, note: 'Midpoint of the term' },
    2: { session: 6, note: 'Start of the second half' }
  };

  return shape.pct.map(function (pct, i) {
    if (i === 0) {
      return {
        index: 1,
        pct: pct,
        amount: amounts[i],
        due: 'On confirmation',
        dueDetail: 'Within ' + FIRST_PAYMENT_GRACE_DAYS + " days of the registrar's call, and never later than " + longDate(firstSession),
        note: 'Verification comes first — do not pay before a registrar calls'
      };
    }
    const rule = later[i] || later[2];
    const anchor = dates[rule.session - 1] || '';
    const when = anchor ? addDays(anchor, -1) : '';
    return {
      index: i + 1,
      pct: pct,
      amount: amounts[i],
      due: when ? weekdayDate(when) : 'Before session ' + rule.session,
      dueDetail: anchor ? 'Before session ' + rule.session + ' on ' + longDate(anchor) : '',
      note: rule.note
    };
  });
}

/* A slip that says "Term 1 · PHP 3,600" answers none of the questions a parent
   actually has: which subject, what the discount was worth, and whether the
   price quoted is the price on the paper. */
function buildLines(opts) {
  const o = opts || {};
  const base = Number(o.rate) || 0;
  const list = Number(o.standardRate) || base;
  const discounts = o.discounts || {};
  const lines = [];

  if (list > base) {
    lines.push({ label: 'Standard term fee', value: list, kind: 'base' });
    if (discounts.earlyBird) {
      lines.push({ label: 'Early-bird discount', value: -(list - base), kind: 'discount' });
    }
  }
  if (discounts.sibling) {
    lines.push({ label: 'Sibling bundle — 10% off the 2nd child', value: 0, kind: 'note' });
  }
  if (discounts.trial) {
    lines.push({ label: 'Trial day — one session', value: 0, kind: 'note' });
  }
  if (discounts.friend) {
    lines.push({ label: 'Bring-a-Friend walk-in', value: 0, kind: 'note' });
  }
  if (!lines.length) {
    lines.push({ label: 'Term fee (' + String(o.mode || 'Online') + ')', value: base, kind: 'base' });
  }
  return lines;
}

/* ── The document ────────────────────────────────────────────────────────
   Inline styles only, table layout where a mail client will flatten it
   anyway. The @media print block is what turns a browser preview into the
   one-page document a family files or a registrar staples. */
function renderSlip(data) {
  const d = data || {};
  const registration = d.registration || {};
  const program = d.program || {};
  const instruction = d.instruction || {};

  const total = Number(d.total) || 0;
  const schedule = d.schedule && d.schedule.length
    ? d.schedule
    : buildSchedule({ plan: registration.plan, total: total, sessionDates: d.sessionDates });

  const lines = d.lines && d.lines.length
    ? d.lines
    : buildLines({
      mode: registration.mode,
      rate: total,
      discounts: registration.discounts,
      standardRate: d.standardRate
    });

  const MUTED = '#7b7270';
  const INK = '#221a3a';
  const BODY = '#3f3a38';
  const LINE = '#e9e0d4';

  function row(label, value, opts) {
    const o = opts || {};
    return '<tr>'
      + '<td style="padding:6px 0;font-size:13px;color:' + (o.color || BODY) + ';' + (o.bold ? 'font-weight:700;' : '') + '">' + esc(label) + '</td>'
      + '<td style="padding:6px 0;font-size:13px;text-align:right;color:' + (o.color || INK) + ';' + (o.bold ? 'font-weight:700;' : '') + 'white-space:nowrap">' + esc(value) + '</td>'
      + '</tr>';
  }

  const lineRows = lines.map(function (l) {
    if (l.kind === 'note') {
      return '<tr><td colspan="2" style="padding:5px 0;font-size:12.5px;color:#025e46">' + esc(l.label) + '</td></tr>';
    }
    return row(
      l.label,
      l.value < 0 ? '\u2212 ' + peso(Math.abs(l.value)) : peso(l.value),
      l.kind === 'discount' ? { color: '#025e46' } : null
    );
  }).join('');

  const scheduleRows = schedule.map(function (s) {
    return '<tr>'
      + '<td style="padding:9px 12px 9px 0;border-top:1px solid ' + LINE + ';font-size:13px;vertical-align:top">'
      +   '<strong style="color:' + INK + '">' + esc(peso(s.amount)) + '</strong>'
      +   '<span style="color:' + MUTED + ';font-size:12px"> \u00a0' + esc(s.pct) + '%</span>'
      +   (s.note ? '<div style="font-size:11.5px;color:' + MUTED + ';margin-top:2px">' + esc(s.note) + '</div>' : '')
      + '</td>'
      + '<td style="padding:9px 0;border-top:1px solid ' + LINE + ';font-size:13px;text-align:right;vertical-align:top">'
      +   '<strong style="color:' + INK + '">' + esc(s.due) + '</strong>'
      +   (s.dueDetail ? '<div style="font-size:11.5px;color:' + MUTED + ';margin-top:2px">' + esc(s.dueDetail) + '</div>' : '')
      + '</td>'
      + '</tr>';
  }).join('');

  const sessionList = (d.sessionDates || []).map(function (iso, i) {
    return '<tr>'
      + '<td style="padding:3px 8px 3px 0;font-size:12px;color:' + MUTED + ';width:22px">' + (i + 1) + '</td>'
      + '<td style="padding:3px 0;font-size:12px;color:' + BODY + '">' + esc(longDate(iso)) + '</td>'
      + '</tr>';
  }).join('');

  const reference = registration.reference || '';
  const pay = program.payment || {};

  return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8" />\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1" />\n'
    + '<title>Enrollment Slip \u2014 ' + esc(reference) + '</title>\n'
    + '<style>\n'
    + '@media print{@page{size:A4;margin:14mm}body{background:#fff!important;padding:0!important}'
    + '.slip{box-shadow:none!important;max-width:none!important}.no-print{display:none!important}}\n'
    + 'body{margin:0;padding:18px 10px;background:#f4f1ea;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#3f3a38;-webkit-text-size-adjust:100%}\n'
    + 'table{border-collapse:collapse;width:100%}\n'
    + '.slip{max-width:640px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 12px 28px -16px rgba(43,22,34,.30)}\n'
    + '</style>\n</head>\n<body>\n<div class="slip">\n'

    /* Head */
    + '<div style="background:' + INK + ';color:#fff;padding:20px 24px">\n'
    + '  <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#9fc6d4;font-weight:700">' + esc(program.school || 'Cordillera School of Digital Arts') + '</div>\n'
    + '  <div style="font-size:21px;font-weight:800;margin-top:4px;letter-spacing:-.01em">Enrollment Slip</div>\n'
    + '  <div style="font-size:12.5px;color:#c9bfe0;margin-top:6px">' + esc(program.name || 'Creative Digital Arts Program') + '</div>\n'
    + '</div>\n'

    /* Reference band */
    + '<div style="background:#eef6f8;padding:12px 24px;border-bottom:1px solid #d8e8ec">\n'
    + '  <table><tr>'
    + '<td style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#2a6577;font-weight:700;text-align:left">Reference</td>'
    + '<td style="font-size:16px;font-weight:800;text-align:right;color:#17414d;letter-spacing:.02em">' + esc(reference) + '</td>'
    + '</tr></table>\n'
    + '  <div style="font-size:11.5px;color:#2a6577;margin-top:4px">Quote this on every transfer, and put it in the subject line when you send your deposit slip.</div>\n'
    + '</div>\n'

    + '<div style="padding:20px 24px 24px">\n'

    /* Enrollment facts */
    + '<div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:' + MUTED + ';font-weight:700;margin-bottom:6px">Enrollment</div>\n'
    + '<table>\n'
    + row('Student', registration.studentName)
    + row('Grade', registration.grade)
    + row('Parent / guardian', registration.parentName)
    + row('Email', registration.parentEmail || registration.studentEmail)
    + row('Learning mode', registration.mode)
    + row('Term', d.termTitle || program.term)
    + row('Schedule', d.scheduleLabel || ((program.schedule || '') + (program.sessions ? ' \u00b7 ' + program.sessions : '')))
    + row('Starts', longDate(d.firstSession))
    + row('Ends', longDate(d.lastSession))
    + '</table>\n'

    /* What it costs */
    + '<div style="margin-top:22px;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:' + MUTED + ';font-weight:700;margin-bottom:4px">What you are paying for</div>\n'
    + '<table>\n' + lineRows
    + '<tr>'
    + '<td style="padding:12px 0 0;border-top:2px solid ' + INK + ';font-size:14px;font-weight:800;color:' + INK + '">Total to pay</td>'
    + '<td style="padding:12px 0 0;border-top:2px solid ' + INK + ';font-size:20px;font-weight:800;color:' + INK + ';text-align:right;white-space:nowrap">' + esc(peso(total)) + '</td>'
    + '</tr>\n</table>\n'

    /* Schedule */
    + '<div style="margin-top:24px;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:' + MUTED + ';font-weight:700;margin-bottom:2px">Payment schedule'
    + (schedule.length > 1 ? ' \u2014 ' + schedule.length + ' payments' : '') + '</div>\n'
    + '<table>' + scheduleRows + '</table>\n'

    /* Sessions */
    + (sessionList
      ? '<div style="margin-top:24px;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:' + MUTED + ';font-weight:700;margin-bottom:4px">The ' + (d.sessionDates || []).length + ' sessions you are buying</div>\n<table>' + sessionList + '</table>\n'
      : '')

    /* Where the money goes */
    + '<div style="margin-top:24px;background:#fbf5ec;border:1px solid ' + LINE + ';border-radius:10px;padding:14px 16px">\n'
    + '  <div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:' + MUTED + ';font-weight:700;margin-bottom:8px">Where to pay</div>\n'
    + '  <div style="font-size:13px;line-height:1.6">\n'
    + '    <strong>' + esc(pay.bank || 'Security Bank Corporation') + '</strong><br />\n'
    + '    Account name: <strong>' + esc(pay.accountName || 'Cordillera School of Digital Arts, Inc.') + '</strong><br />\n'
    + '    Account number: <strong style="letter-spacing:.06em">' + esc(pay.accountNumber || '0000007820893') + '</strong>\n'
    + '  </div>\n'
    + '  <div style="margin-top:10px;padding-top:10px;border-top:1px solid ' + LINE + ';font-size:12.5px;color:#8a1c1c;font-weight:600">\n'
    + '    CSDA will never ask you to deposit to a personal account. If anyone does, stop and call a registrar.\n'
    + '  </div>\n'
    + (instruction.registrars
      ? '  <div style="margin-top:8px;font-size:12.5px">' + esc(instruction.registrars) + '</div>\n'
      : '')
    + '</div>\n'

    /* Deposit slip — both copies */
    + '<div style="margin-top:18px;border:1px solid #d8e8ec;background:#f2f9fb;border-radius:10px;padding:14px 16px">\n'
    + '  <div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#2a6577;font-weight:700;margin-bottom:6px">After you pay \u2014 the deposit slip</div>\n'
    + '  <div style="font-size:12.5px;line-height:1.6;color:#17414d">\n'
    + '    Reply to <strong>this email</strong> with a photo of your deposit slip. Both copies are furnished\n'
    + '    automatically: your reply reaches the school, and the school\u2019s acknowledgement comes back to you.\n'
    + '    Put <strong>' + esc(reference) + '</strong> in the subject line so the slip is matched to this\n'
    + '    enrollment without anyone retyping it.\n'
    + '  </div>\n'
    + '</div>\n'

    /* What happens next */
    + (instruction.nextStep
      ? '<div style="margin-top:18px;font-size:12.5px;line-height:1.6;color:#4a3b41">' + esc(instruction.nextStep) + '</div>\n'
      : '')

    + '<div style="margin-top:20px;padding-top:14px;border-top:1px solid ' + LINE + ';font-size:11.5px;color:' + MUTED + ';line-height:1.6">\n'
    + '  ' + (d.generatedOn ? 'Generated ' + esc(longDate(d.generatedOn)) + '. ' : '')
    + '  This slip states the fees and dates quoted at the time of enrollment. Enrollment is not final until a registrar confirms it and payment is receipted.\n'
    + (program.address ? '  <br />' + esc(program.address) : '')
    + '</div>\n'

    + '</div>\n</div>\n</body>\n</html>';
}

/** Text alternative — every mail client gets a readable version. */
function slipText(data) {
  const d = data || {};
  const r = d.registration || {};
  const total = Number(d.total) || 0;
  const schedule = d.schedule && d.schedule.length
    ? d.schedule
    : buildSchedule({ plan: r.plan, total: total, sessionDates: d.sessionDates });
  const lines = [
    'ENROLLMENT SLIP',
    'Reference: ' + (r.reference || ''),
    '',
    'Student:  ' + (r.studentName || ''),
    'Grade:    ' + (r.grade || ''),
    'Parent:   ' + (r.parentName || ''),
    'Email:    ' + (r.parentEmail || r.studentEmail || ''),
    'Mode:     ' + (r.mode || ''),
    'Term:     ' + (d.termTitle || ''),
    'Starts:   ' + longDate(d.firstSession),
    'Ends:     ' + longDate(d.lastSession),
    '',
    'TOTAL TO PAY: ' + peso(total),
    '',
    'PAYMENT SCHEDULE'
  ];
  schedule.forEach(function (s) {
    lines.push('  ' + s.pct + '%   ' + peso(s.amount) + '   due ' + s.due);
  });
  lines.push('',
    'WHERE TO PAY',
    '  Security Bank Corporation',
    '  Cordillera School of Digital Arts, Inc.',
    '  Account 0000007820893',
    '',
    'Reply to the email with a photo of your deposit slip and ' + (r.reference || '') + ' in the subject line.');
  return lines.join('\n');
}

module.exports = {
  renderSlip: renderSlip,
  slipText: slipText,
  buildSchedule: buildSchedule,
  buildLines: buildLines,
  peso: peso,
  longDate: longDate,
  weekdayDate: weekdayDate,
  addDays: addDays,
  esc: esc,
  PLAN_SHAPES: PLAN_SHAPES,
  FIRST_PAYMENT_GRACE_DAYS: FIRST_PAYMENT_GRACE_DAYS
};

/* ── The attachment ──────────────────────────────────────────────────────
   Built once per enrollment and handed to both emails, so the school's copy
   and the family's copy are the same bytes. A slip that differs between the
   two sides is a dispute waiting to happen.

   The filename carries the reference. A registrar with forty of these in a
   downloads folder needs to find one without opening any of them. */
function buildAttachment(data) {
  const reference = (data && data.registration && data.registration.reference) || 'enrollment';
  const safe = String(reference).replace(/[^A-Za-z0-9-]/g, '');
  return {
    filename: 'CSDA-Enrollment-Slip-' + safe + '.html',
    content: renderSlip(data),
    contentType: 'text/html; charset=utf-8'
  };
}

module.exports.buildAttachment = buildAttachment;
