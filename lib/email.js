'use strict';

/**
 * Shared email plumbing for the CSDA Creative Digital Arts Program.
 *
 * Design goals:
 *  - Never crash a request: callers get { ok, skipped, error } and decide.
 *  - Fail loudly in logs (Vercel function logs) but gracefully to the visitor.
 *  - Let local dev work with zero credentials via EMAIL_DRY_RUN.
 */

const nodemailer = require('nodemailer');

const PROGRAM = {
  name: 'Creative Digital Arts Program',
  school: 'Cordillera School of Digital Arts',
  address:
    '3rd Level, 237 Avenue by GAV Bldg., Upper Bonifacio St., Holy Ghost Proper, Baguio 2600',
  term: 'Term 1: Graphic Design',
  schedule: 'Fridays, 3:00–4:30 PM',
  sessions: '8 sessions',
  startDate: 'January 8, 2027',
  mode: 'Online / Face to Face',
  grades: 'Grades 4–10'
};

const COLORS = {
  ink: '#221a3a',
  slate: '#2f3e4d',
  green: '#16a34a',
  greenDark: '#15803d',
  teal: '#38a8c2',
  line: '#e5e7eb',
  muted: '#6b7280',
  body: '#374151'
};

/** Trim + collapse whitespace, strip CR/LF (header-injection safe). */
function clean(value, maxLength = 200) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Deliberately conservative address check. We are not trying to fully
 * validate RFC 5322 — just reject obvious junk and header injection.
 */
function isValidEmail(value) {
  const email = clean(value, 254);
  if (!email) return false;
  if (/[<>()[\],;:\\"]/.test(email)) return false;
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(email);
}

function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getConfig() {
  const dryRun =
    String(process.env.EMAIL_DRY_RUN || '').toLowerCase() === 'true' ||
    String(process.env.EMAIL_DRY_RUN || '') === '1';

  return {
    dryRun,
    schoolEmail: clean(process.env.SCHOOL_EMAIL, 254) || 'courseregistration.csda@gmail.com',
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE || 'true').toLowerCase() !== 'false',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    fromName: clean(process.env.MAIL_FROM_NAME, 100) || PROGRAM.school,
    allowedOrigin: clean(process.env.ALLOWED_ORIGIN, 300) || ''
  };
}

let cachedTransport = null;

function getTransport(config) {
  if (cachedTransport) return cachedTransport;
  if (!config.user || !config.pass) {
    throw new Error('SMTP_USER / SMTP_PASS are not configured');
  }
  cachedTransport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.pass },
    // Keep serverless calls short: fail fast rather than hang the request.
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    pool: false
  });
  return cachedTransport;
}

/**
 * Send one message. Never throws.
 * @returns {Promise<{ok:boolean, skipped?:boolean, error?:string, messageId?:string}>}
 */
async function sendMail({ to, cc, replyTo, subject, html, text, reason }) {
  const config = getConfig();
  const recipients = Array.isArray(to) ? to.filter(Boolean) : [to].filter(Boolean);

  if (!recipients.length) {
    return { ok: false, skipped: true, error: 'No recipients resolved' };
  }

  if (config.dryRun) {
    console.log(
      `[email:dry-run] ${reason || 'mail'} → ${recipients.join(', ')} | ${subject}`
    );
    return { ok: true, skipped: true, messageId: 'dry-run', reason: 'EMAIL_DRY_RUN' };
  }

  try {
    const transport = getTransport(config);
    const info = await transport.sendMail({
      from: `"${config.fromName}" <${config.user}>`,
      to: recipients.join(', '),
      cc: cc && cc !== recipients[0] ? cc : undefined,
      replyTo: replyTo || undefined,
      subject,
      text,
      html
    });
    console.log(
      `[email:sent] ${reason || 'mail'} → ${recipients.join(', ')} | ${subject} | ${info.messageId}`
    );
    return { ok: true, messageId: info.messageId };
  } catch (error) {
    console.error(`[email:failed] ${reason || 'mail'} → ${recipients.join(', ')}`, {
      message: error && error.message,
      code: error && error.code,
      response: error && error.response
    });
    return { ok: false, error: (error && error.message) || 'Send failed' };
  }
}

/** Shared HTML shell so both emails look like the same brand. */
function wrapHtml(title, innerHtml) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#f6f5f1;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f5f1;padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
             style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;
                    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
                    box-shadow:0 6px 24px rgba(34,26,58,.08);">
        <tr>
          <td style="background:${COLORS.ink};padding:24px 28px;">
            <div style="color:#a9a3c4;font-size:11px;letter-spacing:.18em;text-transform:uppercase;font-weight:700;">
              ${escapeHtml(PROGRAM.school)}
            </div>
            <div style="color:#ffffff;font-size:21px;font-weight:800;margin-top:6px;line-height:1.2;">
              ${escapeHtml(PROGRAM.name)}
            </div>
          </td>
        </tr>
        <tr><td style="padding:28px;color:${COLORS.body};font-size:15px;line-height:1.6;">
          ${innerHtml}
        </td></tr>
        <tr>
          <td style="padding:20px 28px;background:#faf9f6;border-top:1px solid ${COLORS.line};
                     color:${COLORS.muted};font-size:12px;line-height:1.6;">
            <strong style="color:${COLORS.slate};">${escapeHtml(PROGRAM.school)}</strong><br>
            ${escapeHtml(PROGRAM.address)}
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function detailRow(label, value) {
  return `<tr>
    <td style="padding:9px 0;border-bottom:1px solid ${COLORS.line};color:${COLORS.muted};
               font-size:13px;width:150px;vertical-align:top;">${escapeHtml(label)}</td>
    <td style="padding:9px 0;border-bottom:1px solid ${COLORS.line};color:${COLORS.ink};
               font-size:14px;font-weight:600;">${escapeHtml(value)}</td>
  </tr>`;
}

module.exports = {
  PROGRAM,
  COLORS,
  clean,
  isValidEmail,
  escapeHtml,
  getConfig,
  sendMail,
  wrapHtml,
  detailRow
};
