'use strict';

/**
 * POST /api/notify
 *
 * "Coming Soon" waitlist capture. Emails the school inbox so the team has a
 * real list when Terms 2–4 open. Nothing is stored server-side (stateless).
 *
 * Body: { email, interest, website? }
 */

const { isValidEmail, clean, getConfig, sendMail } = require('../lib/email');
const { waitlistNotification } = require('../lib/templates');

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
  const email = clean(body.email, 254);
  const interest = clean(body.interest, 120) || 'Program updates';

  if (!isValidEmail(email)) {
    res.status(400).json({
      ok: false,
      error: 'Please enter a valid email address.',
      fields: { email: 'Please enter a valid email address.' }
    });
    return;
  }

  if (clean(body.website, 100)) {
    res.status(200).json({ ok: true });
    return;
  }

  const message = waitlistNotification({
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
    res.status(502).json({
      ok: false,
      error: 'We could not save your request. Please email courseregistration.csda@gmail.com.',
      contact: config.schoolEmail
    });
    return;
  }

  res.status(200).json({ ok: true });
};
