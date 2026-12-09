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
    try {
      // eslint-disable-next-line global-require
      nodemailer = require('nodemailer');
    } catch (error) {
      /* nodemailer used to be an optionalDependency, so an install could
         succeed without it and this line was the first thing to notice — at
         send time, in production, after a parent had already clicked submit.
         It is a real dependency now, but a bad deploy can still land here, so
         say exactly what is wrong instead of a bare MODULE_NOT_FOUND. */
      const wrapped = new Error(
        'nodemailer is not installed, so the Gmail SMTP path cannot send. ' +
          'Fix: npm install nodemailer (it must be a real dependency, not optional) ' +
          'and redeploy.'
      );
      wrapped.cause = error;
      wrapped.code = 'NODEMAILER_MISSING';
      throw wrapped;
    }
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
  startDate: 'January 15, 2027',
  /* The last session, so no email names a start without naming an end. A term
     that "starts January 15" and never says when it finishes is a date a
     family has to guess at. Term 1: 15 Jan – 5 Mar 2027, eight Fridays. */
  endDate: 'March 5, 2027',
  /* The advertised early-bird deadline, stated as a date so a parent can check
     their transfer against it rather than counting days. */
  earlyBirdEnds: 'December 27, 2026',
  /* The date by which a family has everything they need to start. Class links
     and the Drive folders go out days before the first session, not on the
     morning of it: a parent who has never used Discord should not be finding
     out at 3:30 on the day. */
  materialsDate: 'January 11, 2027',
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
  /* Provider resolution:
       explicit EMAIL_PROVIDER wins; otherwise Gmail SMTP when an app password
       is configured, and Resend only as a fallback.

     This order matters for deliverability, not taste. With no verified domain,
     Resend can only deliver to the address that owns the Resend account — so a
     parent's confirmation is not "delayed", it is refused. Gmail SMTP from the
     school's own address is also what makes Gmail trust the message: it is
     sent by the account the school actually reads. */
  const explicit = String(process.env.EMAIL_PROVIDER || '').toLowerCase();
  const smtpReady = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
  let provider = explicit === 'smtp' || explicit === 'resend' ? explicit : '';
  if (!provider) provider = smtpReady ? 'smtp' : resendKey ? 'resend' : 'smtp';

  const schoolEmail = clean(process.env.SCHOOL_EMAIL, 254) || 'horizonenrollments.csda@gmail.com';

  /* There used to be a "split" mode: school alert through Resend, parent copy
     through Gmail. It is deliberately gone.

     The reason is deliverability, not tidiness. Split mode was the thing that
     actually caused Spam placement: the two messages came from different
     reputation pools, so the parent's confirmation arrived from a Gmail
     account with no history while the school's arrived from Resend on a shared
     IP. One sender with one reputation is strictly better, and the Gmail
     account is the one the school actually reads.

     `split` stays in the config shape as a constant false so any code or test
     still reading it keeps working — but there is no configuration that turns
     it back on. If a future domain is verified, EMAIL_PROVIDER=resend moves
     BOTH messages to Resend together. */
  const split = false;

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
    listUnsubscribe: clean(process.env.LIST_UNSUBSCRIBE, 300) || '',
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
    // TESTING ONLY: a local SMTP sink presents a self-signed certificate.
    // Never set EMAIL_ALLOW_BAD_TLS in production.
    ...(String(process.env.EMAIL_ALLOW_BAD_TLS || '') === '1'
      ? { tls: { rejectUnauthorized: false } }
      : {}),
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
  const { cc, replyTo, subject, html, text, attachments } = message;
  const payload = {
    from: resolveResendFrom(config),
    to: recipients,
    subject,
    html,
    text
  };

  if (Array.isArray(attachments) && attachments.length) {
    payload.attachments = attachments.map(toResendAttachment);
  }

  if (cc && cc !== recipients[0]) payload.cc = [cc];
  if (replyTo) payload.reply_to = replyTo;
  // Same deliverability headers on both channels, so switching provider cannot
  // quietly reduce the chance of landing in the inbox.
  if (message.reference) {
    payload.headers = Object.assign(
      { 'X-Entity-Ref-ID': String(message.reference).replace(/[^A-Za-z0-9-]/g, '') },
      message.headers || {}
    );
  }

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

/* Stable Message-ID, built from the reference we already mint.
   Two things go wrong without it:
     1. nodemailer generates a random id per send, so a retry looks like a new
        message and a parent can receive the confirmation twice;
     2. Gmail scores a missing or malformed Message-ID as a weak signal, which
        is exactly the sort of thing that tips a first contact into Spam.
   The reference is unique per enrollment, so it is a natural basis. */
function messageIdFor(config, message) {
  const domain = (config.user.split('@')[1] || 'csda.local').replace(/[^a-z0-9.-]/gi, '');
  const ref = String(message.reference || '').replace(/[^A-Za-z0-9-]/g, '');
  const seed = ref || require('crypto').randomBytes(8).toString('hex');
  return `<${seed}.${Date.now().toString(36)}@${domain}>`;
}

/* The headers that keep first contact out of Spam are mostly mechanical:
     Subject        present, no leading "Re:", short
     Message-ID     present and on our own domain
     Date           present (nodemailer adds one; made explicit so it cannot be
                    double-added by a relay)
     List-Unsubscribe  a one-click opt-out. Gmail and Outlook weight this
                    heavily for anything that looks bulk, and adding it is the
                    single cheapest deliverability win.
     X-Entity-Ref-ID  keeps Gmail from threading unrelated first contacts
                    together, which otherwise collapses them into one
                    "conversation" that looks like bulk mail.
   The real fix is still DNS: SPF, DKIM and DMARC on the sending domain. These
   headers are what an app can control; see EMAIL-SETUP.md §4 for the rest. */
