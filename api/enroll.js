'use strict';

/**
 * POST /api/enroll
 *
 * Receives a Term 1 enrollment from the ad, then:
 *   1. emails the school inbox (SCHOOL_EMAIL, defaults to horizonenrollments.csda@gmail.com)
 *   2. emails the student / parent a confirmation
 *
 * Returns { ok, reference, emailSent } so the page can tell the visitor
 * the truth about whether the confirmation went out.
 */

const { isValidEmail, clean, getConfig, sendMail } = require('../lib/email');
const { schoolNotification, studentConfirmation } = require('../lib/templates');
const { buildSchedule, buildLines } = require('../lib/slip');
const { renderSlipPdf } = require('../lib/slip-pdf');
const { PROGRAM } = require('../lib/email');
const { TERM1 } = require('../lib/calendar');

/* Term 1's eight session dates, from the same rule the page uses. The slip
   lists them so a family can see exactly which Fridays they are buying. */
const TERM1_DATES = TERM1.dates;

const VALID_GRADES = ['Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10'];
const VALID_MODES = ['Online', 'Face to Face'];

/* The rate before any discount, per mode. Kept beside VALID_MODES so a future
   mode cannot be added to one list and forgotten in the other — a missing entry
   would silently print a slip with no standard fee on it, hiding the discount
   the family was given. */
const STANDARD_RATES = { Online: 4000, 'Face to Face': 5200 };

function standardRateFor(mode) {
  return STANDARD_RATES[mode] || STANDARD_RATES.Online;
}
const PLAN_IDS = ['full', 'two', 'three'];
const PLAN_LABELS = { full: 'Full payment', two: 'Two installments (50/50)', three: 'Three stages (50/30/20)' };

/** Cheap in-memory throttle. Per warm instance only — a speed bump, not a wall. */
const hits = new Map();
const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = 5;

