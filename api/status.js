'use strict';

/**
 * GET /api/status
 *
 * "Is email actually live on this deployment?" — answered without sending
 * anything, so it is safe to hit on production whenever someone is unsure.
 *
 * This exists because the honest answer used to require either reading Vercel
 * logs or sacrificing a real send. Deployments change; a stale deployment with
 * no SMTP_PASS looks identical to a working one until a parent submits.
 *
 * It reports configuration shape only. It never echoes a secret: the app
 * password is reported as a character count, and the API key as a 6/4 preview.
 */

const { getConfig } = require('../lib/email');

/* A no-JS-and-no-server fallback would be worse than useless here: the whole
   point is to observe this process's environment. */

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const config = getConfig();
  const smtpUser = process.env.SMTP_USER || '';
  const smtpPass = process.env.SMTP_PASS || '';

  /* Resolve nodemailer without reading its package.json. Requiring a JSON file
     inside a bundled serverless function is the one read in this codebase that
     the bundler has to resolve statically, and a build that inlines it as an
     empty string fails the whole deployment with JSON.parse('') — which is
     exactly the [JSON_PARSE] error this project kept hitting. The module itself
     is all we need to know whether it is installed and usable. */
  let nodemailer = null;
  let nodemailerOk = true;
  try {
    // eslint-disable-next-line global-require
    nodemailer = require('nodemailer');
  } catch (error) {
    nodemailerOk = false;
  }
  /* Report that the module resolved and exposes its API, not a version string:
     the package exports no version property, and reaching for its package.json
     is the read that broke the build. "installed" is the fact that matters. */
  const nodemailerVersion =
    nodemailer && typeof nodemailer.createTransport === 'function' ? 'installed' : null;
  if (!nodemailerVersion) nodemailerOk = false;

  /* The checks that decide whether a parent's confirmation can actually leave
     this deployment. Each one has a fix, stated as the fix. */
  const problems = [];
  if (!nodemailerOk) {
    problems.push('nodemailer is not installed — run npm install, then redeploy.');
  }
  if (config.provider === 'smtp' && (!smtpUser || !smtpPass)) {
    problems.push('SMTP_USER / SMTP_PASS are not set, so the SMTP channel cannot authenticate.');
  }
  if (config.provider === 'resend' && !config.resendKey) {
    problems.push('EMAIL_PROVIDER=resend but RESEND_API_KEY is missing.');
  }
  if (!config.schoolEmail) {
    problems.push('SCHOOL_EMAIL is not set, so the registrar would not receive a copy.');
  }
  if (smtpPass && smtpPass.length !== 16 && config.provider === 'smtp') {
    problems.push(
      `SMTP_PASS is ${smtpPass.length} characters; a Google App Password is exactly 16.`
    );
  }
  if (smtpUser && config.provider === 'smtp' && !/@gmail\.com$/i.test(smtpUser)) {
    problems.push('SMTP_USER is not a @gmail.com address, which Gmail SMTP expects.');
  }

  const live = config.dryRun ? false : problems.length === 0;

  res.status(200).json({
    ok: true,
    // What a reader actually wants to know.
    emailLive: live,
    dryRun: config.dryRun,
    provider: config.provider,
    // Who receives what.
    schoolInbox: config.schoolEmail,
    sendsBothCopies: true,
    fromAddress: config.provider === 'smtp' ? smtpUser : config.resendFrom || '(resend default)',
    fromName: config.fromName,
    // Configuration shape, never secrets.
    smtp: {
      host: config.host,
      port: config.port,
      secure: config.secure,
      userSet: Boolean(smtpUser),
      passChars: smtpPass.length
    },
    resend: {
      keySet: Boolean(config.resendKey),
      preview: config.resendKey
        ? `${config.resendKey.slice(0, 6)}…${config.resendKey.slice(-4)}`
        : null
    },
    nodemailer: nodemailerOk ? nodemailerVersion : 'MISSING',
    problems
  });
};
