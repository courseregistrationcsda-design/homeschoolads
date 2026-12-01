'use strict';

/**
 * Shared email plumbing for the CSDA Creative Digital Arts Program.
 *
 * Design goals:
 *  - Never crash a request: callers get { ok, skipped, error } and decide.
 *  - Fail loudly in logs (Vercel function logs) but gracefully to the visitor.
 *  - Let local dev work with zero credentials via EMAIL_DRY_RUN.
 */

/* Two ways to send, chosen by config:
     1. Resend  — HTTP API, works on any host, no SMTP ports needed (default)
     2. SMTP    — Gmail app password, kept as a fallback
   Resend is preferred because it is a single HTTPS call: it cannot be blocked
   by a firewall on port 465/587 and needs no extra dependency. */

let nodemailer = null; // lazily required — only needed for the SMTP path

function getNodemailer() {
  if (!nodemailer) {
    // eslint-disable-next-line global-require
    nodemailer = require('nodemailer');
  }
  return nodemailer;
}

const PROGRAM = {
  name: 'Creative Digital Arts Program',
  school: 'Cordillera School of Digital Arts',
  address:
    '3rd Level, 237 Avenue by GAV Bldg., Upper Bonifacio St., Holy Ghost Proper, Baguio 2600',
  term: 'Term 1: Graphic Design',
  schedule: 'Fridays, 3:30–5:00 PM',
  sessions: '8 sessions',
  startDate: 'January 8, 2027',
  mode: 'Online / Face to Face',
  grades: 'Grades 4–10',
  email: 'horizonenrollments.csda@gmail.com',

  /* A registrar is a record with their own number. See CONTACTS-AND-PAYMENT.md
     §1: one number and two names meant a parent asking for Noelle reached
     Jofel, was told she was out, and rang off. */
  registrars: [
    { name: 'Noelle Quitos', phone: '0956 5977 279', dial: '+639565977279' },
    { name: 'Jofel Valencia', phone: '0925 787 4791', dial: '+639257874791' }
  ],
  payment: {
    bank: 'Security Bank Corporation',
    accountName: 'Cordillera School of Digital Arts, Inc.',
    accountNumber: '0000007820893'
  }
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
/* A contact number a registrar can actually dial: digits, spaces, dashes,
   brackets and a leading +, with at least seven digits in it. Deliberately
   loose about formatting and strict about digit count — Philippine numbers get
   written 0917…, +63 917…, (074) 442-… depending on who is typing. */
function isValidPhone(value) {
  const phone = clean(value, 40);
  if (!phone) return false;
  if (!/^[+()\d][\d\s()\-]{5,}$/.test(phone)) return false;
  return (phone.match(/\d/g) || []).length >= 7;
}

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

  const resendKey = process.env.RESEND_API_KEY || '';
  // Provider resolution:
  //   explicit EMAIL_PROVIDER wins, otherwise use Resend when a key exists.
  const explicit = String(process.env.EMAIL_PROVIDER || '').toLowerCase();
  let provider = explicit === 'smtp' || explicit === 'resend' ? explicit : '';
  if (!provider) provider = resendKey ? 'resend' : 'smtp';

  /* Both channels configured? Use Resend to alert the school (reliable, lands
     in the inbox) and Gmail to reach parents (Resend needs a verified domain
     for that, which a Gmail-only setup does not have). */
  const schoolEmail = clean(process.env.SCHOOL_EMAIL, 254) || 'horizonenrollments.csda@gmail.com';
  const split =
    provider === 'resend' &&
    Boolean(resendKey) &&
    Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);

  return {
    dryRun,
    provider,
    split,
    resendKey,
    resendFrom: clean(process.env.RESEND_FROM, 300),
    schoolEmail,
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE || 'true').toLowerCase() !== 'false',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    fromName: clean(process.env.MAIL_FROM_NAME, 100) || PROGRAM.school,
    allowedOrigin: clean(process.env.ALLOWED_ORIGIN, 300) || ''
  };
}

