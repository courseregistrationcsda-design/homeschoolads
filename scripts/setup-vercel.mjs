#!/usr/bin/env node
'use strict';

/**
 * Guided Vercel email setup.
 *
 *   npm run setup-email              # interactive
 *   npm run setup-email -- --dry-run # show the commands without running them
 *
 * Asks for your Resend key and Gmail app password, then sets every environment
 * variable on your Vercel project and redeploys — so you don't have to click
 * through the dashboard.
 *
 * Requires: Node 18+, and you must be logged in (`npx vercel login`).
 */

import { execFileSync, spawnSync } from 'node:child_process';
import readline from 'node:readline';

const DRY_RUN = process.argv.includes('--dry-run');
const SCHOOL_DEFAULT = 'courseregistration.csda@gmail.com';

const VARS = [
  'RESEND_API_KEY',
  'RESEND_FROM',
  'EMAIL_PROVIDER',
  'SMTP_USER',
  'SMTP_PASS',
  'SCHOOL_EMAIL'
];

const ENVIRONMENTS = ['production', 'preview', 'development'];

/* ── pretty output ─────────────────────────────────────────────────── */
const c = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m'
};
const say = (msg = '') => console.log(msg);
const ok = (msg) => console.log(`  ${c.green}✓${c.reset} ${msg}`);
const bad = (msg) => console.log(`  ${c.red}✗${c.reset} ${msg}`);
const warn = (msg) => console.log(`  ${c.yellow}!${c.reset} ${msg}`);
const step = (n, msg) => console.log(`\n${c.bold}${n}. ${msg}${c.reset}`);

/* ── prompting ─────────────────────────────────────────────────────── */
/**
 * Two modes:
 *  - TTY (a real terminal): line-by-line via readline, secrets masked.
 *  - Piped (`printf "a\nb\n" | npm run setup-email`): stdin is read ONCE up
 *    front into a queue. Creating a fresh reader per question loses the
 *    remaining buffered lines, so this path must use the queue.
 */
const isTTY = Boolean(process.stdin.isTTY && process.stdout.isTTY);
const pipedLines = [];

function preloadPipedInput() {
  if (isTTY) return Promise.resolve();
  return new Promise((resolve) => {
    let buffer = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      buffer += chunk;
    });
    process.stdin.on('end', () => {
      buffer
        .split(/\r?\n/)
        .forEach((line) => pipedLines.push(line));
      resolve();
    });
    process.stdin.resume();
  });
}

function ask(question, { hidden = false, fallback = '' } = {}) {
  const suffix = fallback ? ` ${c.dim}(${fallback})${c.reset}` : '';
  process.stdout.write(`${question}${suffix}: `);

  if (!isTTY) {
    const line = pipedLines.length ? pipedLines.shift() : '';
    process.stdout.write(`${hidden ? '*'.repeat(String(line).length) : line}\n`);
    return Promise.resolve(String(line).trim() || fallback);
  }

  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true
    });

    if (hidden) {
      rl._writeToOutput = function writeToOutput(str) {
        if (str === '\r\n' || str === '\n' || str === '\r') {
          process.stdout.write('\n');
        } else if (!str.includes(question)) {
          process.stdout.write('*');
        }
      };
    }

    rl.once('line', (line) => {
      rl.close();
      resolve(line.trim() || fallback);
    });
  });
}

/* ── validation ────────────────────────────────────────────────────── */
function validateResendKey(key) {
  if (!key) return 'Required. Get one at resend.com → API Keys.';
  if (!key.startsWith('re_')) return 'Should start with "re_". Copy the whole key.';
  if (key.length < 20) return 'Looks too short — copy the full key.';
  return null;
}

function validateAppPassword(pass) {
  if (!pass) return 'Required. Create one at myaccount.google.com/apppasswords.';
  if (pass.includes(' ')) return 'Contains spaces — remove them (16 characters, no gaps).';
  if (pass.length !== 16) {
    return `Is ${pass.length} characters; a Google App Password is exactly 16. `
      + 'Make sure you used an App Password, not the Gmail password.';
  }
  return null;
}

/* ── vercel CLI ────────────────────────────────────────────────────── */
function vercel(args, { input, capture = false } = {}) {
  const cmd = ['--yes', 'vercel@latest', ...args];
  if (DRY_RUN) {
    const stdin = input ? ` <<< "${String(input).replace(/./g, '•')}"` : '';
    console.log(`  ${c.dim}$ npx ${cmd.join(' ')}${stdin}${c.reset}`);
    return '';
  }
  const result = spawnSync('npx', cmd, {
    input,
    encoding: 'utf8',
    stdio: capture ? ['pipe', 'pipe', 'pipe'] : ['pipe', 'inherit', 'inherit'],
    shell: process.platform === 'win32'
  });
  if (capture) return (result.stdout || '').trim();
  if (result.status !== 0) {
    throw new Error(`vercel ${args.join(' ')} failed (exit ${result.status})`);
  }
  return '';
}

function checkLogin() {
  step('0', 'Checking Vercel login');
  if (DRY_RUN) {
    console.log(`  ${c.dim}$ npx vercel whoami${c.reset}`);
    return true;
  }
  try {
    const who = vercel(['whoami'], { capture: true });
    if (!who) throw new Error('not logged in');
    ok(`Logged in as ${c.bold}${who}${c.reset}`);
    return true;
  } catch (error) {
    bad('Not logged in to Vercel.');
    say('');
    say('  Run this first, then try again:');
    say(`    ${c.cyan}npx vercel login${c.reset}`);
    say('');
    return false;
  }
}

