'use strict';

const { getSubmissionConfig } = require('../lib/config');
const { applyCors, readBody, clientIp, methodGuard } = require('../lib/http');
const { validateEnrollment } = require('../lib/validation');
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
      error: 'Enrollment requests are unavailable until setup and privacy approval are complete.'
    });
    return;
  }

  const body = readBody(req);
  if (String(body.website || '').trim()) {
    res.status(204).end();
    return;
  }

  const checked = validateEnrollment(body, config);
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
      'enrollment',
      checked.data,
      { ip: clientIp(req), contact: checked.data.guardianEmail },
      config
    );
    const parentEmailSent = saved.parentEmailStatus === 'sent';
    const staffEmailSent = saved.staffEmailStatus === 'sent';
    const allMailSent = parentEmailSent && staffEmailSent;

    console.log('[enroll] stored', {
      requestId,
      reference: saved.reference,
      duplicate: saved.duplicate === true,
      parentEmailStatus: saved.parentEmailStatus || 'unknown',
      staffEmailStatus: saved.staffEmailStatus || 'unknown'
    });

    res.status(allMailSent ? 200 : 202).json({
      ok: true,
      stored: true,
      requestId,
      reference: saved.reference,
      duplicate: saved.duplicate === true,
      parentEmailSent,
      staffEmailSent,
      message: allMailSent
        ? 'Your enrollment request was saved and the confirmation emails were sent.'
        : 'Your enrollment request was saved. Email delivery was not fully confirmed; CSDA staff can review the saved request.'
    });
  } catch (error) {
    const code = (error && error.code) || 'WEBHOOK_FAILED';
    console.error('[enroll] not stored', { requestId, code });
    if (code === 'RATE_LIMITED') res.setHeader('Retry-After', '600');
    res.status(statusFor(code)).json({
      ok: false,
      stored: false,
      requestId,
      error: error && error.message ? error.message : publicError(code)
    });
  }
};
