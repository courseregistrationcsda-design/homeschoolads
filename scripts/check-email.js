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

async function main() {
  const send = process.argv.includes('--send');

  const user = process.env.SMTP_USER || '';
  const pass = process.env.SMTP_PASS || '';
  const school = process.env.SCHOOL_EMAIL || 'courseregistration.csda@gmail.com';
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = String(process.env.SMTP_SECURE || 'true').toLowerCase() !== 'false';
  const dryRun = String(process.env.EMAIL_DRY_RUN || '').toLowerCase() === 'true';

  console.log('\n  CSDA email check\n  ────────────────');
  line('SMTP_USER', user || '(not set)', Boolean(user));
  line('SMTP_PASS', pass ? `set (${pass.length} chars)` : '(not set)', Boolean(pass));
  line('SCHOOL_EMAIL', school);
  line('SMTP_HOST', host);
  line('SMTP_PORT', String(port));
  line('SMTP_SECURE', String(secure));
  line('EMAIL_DRY_RUN', String(dryRun));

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

  const transport = nodemailer.createTransport({
    host,
    port,
    secure,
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
      console.log('  → Try SMTP_PORT=587 and SMTP_SECURE=false, then redeploy\n');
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

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