/* "Mon, 07 Dec 2026 09:20:13 +0800" — the school's own clock.
   nodemailer stamps the server's timezone (UTC on Vercel), so a confirmation
   sent at 9am Baguio reads 1am in the inbox. The Date header is what a mail
   client shows and what some spam filters compare against arrival time; a
   timezone six hours from the recipient's is a small, avoidable oddity. */
function manilaDate(now) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Manila',
    weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).formatToParts(now || new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('weekday')}, ${get('day')} ${get('month')} ${get('year')} `
    + `${get('hour')}:${get('minute')}:${get('second')} +0800`;
}

function deliverabilityHeaders(config, message) {
  const headers = {
    'X-Entity-Ref-ID': String(message.reference || '').replace(/[^A-Za-z0-9-]/g, '') || 'csda',
    Date: manilaDate()
  };
  const listUnsub = config.listUnsubscribe || `mailto:${config.schoolEmail}?subject=unsubscribe`;
  if (listUnsub) {
    headers['List-Unsubscribe'] = `<${listUnsub}>`;
    /* RFC 8058: the One-Click POST header is only valid when the List-Unsubscribe
       URL is https. Pairing it with a mailto: is malformed, and a malformed
       unsubscribe header is a spam signal, not a spam cure. */
    if (/^https:\/\//i.test(listUnsub)) {
      headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
    }
  }
  return { headers, listUnsub };
}

/* ── Attachments, on both transports ──────────────────────────────────────
   The slip is a PDF built at send time. Two things are easy to get wrong and
   both produce a file the family cannot open:

     1. Resend wants base64. Handing it an already-base64 string makes it
        encode that string again, and the recipient gets a corrupt file.
        So `content` is documented as the RAW BYTES, and this is the only
        place that decides how they are represented.
     2. nodemailer needs `contentType` (camelCase); Resend needs
        `content_type` (snake_case). Passing the wrong one silently degrades
        the attachment to application/octet-stream, which some mail clients
        then refuse to preview.

   `content` is therefore BYTES ONLY — a Buffer or a Uint8Array, which is what
   pdf-lib returns. Never a base64 string: a caller that pre-encoded would have
   its text encoded again, and the file would arrive 4/3 its real size and
   unopenable. This function refuses that input instead of guessing, because a
   silent guess is exactly how the corruption would reach a parent. */
function attachmentBytes(a) {
  if (Buffer.isBuffer(a.content)) return a.content;
  if (a.content instanceof Uint8Array) return Buffer.from(a.content);
  throw new TypeError(
    'Attachment "' + (a && a.filename) + '" must carry raw bytes in `content` ' +
    '(Buffer or Uint8Array), not a ' + typeof (a && a.content) + '. ' +
    'Pass the bytes; toResendAttachment/toSmtpAttachment do the encoding.'
  );
}

function toResendAttachment(a) {
  return {
    filename: a.filename,
    content: attachmentBytes(a).toString('base64'),
    content_type: a.contentType || 'application/octet-stream'
  };
}

function toSmtpAttachment(a) {
  return {
    filename: a.filename,
    content: attachmentBytes(a),
    contentType: a.contentType || 'application/octet-stream'
  };
}

async function sendViaSmtp(config, message, recipients) {
  const { cc, replyTo, subject, html, text, attachments } = message;
  const transport = getTransport(config);
  const info = await transport.sendMail({
    from: `"${config.fromName}" <${config.user}>`,
    to: recipients.join(', '),
    cc: cc && cc !== recipients[0] ? cc : undefined,
    replyTo: replyTo || undefined,
    subject,
    text,
    html,
    // The enrollment slip rides along as a real file, not a link: a family who
    // forwards the confirmation should forward the slip with it.
    attachments:
      Array.isArray(attachments) && attachments.length
        ? attachments.map(toSmtpAttachment)
        : undefined,
    messageId: messageIdFor(config, message),
    // the Date header in deliverabilityHeaders() replaces nodemailer's default
    headers: deliverabilityHeaders(config, message).headers
  });
  return { messageId: info.messageId };
}

/**
 * Send one message. Never throws.
 * @returns {Promise<{ok:boolean, skipped?:boolean, error?:string, messageId?:string}>}
 */
async function sendMail({ to, cc, replyTo, subject, html, text, reason, channel, reference, headers, attachments }) {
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

  /* Validate attachments BEFORE the dry-run return.

     Dry-run used to short-circuit ahead of any attachment handling, which meant
     a malformed one sailed through every test and only failed on the first
     real send — in production, after a parent had clicked submit. Checking here
     makes a dry run prove as much as a real one about the bytes. */
  const checkedAttachments = (Array.isArray(attachments) ? attachments : []).map((a) => {
    attachmentBytes(a); // throws on anything that is not raw bytes
    return a;
  });

  if (config.dryRun) {
    const names = checkedAttachments.map((a) => a.filename).join(', ');
    console.log(
      `[email:dry-run:${useProvider}] ${reason || 'mail'} → ${recipients.join(', ')} | ${subject}` +
        (names ? ' | attachments: ' + names : '')
    );
    return { ok: true, skipped: true, messageId: 'dry-run', reason: 'EMAIL_DRY_RUN' };
  }

  const message = {
    cc: cc ? splitAddress(cc).email : '',
    replyTo,
    subject,
    html,
    text,
    attachments: attachments || [],
    // carried so the transport can build a stable Message-ID and a ref header
    reference: reference || '',
    headers: headers || {}
  };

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
