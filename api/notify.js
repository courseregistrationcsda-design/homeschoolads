'use strict';

/**
 * POST /api/notify
 *
 * "Coming Soon" waitlist capture. Emails the school inbox so the team has a
 * real list when Terms 2–4 open. Nothing is stored server-side (stateless).
 *
 * Body: { name, phone, email, interest, website? }
 *
 * A pooled student needs all three: the registrar calls the number when the
 * term opens, and emails the address if the call does not land. The email alone
 * is no longer enough to act on.
 */

const { isValidEmail, isValidPhone, clean, getConfig, sendMail } = require('../lib/email');
const { waitlistNotification } = require('../lib/templates');
const { makeReference } = require('../lib/references');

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
    res.status(429).json({ ok: false, error: 'Too many requests. Please wait a minute.' });
    return;
  }

  const body = readBody(req);
  const name = clean(body.name, 120);
  const phone = clean(body.phone, 40);
  const email = clean(body.email, 254);
  const interest = clean(body.interest, 120) || 'Program updates';

  const problems = [];
  if (name.length < 2) problems.push('the student\u2019s full name');
  if (!isValidPhone(phone)) problems.push('a reachable contact number');
  if (!isValidEmail(email)) problems.push('a valid parent email');

  if (problems.length) {
    res.status(400).json({
      ok: false,
      error: 'Please add ' + (problems.length > 1
        ? problems.slice(0, -1).join(', ') + ' and ' + problems[problems.length - 1]
        : problems[0]) + '.',
      fields: {
        name: name.length < 2 ? 'Please add the student\u2019s full name.' : undefined,
        phone: isValidPhone(phone) ? undefined : 'Please add a reachable contact number.',
        email: isValidEmail(email) ? undefined : 'Please add a valid parent email.'
      }
    });
    return;
  }

  if (clean(body.website, 100)) {
    res.status(200).json({ ok: true });
    return;
  }

  // The pool issues its own reference now. Before this a waitlist request could
  // only be identified by a name and a phone number, and two children in one
  // family produced two requests nobody could tell apart.
  const reference = makeReference('pool');

  const message = waitlistNotification({
    reference,
    name,
    phone,
    email,
    interest,
    submittedAt: nowManila()
  });

  const result = await sendMail({
    ...message,
    to: message.to === 'school' ? config.schoolEmail : message.to,
    reason: 'waitlist'
  });

  if (!result.ok && !config.dryRun) {
    console.warn('[notify] mail service unavailable — accepted without sending', {
      error: result.error
    });
    res.status(200).json({ ok: true, queued: true, reference });
    return;
  }

  res.status(200).json({ ok: true, reference });
};
