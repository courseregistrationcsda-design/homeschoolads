'use strict';

function applyCors(req, res, allowedOrigin) {
  const headerOrigin = String(req.headers.origin || '').trim();
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = forwardedHost || String(req.headers.host || '').trim();
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const protocol = forwardedProto || ((req.socket && req.socket.encrypted) ? 'https' : 'http');
  const sameOriginFallback = host ? `${protocol}://${host}` : '';
  const fetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  const omittedOriginContextAllowed =
    !headerOrigin && (!fetchSite || fetchSite === 'same-origin' || fetchSite === 'none');
  const requestOrigin = headerOrigin || sameOriginFallback;
  const permitted = Boolean(allowedOrigin) &&
    requestOrigin === allowedOrigin &&
    (Boolean(headerOrigin) || omittedOriginContextAllowed);

  if (permitted && headerOrigin) {
    res.setHeader('Access-Control-Allow-Origin', headerOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  return permitted;
}

function readBody(req) {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    try {
      return JSON.stringify(req.body).length <= 100000 ? req.body : {};
    } catch (error) {
      return {};
    }
  }
  if (typeof req.body === 'string' && req.body.length <= 100000) {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
      return {};
    }
  }
  return {};
}

function clientIp(req) {
  return (
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    String(req.headers['x-real-ip'] || '').trim() ||
    String((req.socket && req.socket.remoteAddress) || '').trim() ||
    'unknown'
  ).slice(0, 100);
}

function methodGuard(req, res, allowed = ['POST']) {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return false;
  }
  if (!allowed.includes(req.method)) {
    res.setHeader('Allow', [...allowed, 'OPTIONS'].join(', '));
    res.status(405).json({ ok: false, stored: false, error: 'Method not allowed' });
    return false;
  }
  return true;
}

function safeHandler(handler) {
  return async function wrapped(req, res) {
    try {
      await handler(req, res);
    } catch (error) {
      const requestId = error && error.requestId ? error.requestId : undefined;
      console.error('[api] request failed', {
        requestId,
        code: (error && error.code) || 'UNEXPECTED_ERROR'
      });
      if (!res.headersSent) {
        res.status(500).json({
          ok: false,
          stored: false,
          requestId,
          error: 'The request could not be saved. Please try again.'
        });
      }
    }
  };
}

module.exports = { applyCors, readBody, clientIp, methodGuard, safeHandler };
