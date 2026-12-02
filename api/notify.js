'use strict';

const { getSubmissionConfig } = require('../lib/config');
const { applyCors, readBody, clientIp, methodGuard } = require('../lib/http');
const { validateNotify } = require('../lib/validation');
const { sendToAppsScript, publicError } = require('../lib/apps-script');

function statusFor(code) {
  if (code === 'RATE_LIMITED') return 429;
  if (code === 'IDEMPOTENCY_CONFLICT') return 409;
  if (code === 'INVALID_REQUEST' || code === 'INVALID_CONSENT') return 400;
  if (code === 'WEBHOOK_TIMEOUT') return 504;
  if (
    code === 'SUBMISSIONS_DISABLED' ||
    code === 'SHEET_NOT_FOUND' ||
    code === 'SCHEMA_MISMATCH' ||
    code === 'SERVER_CONFIG_ERROR' ||
    code === 'BUSY'
  ) return 503;
  return 502;
}

module.exports = async function handler(req, res) {
  const config = getSubmissionConfig();

  if (!applyCors(req, res, config.allowedOrigin)) {
    res.status(403).json({ ok: false, stored: false, error: 'Origin not allowed' });
    return;
  }
  if (!methodGuard(req, res)) return;
  if (!config.ready) {
    res.status(503).json({
      ok: false,
      stored: false,
      error: 'Program-update requests are unavailable until setup and privacy approval are complete.'
    });
    return;
  }

  const body = readBody(req);
  if (String(body.website || '').trim()) {
    res.status(204).end();
    return;
  }

  const checked = validateNotify(body, config);
  if (!checked.ok) {
    res.status(400).json({
      ok: false,
      stored: false,
      error: Object.values(checked.errors)[0] || 'Please check the submitted details.',
      fields: checked.errors
    });
    return;
  }

  const requestId = checked.data.requestId;
  try {
    const saved = await sendToAppsScript(
      'notify',
      checked.data,
      { ip: clientIp(req), contact: checked.data.guardianEmail },
      config
    );

    console.log('[notify] stored', {
      requestId,
      reference: saved.reference,
      duplicate: saved.duplicate === true
    });

    res.status(200).json({
      ok: true,
      stored: true,
      requestId,
      reference: saved.reference,
      duplicate: saved.duplicate === true,
      message: 'Your contact details were saved for this program update.'
    });
  } catch (error) {
    const code = (error && error.code) || 'WEBHOOK_FAILED';
    console.error('[notify] not stored', { requestId, code });
    if (code === 'RATE_LIMITED') res.setHeader('Retry-After', '600');
    res.status(statusFor(code)).json({
      ok: false,
      stored: false,
      requestId,
      error: error && error.message ? error.message : publicError(code)
    });
  }
};