function findProject() {
  step('1', 'Finding your Vercel project');
  if (DRY_RUN) {
    console.log(`  ${c.dim}$ npx vercel project ls${c.reset}`);
    return;
  }
  if (!execFileSyncSafe('test', ['-f', '.vercel/project.json'])) {
    warn('This folder is not linked to a Vercel project yet.');
    say('');
    say('  Link it once (answers: link to existing project → choose "homeschoolads"):');
    say(`    ${c.cyan}npx vercel link${c.reset}`);
    say('');
    say('  Then run this again.');
    process.exit(1);
  }
  ok('Linked to a Vercel project');
}

function execFileSyncSafe(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: 'ignore', shell: process.platform === 'win32' });
  return r.status === 0;
}

/* ── main ──────────────────────────────────────────────────────────── */
async function main() {
  await preloadPipedInput();

  say('');
  say(`${c.bold}${c.cyan}  CSDA — email setup for Vercel${c.reset}`);
  say(`  ${c.dim}Sets 6 environment variables and redeploys.${c.reset}`);
  if (DRY_RUN) say(`  ${c.yellow}DRY RUN — nothing will be changed.${c.reset}`);

  if (!checkLogin()) process.exit(1);
  findProject();

  /* Resend key */
  step('2', 'Resend API key');
  say(`  ${c.dim}resend.com → API Keys → Create → copy the key starting with re_${c.reset}`);
  let resendKey = '';
  for (;;) {
    resendKey = await ask('  Paste your Resend API key', { hidden: true });
    const problem = validateResendKey(resendKey);
    if (!problem) break;
    bad(problem);
  }
  ok('Resend key looks good');

  /* Gmail app password */
  step('3', 'Gmail App Password');
  say(`  ${c.dim}Needed so parents can receive confirmations (Resend can't email`);
  say(`  them without a verified domain).${c.reset}`);
  say(`  ${c.dim}Get it: myaccount.google.com/apppasswords${c.reset}`);
  let appPassword = '';
  for (;;) {
    appPassword = await ask('  Paste the 16-character App Password', { hidden: true });
    const problem = validateAppPassword(appPassword);
    if (!problem) break;
    bad(problem);
  }
  ok('App password looks good');

  /* School email */
  step('4', 'School inbox');
  const schoolEmail = await ask('  Email that receives enrollment alerts', {
    fallback: SCHOOL_DEFAULT
  });

  const values = {
    RESEND_API_KEY: resendKey,
    RESEND_FROM: `CSDA Registrations <${schoolEmail}>`,
    EMAIL_PROVIDER: 'resend',
    SMTP_USER: schoolEmail,
    SMTP_PASS: appPassword,
    SCHOOL_EMAIL: schoolEmail
  };

  /* Confirm */
  step('5', 'Review');
  say('');
  for (const key of VARS) {
    let shown = values[key];
    if (key === 'RESEND_API_KEY') shown = `${values[key].slice(0, 7)}…${values[key].slice(-4)}`;
    if (key === 'SMTP_PASS') shown = `${'•'.repeat(16)}`;
    say(`  ${key.padEnd(16)} ${c.dim}${shown}${c.reset}`);
  }
  say('');
  const proceed = await ask('  Write these to Vercel and redeploy? (y/n)', { fallback: 'y' });
  if (!/^y/i.test(proceed)) {
    say('\n  Cancelled. Nothing was changed.\n');
    return;
  }

  /* Apply */
  step('6', 'Writing environment variables');
  for (const key of VARS) {
    for (const env of ENVIRONMENTS) {
      // Remove an existing value first so re-running is safe.
      try {
        vercel(['env', 'rm', key, env, '--yes'], { capture: true });
      } catch (error) {
        /* didn't exist — fine */
      }
      vercel(['env', 'add', key, env], { input: `${values[key]}\n` });
      say(`  ${c.green}✓${c.reset} ${key} ${c.dim}(${env})${c.reset}`);
    }
  }

  /* Redeploy */
  step('7', 'Redeploying to production');
  say(`  ${c.dim}Environment variables are only read during a build.${c.reset}`);
  vercel(['--prod']);
  ok('Deployed');

  /* Done */
  say('');
  say(`${c.green}${c.bold}  Done!${c.reset}`);
  say('');
  say('  What to check:');
  say(`    1. Open your live site → Term 1 → fill the form with your own email`);
  say(`    2. Click "Reserve My Slot"`);
  say(`    3. Expect TWO emails at ${schoolEmail}:`);
  say(`         • "New Enrollment — …"      (sent via Resend)`);
  say(`         • "You're enrolled! …"       (sent via Gmail)`);
  say(`    4. Check Spam for both`);
  say('');
  say(`  ${c.dim}If something fails: Vercel → your project → Logs, look for`);
  say(`  [email:failed:resend] or [email:failed:smtp]${c.reset}`);
  say('');
}

main().catch((error) => {
  console.error(`\n  ${c.red}Something went wrong:${c.reset} ${error.message}\n`);
  process.exit(1);
});
