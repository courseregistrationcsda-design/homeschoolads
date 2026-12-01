'use strict';

/**
 * Email configuration doctor.
 *
 *   npm run check-email            # verify connection, send nothing
 *   npm run check-email -- --send  # send one real test email to SCHOOL_EMAIL
 *
 * Reads .env if present. Prints exactly what is wrong, in plain language.
 */

const path = require('path');
const fs = require('fs');

// Load .env without a dependency (same logic as server.js)
(function loadEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
})();

const nodemailer = require('nodemailer');

const line = (label, value, ok) => {
  const mark = ok === undefined ? '•' : ok ? '✓' : '✗';
  console.log(`  ${mark} ${label}: ${value}`);
};

async function checkResend(send) {
  const key = process.env.RESEND_API_KEY || '';
  const school = process.env.SCHOOL_EMAIL || 'horizonenrollments.csda@gmail.com';
  const fromOverride = process.env.RESEND_FROM || '';

  console.log('\n  Provider: resend (HTTP API)\n  ────────────────────');
  line('RESEND_API_KEY', key ? `set (${key.slice(0, 6)}…${key.slice(-4)}, ${key.length} chars)` : '(not set)', Boolean(key));
  line('SCHOOL_EMAIL', school);
  line('RESEND_FROM', fromOverride || '(not set — using onboarding@resend.dev)', undefined);

  const problems = [];
  if (!key) problems.push('RESEND_API_KEY is missing. Create one at resend.com → API Keys.');
  if (key && !/^re_/.test(key)) {
    problems.push('RESEND_API_KEY should start with "re_". Check you copied the whole key.');
  }

  if (problems.length) {
    console.log('\n  Problems found:\n');
    problems.forEach((p, i) => console.log(`  ${i + 1}. ${p}`));
    console.log('\n  Fix these, then run:  npm run check-email\n');
    process.exit(1);
  }

  const from = fromOverride || 'CSDA <onboarding@resend.dev>';

  if (!send) {
    // A key-format check is all we can do without spending a send.
    console.log('\n  ✓ Key looks well-formed.');
    console.log('\n  Resend has no "connect" step — to confirm it really works, send one:');
    console.log('\n    npm run check-email -- --send\n');
    console.log('  Note: until a domain is verified at resend.com/domains, Resend only');
    console.log('  delivers to the address that owns the account. Enrollments from real');
    console.log('  parents will fail until a domain is verified.\n');
    return;
  }

  console.log(`\n  Sending a test email from "${from}" to ${school} …\n`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [school],
        subject: 'CSDA test — Resend is working',
        text: 'If you are reading this, the enrollment emails are configured correctly.',
        html: '<p style="font-family:sans-serif">If you are reading this, the enrollment emails are <strong>configured correctly</strong>.</p>'
      }),
      signal: controller.signal
    });
    const body = await res.json().catch(() => ({}));

    if (!res.ok) {
      const detail = body.message || (body.error && body.error.message) || `HTTP ${res.status}`;
      console.log('  ✗ Send failed: ' + detail + '\n');

      if (/domain is not verified|not verified/i.test(detail)) {
        console.log('  This is the expected limit with no verified domain:');
        console.log('  Resend will only deliver to the account owner until you verify one.');
        console.log('  → resend.com/domains → add your domain → add the DNS records');
        console.log('  → then set RESEND_FROM to an address on that domain\n');
      } else if (res.status === 401) {
        console.log('  The API key was rejected. Create a new one at resend.com → API Keys.\n');
      } else if (/only send testing emails/i.test(detail)) {
        console.log('  Resend is in testing mode: it can only email the account owner.');
        console.log('  Verify a domain at resend.com/domains to email anyone.\n');
      }
      process.exit(1);
    }

    console.log('  ✓ Sent. Check ' + school + ' (and Spam).');
    console.log('    Message ID: ' + (body.id || '(none)') + '\n');
  } catch (error) {
    console.log('  ✗ Request failed: ' + (error.message || error) + '\n');
    process.exit(1);
  } finally {
    clearTimeout(timer);
  }
}