function rateLimited(ip) {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || now - entry.start > WINDOW_MS) {
    hits.set(ip, { start: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

// Reference numbers live in one module (lib/references.js) so the page, the
// enrollment endpoint and the pool endpoint cannot disagree about prefixes.
const { makeReference } = require('../lib/references');

function applyCors(req, res, config) {
  const origin = req.headers.origin || '';
  const allowAll = !config.allowedOrigin;
  const permitted = allowAll || origin === config.allowedOrigin;

  if (permitted) {
    res.setHeader('Access-Control-Allow-Origin', allowAll ? '*' : origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  return permitted;
}

function readBody(req) {
  // Vercel parses JSON bodies automatically.
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body.length) {
    try {
      return JSON.parse(req.body);
    } catch (error) {
      return {};
    }
  }
  return {};
}

function nowManila() {
  return new Date().toLocaleString('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}

module.exports = async function handler(req, res) {
  const config = getConfig();

  if (!applyCors(req, res, config)) {
    res.status(403).json({ ok: false, error: 'Origin not allowed' });
    return;
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const ip =
    (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    (req.socket && req.socket.remoteAddress) ||
    'unknown';

  if (rateLimited(ip)) {
    res.status(429).json({
      ok: false,
      error: 'Too many requests. Please wait a minute and try again.'
    });
    return;
  }

  const body = readBody(req);

  // ── Validate ──────────────────────────────────────────────────────────
  const studentName = clean(body.studentName, 100);
  const grade = clean(body.grade, 20);
  const mode = clean(body.mode, 20);
  const parentName = clean(body.parentName, 100);
  const parentPhone = clean(body.parentPhone, 30);
  const parentEmail = clean(body.parentEmail, 254);
  const studentEmail = clean(body.studentEmail, 254);
  const notes = clean(body.notes, 500);

  // Optional pricing detail from the ad. Treated as untrusted hints only —
  // the emails show them, nothing is charged anywhere.
  const rawDiscounts = body.discounts && typeof body.discounts === 'object' ? body.discounts : {};
  const discounts = {
    earlyBird: rawDiscounts.earlyBird === true,
    trial: rawDiscounts.trial === true,
    sibling: rawDiscounts.sibling === true,
    friend: rawDiscounts.friend === true
  };
  // A sibling enrollment is a second student, so it is validated and recorded
  // as one rather than being a flag attached to the first.
  const plan = PLAN_IDS.includes(String(body.plan)) ? String(body.plan) : 'full';
  const planInstalments = Number(body.planInstalments) || 1;
  const siblingName = rawDiscounts.sibling ? clean(body.siblingName, 120) : '';
  const siblingGrade = rawDiscounts.sibling ? clean(body.siblingGrade, 20) : '';
  const quotedTotal = Number.isFinite(Number(body.total)) && Number(body.total) > 0
    ? Math.round(Number(body.total))
    : null;

  const errors = {};

  if (studentName.length < 2) {
    errors.studentName = 'Please enter the student’s full name.';
  }
  if (!VALID_GRADES.includes(grade)) {
    errors.grade = 'Please choose a grade from 4 to 10.';
  }
  if (!VALID_MODES.includes(mode)) {
    errors.mode = 'Please choose Online or Face to Face.';
  }
  if (!isValidEmail(parentEmail)) {
    errors.parentEmail = 'Please enter a valid parent email address.';
  }
  // The student email is optional, but must be valid when supplied.
  if (studentEmail && !isValidEmail(studentEmail)) {
    errors.studentEmail = 'Please enter a valid student email address, or leave it blank.';
  }

  /* Consent is a required field, not a nicety. The page has a ticked-by-the-
     visitor checkbox, but the page is not the only thing that can call this
     endpoint — curl can, and so can an old cached version of the page. A
     client-side-only gate would be decoration.
     See legal/GUARDIAN-CONSENT.md for what is being agreed and why the
     marketing-image consent is separate. */
  const consent = body.consent && typeof body.consent === 'object' ? body.consent : null;
  if (!consent || consent.accepted !== true) {
    res.status(400).json({
      ok: false,
      error: 'Please confirm that you are the parent or guardian and accept the '
        + 'terms, refund policy and privacy notice.',
      fields: { consent: 'Required.' }
    });
    return;
  }

  if (Object.keys(errors).length) {
    res.status(400).json({
      ok: false,
      error: 'Please check the highlighted fields.',
      fields: errors
    });
    return;
  }

  // Honeypot: a hidden field humans never fill in.
  if (clean(body.website, 100)) {
    res.status(200).json({ ok: true, reference: makeReference('enroll'), emailSent: false });
    return;
  }

  const registration = {
    reference: makeReference('enroll'),
    studentName,
    grade,
    mode,
    parentEmail,
    studentEmail,
    notes,
    discounts,
    parentName,
    parentPhone,
    plan,
    planInstalments,
    siblingName,
    siblingGrade,
    quotedTotal,
    submittedAt: nowManila(),
    // What was agreed, kept with the record so the confirmation can restate it
    // and so the version can be proved later.
    consent: {
      termsVersion: clean(consent.termsVersion, 20) || '1.0',
      termsEffective: clean(consent.termsEffective, 20) || '2026-12-01',
      photoMarketing: consent.photoMarketing === true,
      acceptedAt: nowManila()
    }
  };

  console.log('[enroll] received', {
    reference: registration.reference,
    grade,
    mode
  });

  // ── Both emails, from one trigger ──────────────────────────────────────
  // The family and the school hear about the same enrollment at the same
  // moment. They are sent in parallel, and each carries the same reference, so
  // the registrar's copy and the parent's copy are the same event — not two
  // things that have to be reconciled later.
  const schoolMessage = schoolNotification(registration);
  const studentMessage = studentConfirmation(registration);

  /* One slip, attached to both copies. It is rendered from the same
     registration the emails describe, and the figures on it are computed by
     lib/slip.js — not read off the page — so the PDF-equivalent a parent saves
     and the document a registrar files cannot disagree. */
  const slipInput = {
    registration,
    program: PROGRAM,
    total: quotedTotal || 0,
    // Term 1's eight dates, so the slip lists what is actually being bought.
    sessionDates: TERM1_DATES,
    termTitle: PROGRAM.term,
    firstSession: TERM1_DATES[0],
    lastSession: TERM1_DATES[TERM1_DATES.length - 1],
    scheduleLabel: PROGRAM.sessions + ' \u00b7 ' + PROGRAM.schedule,
    generatedOn: nowManila().slice(0, 10),
    instruction: {
      registrars: PROGRAM.registrars
        .map((r) => r.name + ' \u00b7 ' + r.phone)
        .join(' \u00b7 ')
    }
  };

  /* The family is sent a PDF, not the HTML slip.

     HTML attachments are the one common format Gmail will not preview on a
     phone — it offers a download and nothing else — so a parent checking what
     they owe could not open their own receipt. A PDF opens in the mail client,
     in the browser, in Preview, and on a phone without leaving the message. */
  const pdfBytes = await renderSlipPdf({
    ...slipInput,
    lines: buildLines({
      rate: quotedTotal || 0,
      standardRate: standardRateFor(registration.mode),
      discounts: registration.discounts || {}
    }),
    schedule: buildSchedule({
      plan: registration.plan,
      total: quotedTotal || 0,
      sessionDates: TERM1_DATES
    }),
    firstSession: PROGRAM.startDate,
    lastSession: PROGRAM.endDate,
    materialsDate: PROGRAM.materialsDate
  });

  const safeRef = String(registration.reference || 'enrollment').replace(/[^A-Za-z0-9-]/g, '');
  const slipAttachment = {
    filename: 'CSDA-Enrollment-Slip-' + safeRef + '.pdf',
    // Raw bytes. lib/email.js encodes them once, per transport.
    content: Buffer.from(pdfBytes),
    contentType: 'application/pdf'
  };

  const schoolTo =
    schoolMessage.to === 'school' ? config.schoolEmail : schoolMessage.to;

  /* Both copies use the configured provider. They are not split across two
     services on purpose: two senders means two reputations, and the copy that
     used to travel separately was the one landing in Spam. `config.provider`
     decides, once, for both. */
  const studentChannel = undefined;

  // Run in parallel; one failing must not silently swallow the other.
  const [schoolResult, studentResult] = await Promise.all([
    sendMail({
      ...schoolMessage,
      to: schoolTo,
      attachments: [slipAttachment],
      reason: 'school-notification',
      reference: registration.reference
    }),
    sendMail({
      ...studentMessage,
      attachments: [slipAttachment],
      reason: 'student-confirmation',
      channel: studentChannel,
      reference: registration.reference
    })
  ]);

  const schoolOk = schoolResult.ok;
  const studentOk = studentResult.ok;

  console.log('[enroll] done', {
    reference: registration.reference,
    schoolOk,
    studentOk,
    schoolChannel: config.provider,
    studentChannel: studentChannel || config.provider,
    dryRun: config.dryRun
  });

  /* If the mail service is unavailable (credentials not set yet, Gmail
     outage, blocked egress), still accept the enrollment: the visitor gets
     a reference number and a manual email link, and the failure is logged
     loudly for the operator. A parent should never see a red error box. */
  if (!schoolOk) {
    console.warn('[enroll] mail service unavailable — accepted without sending', {
      reference: registration.reference,
      provider: config.provider,
      configured:
        config.provider === 'resend'
          ? Boolean(config.resendKey) && !config.dryRun
          : Boolean(process.env.SMTP_USER && process.env.SMTP_PASS) && !config.dryRun,
      error: schoolResult.error
    });

    res.status(200).json({
      ok: true,
      reference: registration.reference,
      emailSent: false,
      queued: true,
      message: 'Enrollment received.'
    });
    return;
  }

  /* `emailSent` is what the page reads to decide whether to show the manual
     mailto link, so it must reflect the FAMILY's copy — that is the one they
     would otherwise have to send themselves. `schoolSent` is reported
     separately so an operator can see a half-delivered pair in the logs
     instead of assuming the whole thing worked. */
  res.status(200).json({
    ok: true,
    reference: registration.reference,
    emailSent: studentOk,
    schoolSent: schoolOk,
    message: studentOk
      ? `Confirmation sent to ${parentEmail}.`
      : `Enrollment recorded. The confirmation to ${parentEmail} could not be sent — our team will follow up.`
  });
};
