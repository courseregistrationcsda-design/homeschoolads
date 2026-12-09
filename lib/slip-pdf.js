/* ══════════════════════════════════════════════════════════════════════════
   THE ENROLLMENT SLIP, AS A PDF
   ──────────────────────────────────────────────────────────────────────────
   The slip used to be sent as a .html attachment. It was readable on a laptop
   and unusable everywhere else: Gmail on a phone refuses to preview HTML, so
   the attachment arrived as a file the family could not open, and a parent who
   cannot read their own receipt has no way to check what they owe.

   So the same facts are laid out as a real PDF, built from the same numbers
   the HTML slip and the page use. Nothing is screenshotted: text is drawn with
   the standard Helvetica faces that every PDF reader already has, which keeps
   the file around 3 KB, makes every figure selectable and searchable, and
   means the slip still opens in ten years with no font to ship alongside it.

   The HTML slip is still generated — it is what a browser should show if
   someone opens the file in a browser — but the attachment a family receives
   is this.
   ══════════════════════════════════════════════════════════════════════════ */

const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

/* ── Palette, matching the page ─────────────────────────────────────────── */
const INK = rgb(0.133, 0.102, 0.227); // #221a3a
const TEAL = rgb(0.102, 0.396, 0.467); // #1a6577
const PALE = rgb(0.933, 0.965, 0.973); // #eef6f8
const MUTED = rgb(0.482, 0.447, 0.439); // #7b7270
const BODY = rgb(0.247, 0.227, 0.22); // #3f3a38
const RULE = rgb(0.914, 0.878, 0.831); // #e9e0d4
const GREEN = rgb(0.008, 0.369, 0.275); // #025e46
const WHITE = rgb(1, 1, 1);

/* A4 in points. The slip is designed to fit one page exactly; if a family has
   more sessions than fit, a second page continues rather than shrinking the
   type until it is unreadable. */
const A4 = { w: 595.28, h: 841.89 };
const MARGIN = 46;
const CONTENT_W = A4.w - MARGIN * 2;

/* WinAnsi cannot encode these, and drawText throws on an unencodable glyph —
   which would lose the whole slip over a stray dash. Folding them to ASCII is
   the difference between a document that sends and a stack trace. */
function toWinAnsi(text) {
  return String(text === undefined || text === null ? '' : text)
    .replace(/\u2014|\u2013|\u2212/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u00B7\u2022]/g, '\u00b7') // middle dot survives WinAnsi
    .replace(/\u00D7/g, 'x')
    .replace(/[^\x00-\xFF\u00b7]/g, ''); // drop anything else unencodable
}

