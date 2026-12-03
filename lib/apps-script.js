'use strict';

const crypto = require('node:crypto');

function base64Url(value) {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function signEncodedPayload(encodedPayload, secret) {
  return crypto.createHmac('sha256', secret).update(`v1.${encodedPayload}`).digest('base64url');
}

function createEnvelope(action, data, secret, now = Date.now()) {
  const payload = {
    version: 1,
    action,
    requestId: data.requestId,
    timestamp: new Date(now).toISOString(),
    data
  };
  const encoded = base64Url(JSON.stringify(payload));
  return {
    payload: encoded,
    signature: signEncodedPayload(encoded, secret)
  };
}

function keyedHash(value, secret, purpose) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${purpose}:${String(value || '').trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 32);
}

function publicError(code) {
  const messages = {
    RATE_LIMITED: 'Too many requests were received. Please wait and try again.',
    SUBMISSIONS_DISABLED: 'Requests are temporarily unavailable while setup is completed.',
    SCHEMA_MISMATCH: 'The request could not be saved. CSDA staff need to check the Sheet setup.',
    SHEET_NOT_FOUND: 'The request could not be saved. CSDA staff need to check the Sheet setup.',
    INVALID_CONSENT: 'Please review and accept the current privacy notice.',
    INVALID_REQUEST: 'Please check the form and try again.',
    IDEMPOTENCY_CONFLICT: 'These details changed after an earlier save attempt. To avoid a duplicate, contact the CSDA team before submitting again.'
  };
  return messages[code] || 'The request could not be saved. Please try again.';
}

async function sendToAppsScript(action, data, metadata, config, options = {}) {
  const envelope = createEnvelope(action, {
    ...data,
    abuse: {
      networkKey: keyedHash(metadata.ip, config.secret, 'network'),
      contactKey: keyedHash(metadata.contact, config.secret, 'contact')
    }
  }, config.secret, options.now || Date.now());

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 25000);

  try {
    const response = await (options.fetch || fetch)(config.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(envelope),
      redirect: 'follow',
      signal: controller.signal
    });

    const raw = await response.text();
    let result;
    try {
      result = JSON.parse(raw);
    } catch (error) {
      const failure = new Error('Apps Script returned an unreadable response');
      failure.code = 'INVALID_WEBHOOK_RESPONSE';
      failure.requestId = data.requestId;
      throw failure;
    }

    if (!response.ok || !result || result.ok !== true || result.stored !== true) {
      const failure = new Error(publicError(result && result.code));
      failure.code = (result && result.code) || `WEBHOOK_HTTP_${response.status}`;
      failure.requestId = data.requestId;
      failure.status = response.status;
      throw failure;
    }

    return result;
  } catch (error) {
    if (error && error.name === 'AbortError') {
      const timeout = new Error('The save operation timed out. Please try again with the same request.');
      timeout.code = 'WEBHOOK_TIMEOUT';
      timeout.requestId = data.requestId;
      throw timeout;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  base64Url,
  signEncodedPayload,
  createEnvelope,
  keyedHash,
  publicError,
  sendToAppsScript
};