async function checkSmtp(send) {
  const user = process.env.SMTP_USER || '';
  const pass = process.env.SMTP_PASS || '';
  const school = process.env.SCHOOL_EMAIL || 'horizonenrollments.csda@gmail.com';
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = String(process.env.SMTP_SECURE || 'true').toLowerCase() !== 'false';

  console.log('\n  Provider: smtp\n  ──────────────');
  line('SMTP_USER', user || '(not set)', Boolean(user));
  line('SMTP_PASS', pass ? `set (${pass.length} chars)` : '(not set)', Boolean(pass));
  line('SCHOOL_EMAIL', school);
  line('SMTP_HOST', host);
  line('SMTP_PORT', String(port));
  line('SMTP_SECURE', String(secure));

  const problems = [];

  if (!user) problems.push('SMTP_USER is missing.');
  if (!pass) problems.push('SMTP_PASS is missing.');

  if (pass) {
    if (pass.includes(' ')) {
      problems.push('SMTP_PASS contains spaces — the app password must be 16 characters with no spaces.');
    } else if (pass.length !== 16) {
      problems.push(
        `SMTP_PASS is ${pass.length} characters — a Google App Password is exactly 16. ` +
        'If you used your normal Gmail password, that will not work.'
      );
    }
  }

  if (user && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(user)) {
    problems.push('SMTP_USER does not look like an email address.');
  }

  if (host === 'smtp.gmail.com' && user && !user.endsWith('@gmail.com') && !user.endsWith('@googlemail.com')) {
    problems.push(
      'SMTP_HOST is Gmail but SMTP_USER is not a @gmail.com address. ' +
      'Check which account you created the app password on.'
    );
  }

  if (problems.length) {
    console.log('\n  Problems found:\n');
    problems.forEach((p, i) => console.log(`  ${i + 1}. ${p}`));
    console.log('\n  Fix these, then run:  npm run check-email\n');
    process.exit(1);
  }

  console.log('\n  Credentials look well-formed. Testing the connection…\n');

  const mailer = require('nodemailer');
  const transport = mailer.createTransport({
    host, port, secure,
    auth: { user, pass },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000
  });

  try {
    await transport.verify();
    console.log('  ✓ Connected and authenticated to the mail server.\n');
  } catch (error) {
    console.log('  ✗ Connection failed.\n');
    console.log('  ' + (error.message || error) + '\n');

    const msg = String(error.message || '');
    if (/535|Username and Password not accepted|Invalid login/i.test(msg)) {
      console.log('  Most likely: the app password is wrong, or has been revoked.');
      console.log('  → myaccount.google.com/apppasswords → create a new one');
      console.log('  → update SMTP_PASS in Vercel → redeploy\n');
    } else if (/ETIMEDOUT|ENOTFOUND|ECONNREFUSED/i.test(msg)) {
      console.log('  Most likely: your network blocks port ' + port + '.');
      console.log('  → Try SMTP_PORT=587 and SMTP_SECURE=false, or switch to Resend\n');
    } else if (/Application-specific password required|2-Step/i.test(msg)) {
      console.log('  Most likely: 2-Step Verification is off, or you used the real password.');
      console.log('  → Turn on 2-Step Verification, then create an App Password\n');
    }
    process.exit(1);
  } finally {
    transport.close();
  }

  if (!send) {
    console.log('  Nothing was sent. To send one real test email:\n');
    console.log('    npm run check-email -- --send\n');
    return;
  }

  console.log(`  Sending a test email to ${school} …\n`);
  try {
    const info = await transport.sendMail({
      from: `"${process.env.MAIL_FROM_NAME || 'CSDA'}" <${user}>`,
      to: school,
      subject: 'CSDA test — email is working',
      text: 'If you are reading this, the enrollment emails are configured correctly.',
      html: '<p style="font-family:sans-serif">If you are reading this, the enrollment emails are <strong>configured correctly</strong>.</p>'
    });
    console.log('  ✓ Sent. Check ' + school + ' (and Spam).');
    console.log('    Message ID: ' + info.messageId + '\n');
  } catch (error) {
    console.log('  ✗ Send failed: ' + (error.message || error) + '\n');
    process.exit(1);
  }
}

async function main() {
  const send = process.argv.includes('--send');
  const key = process.env.RESEND_API_KEY || '';
  const explicit = String(process.env.EMAIL_PROVIDER || '').toLowerCase();
  const provider = explicit === 'smtp' || explicit === 'resend' ? explicit : key ? 'resend' : 'smtp';
  const dryRun = String(process.env.EMAIL_DRY_RUN || '').toLowerCase() === 'true';
  const smtpReady = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
  const split = provider === 'resend' && Boolean(key) && smtpReady;

  console.log('\n  CSDA email check');
  line('EMAIL_PROVIDER', process.env.EMAIL_PROVIDER || `(auto → ${provider})`);
  line('EMAIL_DRY_RUN', String(dryRun));

  if (split) {
    console.log('\n  Mode: SPLIT — you have no verified domain, so:');
    console.log('    • school alerts  → Resend  (lands in the inbox)');
    console.log('    • parent email   → Gmail SMTP (Resend cannot reach them)');
    console.log('  This is the recommended setup for a Gmail-only account.\n');
  } else if (provider === 'resend' && !smtpReady) {
    console.log('\n  Mode: RESEND ONLY');
    console.log('  ⚠ Without a verified domain, Resend delivers only to the account');
    console.log('    owner. Parents will NOT receive confirmations.');
    console.log('    Fix: add SMTP_USER + SMTP_PASS to switch on split mode, or');
    console.log('         verify a domain at resend.com/domains.\n');
  }

  if (dryRun) {
    console.log('  EMAIL_DRY_RUN is on — nothing will actually be sent.\n');
  }

  if (provider === 'resend') {
    await checkResend(send);
  } else {
    await checkSmtp(send);
  }

  if (split && !send) {
    console.log('  Also check the Gmail side, which delivers to parents:\n');
    console.log('    EMAIL_PROVIDER=smtp npm run check-email\n');
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