/* Greedy wrap. PDF has no paragraphs, so every line is measured and placed. */
function wrap(text, font, size, maxWidth) {
  const words = toWinAnsi(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  words.forEach(function (word) {
    const next = line ? line + ' ' + word : word;
    if (font.widthOfTextAtSize(next, size) > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  });
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/* A session date may arrive as "2027-01-22" (what lib/calendar.js stores) or
   already formatted as "January 22, 2027". The slip printed the raw ISO form
   for a while, which is not how anyone writes a date on a document a parent
   reads. Normalise here so every caller need not remember which it has. */
function readableDate(value) {
  const s = String(value === undefined || value === null ? '' : value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return new Date(s + 'T00:00:00+08:00').toLocaleDateString('en-US', {
    timeZone: 'Asia/Manila', month: 'long', day: 'numeric', year: 'numeric'
  });
}

function money(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 'PHP 0';
  return 'PHP ' + Math.round(v).toLocaleString('en-PH');
}

/* ══════════════════════════════════════════════════════════════════════════
   The renderer. Returns a Uint8Array of PDF bytes.
   ══════════════════════════════════════════════════════════════════════════ */
async function renderSlipPdf(data) {
  const o = data || {};
  const program = o.program || {};
  const reg = o.registration || {};
  const reference = o.reference || reg.reference || 'CSDA-00000-0000';
  const total = Number(o.total) || 0;
  const lines = Array.isArray(o.lines) ? o.lines : [];
  const schedule = Array.isArray(o.schedule) ? o.schedule : [];
  const sessionDates = Array.isArray(o.sessionDates) ? o.sessionDates : [];
  const generatedOn = o.generatedOn || '';

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);

  let page = doc.addPage([A4.w, A4.h]);
  let y = A4.h;

  const newPage = function () {
    page = doc.addPage([A4.w, A4.h]);
    y = A4.h - MARGIN;
  };
  /* Reserve the footer strip too: it is drawn below the bottom margin, and
     content that ran to MARGIN would sit on top of it. */
  const need = function (space) {
    if (y - space < MARGIN + 4) newPage();
  };

  /* Text helpers -------------------------------------------------------- */
  const text = function (str, x, yy, opts) {
    const cfg = opts || {};
    page.drawText(toWinAnsi(str), {
      x: x,
      y: yy,
      size: cfg.size || 10,
      font: cfg.font || font,
      color: cfg.color || BODY,
      maxWidth: cfg.maxWidth
    });
  };
  const right = function (str, xRight, yy, opts) {
    const cfg = opts || {};
    const f = cfg.font || font;
    const size = cfg.size || 10;
    const s = toWinAnsi(str);
    page.drawText(s, {
      x: xRight - f.widthOfTextAtSize(s, size),
      y: yy,
      size: size,
      font: f,
      color: cfg.color || BODY
    });
  };
  const hrule = function (yy, color, thickness) {
    page.drawLine({
      start: { x: MARGIN, y: yy },
      end: { x: A4.w - MARGIN, y: yy },
      thickness: thickness || 0.6,
      color: color || RULE
    });
  };
  /* A small caps section label, always followed by a rule. */
  const section = function (label, gapBefore) {
    need((gapBefore || 0) + 30);
    y -= gapBefore || 0;
    text(label.toUpperCase(), MARGIN, y, {
      size: 7.5,
      font: bold,
      color: MUTED
    });
    y -= 5;
    hrule(y, RULE, 0.6);
    y -= 12;
  };
  /* label ......... value, the workhorse row of the whole document. */
  const row = function (label, value, opts) {
    const cfg = opts || {};
    need(18);
    text(label, MARGIN, y, { size: 9, color: MUTED });
    right(value, A4.w - MARGIN, y, {
      size: cfg.size || 9.5,
      font: cfg.bold ? bold : font,
      color: cfg.color || INK
    });
    y -= cfg.gap || 14;
  };

  /* ── Header band ──────────────────────────────────────────────────────── */
  /* The slip is a receipt a family keeps, and it arrived without the one thing
     that makes a receipt look like the school's: the mark, the address, and a
     number to ring. The band carries the logo; the letterhead line under it
     carries the rest, in the same words the site and the brochure use. */
  const HEADER_H = 96;
  page.drawRectangle({
    x: 0,
    y: A4.h - HEADER_H,
    width: A4.w,
    height: HEADER_H,
    color: INK
  });

  /* The mark is dark ink on transparency, so it needs a light plate to sit on
     inside a dark band — drawn white on white, it would disappear. */
  const LOGO_W = 118;
  const LOGO_H = LOGO_W * (349 / 1200);   // the lockup's own proportions
  const PLATE_PAD = 7;
  const PLATE_W = LOGO_W + PLATE_PAD * 2;
  const PLATE_H = LOGO_H + PLATE_PAD * 2;
  const PLATE_X = MARGIN - 2;
  const PLATE_Y = A4.h - HEADER_H / 2 - PLATE_H / 2;
  let logoDrawn = false;
  try {
    const logoBytes = require('fs').readFileSync(
      require('path').join(__dirname, '..', 'assets', 'csda-logo-slip.png')
    );
    const logo = await doc.embedPng(logoBytes);
    page.drawRectangle({
      x: PLATE_X, y: PLATE_Y, width: PLATE_W, height: PLATE_H, color: WHITE
    });
    page.drawImage(logo, {
      x: PLATE_X + PLATE_PAD, y: PLATE_Y + PLATE_PAD, width: LOGO_W, height: LOGO_H
    });
    logoDrawn = true;
  } catch (e) {
    /* A missing asset must not cost the family their receipt. The band still
       names the school in words, which is what a registrar reads anyway. */
    text(program.school || 'Cordillera School of Digital Arts', PLATE_X, A4.h - 40, {
      size: 9, font: bold, color: WHITE
    });
  }

  const TITLE_X = logoDrawn ? PLATE_X + PLATE_W + 16 : PLATE_X;
  text('Enrollment Slip', TITLE_X, A4.h - 46, { size: 19, font: bold, color: WHITE });
  text(program.name || 'Creative Digital Arts Program', TITLE_X, A4.h - 62, {
    size: 8.5,
    color: rgb(0.788, 0.749, 0.878)
  });
  /* The reference sits in the band, where it cannot be missed. */
  right('REFERENCE', A4.w - MARGIN, A4.h - 40, {
    size: 7,
    font: bold,
    color: rgb(0.624, 0.776, 0.831)
  });
  right(reference, A4.w - MARGIN, A4.h - 58, { size: 13, font: mono, color: WHITE });

  /* ── Letterhead: address and contacts ─────────────────────────────────── */
  y = A4.h - HEADER_H - 14;
  const schoolAddress = program.address || o.address || '';
  /* `role` is optional — the school's own PROGRAM records carry only a name and
     a number, and an unguarded r.role printed the word "undefined" onto a
     receipt. */
  const registrarLine = (program.registrars || [])
    .map(function (r) {
      const who = [r.role, r.name].filter(Boolean).join(' ');
      return r.phone ? who + ', ' + r.phone : who;
    })
    .filter(Boolean)
    .join('   ·   ');
  const schoolEmail = program.email || 'horizonenrollments.csda@gmail.com';

  if (schoolAddress) {
    text(schoolAddress, MARGIN, y, { size: 7.4, color: BODY, maxWidth: CONTENT_W });
    y -= 10;
  }
  if (registrarLine || schoolEmail) {
    const contact = [registrarLine, schoolEmail].filter(Boolean).join('   ·   ');
    text(contact, MARGIN, y, { size: 7.4, color: MUTED, maxWidth: CONTENT_W });
    y -= 10;
  }
  y -= 8;

  /* ── Status strip ─────────────────────────────────────────────────────── */
  const stripH = 26;
  page.drawRectangle({
    x: MARGIN,
    y: y - stripH + 8,
    width: CONTENT_W,
    height: stripH,
    color: PALE
  });
  text('Quote this reference on every transfer, and in the subject line of your deposit-slip email.',
    MARGIN + 10, y - 8, { size: 8, color: TEAL });
  y -= stripH + 12;

  /* ── Enrollment facts ─────────────────────────────────────────────────── */
  section('Enrollment');
  const termTitle = o.termTitle || program.term || 'Term 1';
  row('Student', reg.studentName || '-');
  row('Grade', reg.grade || '-');
  row('Parent / guardian', reg.parentName || '-');
  row('Email', reg.parentEmail || reg.studentEmail || '-');
  row('Learning mode', reg.mode || '-');
  row('Term', termTitle);
  row('Schedule', o.scheduleLabel || program.schedule || 'Fridays, 3:30-5:00 PM');
  if (o.firstSession) row('Starts', o.firstSession);
  if (o.lastSession) row('Ends', o.lastSession);
  if (reg.siblingName) row('Second child', reg.siblingName + (reg.siblingGrade ? ' (' + reg.siblingGrade + ')' : ''));

  if (generatedOn) {
    y -= 4;
    text('Prepared ' + generatedOn, MARGIN, y, { size: 8, color: MUTED });
    y -= 12;
  }

  /* ── What it costs ────────────────────────────────────────────────────── */
  section('What you are paying for', 12);

  if (!lines.length) {
    row('Term fee', money(total), { bold: true });
  } else {
    lines.forEach(function (l) {
      need(18);
      const isCredit = Number(l.value) < 0;
      text(l.label || '', MARGIN, y, { size: 9.5, color: BODY });
      if (l.note) {
        const noteLines = wrap(l.note, font, 7.5, CONTENT_W * 0.55);
        y -= 10;
        noteLines.forEach(function (nl) {
          text(nl, MARGIN, y, { size: 7.5, color: MUTED });
          y -= 9;
        });
        y += 10;
      }
      right(
        isCredit ? '- ' + money(Math.abs(Number(l.value))) : money(Number(l.value)),
        A4.w - MARGIN,
        y,
        { size: 10, font: bold, color: isCredit ? GREEN : INK }
      );
      y -= 16;
    });
  }

  /* Total, deliberately loud. */
  need(46);
  y -= 4;
  hrule(y + 8, INK, 1.4);
  y -= 10;
  text('Total to pay', MARGIN, y, { size: 12, font: bold, color: INK });
  right(money(total), A4.w - MARGIN, y, { size: 17, font: bold, color: INK });
  y -= 24;

  /* ── Payment schedule ─────────────────────────────────────────────────── */
  if (schedule.length) {
    section(
      'Payment schedule' + (schedule.length > 1 ? ' - ' + schedule.length + ' payments' : ''),
      8
    );
    schedule.forEach(function (s) {
      const detail = [];
      if (s.pct) detail.push(s.pct + '%');
      if (s.due) detail.push(s.due);
      need(30);
      /* Bullet + percent + amount on one line... */
      text(String(s.index) + '.', MARGIN, y, { size: 9, font: bold, color: TEAL });
      text(detail.join('  \u00b7  ') || 'Payment', MARGIN + 16, y, { size: 9.5, color: BODY });
      right(money(s.amount), A4.w - MARGIN, y, { size: 10, font: bold, color: INK });
      y -= 11;
      /* ...then the reason it falls due when it does. */
      const sub = s.dueDetail || s.note || '';
      if (sub) {
        wrap(sub, font, 7.5, CONTENT_W - 30).forEach(function (l) {
          if (y < MARGIN + 24) newPage();
          text(l, MARGIN + 16, y, { size: 7.5, color: MUTED });
          y -= 9;
        });
      }
      y -= 6;
    });
  }

  /* ── The sessions being bought ────────────────────────────────────────── */
  if (sessionDates.length) {
    section('The ' + sessionDates.length + ' sessions you are buying', 8);
    sessionDates.forEach(function (d, i) {
      need(15);
      text(String(i + 1) + '.', MARGIN, y, { size: 9, font: bold, color: MUTED });
      text(readableDate(d), MARGIN + 18, y, { size: 9.5, color: BODY });
      y -= 13;
    });
  }

  /* ── Where the money goes ─────────────────────────────────────────────── */
  if (program.bank) {
    section('Where the money goes', 10);
    const b = program.bank;
    row('Bank', b.bank || 'Security Bank Corporation');
    row('Account name', b.name || 'Cordillera School of Digital Arts, Inc.');
    row('Account number', b.account || '0000007820893', { bold: true });
    y -= 2;
    wrap(
      'CSDA will never ask you to deposit to a personal account.',
      font, 7.5, CONTENT_W
    ).forEach(function (l) {
      text(l, MARGIN, y, { size: 7.5, color: MUTED });
      y -= 9;
    });
  }

  /* ── What happens next ────────────────────────────────────────────────── */
  section('What happens next', 10);
  const steps = [
    '1.  A registrar calls the number you left to confirm the student, the term and the exact amount.',
    '2.  Only then do you pay. Deposit or transfer, then photograph the slip or receipt.',
    '3.  Reply to your confirmation email with the photograph and your reference in the subject, within three days.',
    '4.  You receive the class link and the Google Drive folder by ' + (o.materialsDate || 'January 11, 2027') + '.'
  ];
  steps.forEach(function (step) {
    wrap(step, font, 8.5, CONTENT_W).forEach(function (l) {
      if (y < MARGIN + 30) newPage();
      text(l, MARGIN, y, { size: 8.5, color: BODY });
      y -= 10.5;
    });
    y -= 2;
  });

  /* ── Footer ───────────────────────────────────────────────────────────────
     Drawn last so it can state the page count, which is only known now. It sits
     below the bottom margin (a footer, not content) so a full page of rows
     cannot collide with it. */
  const pages = doc.getPages();
  pages.forEach(function (p, i) {
    const yy = MARGIN - 22;
    p.drawLine({
      start: { x: MARGIN, y: yy + 14 },
      end: { x: A4.w - MARGIN, y: yy + 14 },
      thickness: 0.6,
      color: RULE
    });
    const note = 'Not final until a registrar confirms and payment is receipted. Keep this slip.';
    p.drawText(toWinAnsi(note), { x: MARGIN, y: yy, size: 7.5, font: font, color: MUTED });
    const pageNo = 'Page ' + (i + 1) + ' of ' + pages.length;
    p.drawText(toWinAnsi(pageNo), {
      x: A4.w - MARGIN - font.widthOfTextAtSize(pageNo, 7.5),
      y: yy,
      size: 7.5,
      font: font,
      color: MUTED
    });
  });

  doc.setTitle('Enrollment Slip ' + reference);
  doc.setAuthor(program.school || 'Cordillera School of Digital Arts, Inc.');
  doc.setSubject(
    (o.termTitle || program.term || 'Enrollment') + ' - ' + money(total)
  );
  doc.setCreator('CSDA Creative Digital Arts Program');

  return doc.save();
}

module.exports = { renderSlipPdf, toWinAnsi, money, readableDate };