/**
 * Resend requires a verified sending domain. Until one is verified you can only
 * send from onboarding@resend.dev, and only to your own account address — so we
 * route everything to SCHOOL_EMAIL as the envelope recipient and set the real
 * parent address as Reply-To. Once a domain is verified this is unnecessary.
 */
function resolveResendFrom(config) {
  if (config.resendFrom) return config.resendFrom;
  return `${config.fromName} <onboarding@resend.dev>`;
}

function splitAddress(value) {
  // "Name <a@b.com>" → { name, email }
  const str = String(value || '').trim();
  const match = str.match(/^(.*?)\s*<([^>]+)>\s*$/);
  if (match) return { name: match[1].replace(/^"|"$/g, '').trim(), email: match[2].trim() };
  return { name: '', email: str };
}

let cachedTransport = null;

function getTransport(config) {
  if (cachedTransport) return cachedTransport;
  if (!config.user || !config.pass) {
    throw new Error('SMTP_USER / SMTP_PASS are not configured');
  }
  const mailer = getNodemailer();
  cachedTransport = mailer.createTransport({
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
async function sendViaResend(config, message, recipients) {
  const { cc, replyTo, subject, html, text } = message;
  const payload = {
    from: resolveResendFrom(config),
    to: recipients,
    subject,
    html,
    text
  };

  if (cc && cc !== recipients[0]) payload.cc = [cc];
  if (replyTo) payload.reply_to = replyTo;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resendKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    let body = {};
    try {
      body = await res.json();
    } catch (err) {
      body = {};
    }

    if (!res.ok) {
      const detail =
        (body && (body.message || (body.error && body.error.message))) ||
        `Resend responded ${res.status}`;
      const error = new Error(detail);
      error.statusCode = res.status;
      error.detail = body;
      throw error;
    }

    return { messageId: body.id || 'resend-ok' };
  } finally {
    clearTimeout(timer);
  }
}

async function sendViaSmtp(config, message, recipients) {
  const { cc, replyTo, subject, html, text } = message;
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
  return { messageId: info.messageId };
}

/**
 * Send one message. Never throws.
 * @returns {Promise<{ok:boolean, skipped?:boolean, error?:string, messageId?:string}>}
 */
async function sendMail({ to, cc, replyTo, subject, html, text, reason, channel }) {
  const config = getConfig();

  /* channel: 'resend' | 'smtp' — overrides the default provider for one
     message. Used to alert the school via Resend while reaching parents
     over Gmail when no domain is verified. */
  const useProvider =
    channel === 'resend' && config.resendKey
      ? 'resend'
      : channel === 'smtp' && config.user && config.pass
        ? 'smtp'
        : config.provider;
  const recipients = (Array.isArray(to) ? to : [to])
    .map((address) => splitAddress(address).email)
    .filter(Boolean);

  if (!recipients.length) {
    return { ok: false, skipped: true, error: 'No recipients resolved' };
  }

  if (config.dryRun) {
    console.log(
      `[email:dry-run:${useProvider}] ${reason || 'mail'} → ${recipients.join(', ')} | ${subject}`
    );
    return { ok: true, skipped: true, messageId: 'dry-run', reason: 'EMAIL_DRY_RUN' };
  }

  const message = { cc: cc ? splitAddress(cc).email : '', replyTo, subject, html, text };

  try {
    const result =
      useProvider === 'resend'
        ? await sendViaResend(config, message, recipients)
        : await sendViaSmtp(config, message, recipients);

    console.log(
      `[email:sent:${useProvider}] ${reason || 'mail'} → ${recipients.join(', ')} | ${subject} | ${result.messageId}`
    );
    return { ok: true, messageId: result.messageId };
  } catch (error) {
    console.error(`[email:failed:${useProvider}] ${reason || 'mail'} → ${recipients.join(', ')}`, {
      message: error && error.message,
      code: error && error.code,
      statusCode: error && error.statusCode,
      detail: error && error.detail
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
  resolveResendFrom,
  splitAddress,
  COLORS,
  clean,
  isValidEmail,
  isValidPhone,
  escapeHtml,
  getConfig,
  sendMail,
  wrapHtml,
  detailRow
};
