'use strict';

const { getSubmissionConfig, publicConfig } = require('../lib/config');

module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const config = getSubmissionConfig();
  res.status(200).json({
    ok: true,
    ...publicConfig(config),
    message: config.ready
      ? 'Requests are available.'
      : 'Requests remain disabled until the privacy and delivery setup is approved.'
  });
};
