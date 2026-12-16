'use strict';

/**
 * This repository's equivalent of a build.
 *
 *   node tools/verify-sources.js
 *
 * There is no bundler and no transpiler here — no TypeScript, no JSX, no ESLint
 * config — because the site is one HTML file and a handful of plain JavaScript
 * Vercel Functions. So the failure mode a build would normally catch is a file
 * that does not parse, and the one a type-checker would catch is a module whose
 * exports vanished. Both are cheap to check and both have bitten this project:
 * a broken function ships silently until a parent submits the form.
 *
 * Every tracked .js file is parsed, the inline script inside index.html is
 * extracted and parsed with it, and the modules the app requires are actually
 * loaded so a missing export is a failure rather than a runtime surprise.
 *
 * Exits non-zero on the first problem, printing the file and the reason.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..');

/** Directories that hold shipping code, plus the tools that guard it. */
const WALK = ['api', 'lib', 'tools', 'scripts'];
const SKIP_DIR = new Set(['node_modules', '.git', '.mut', '.next', 'dist', 'build']);

function sources() {
  let tracked = [];
  try {
    tracked = cp.execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' })
      .split('\n')
      .filter((f) => f.endsWith('.js') || f.endsWith('.mjs'))
      .filter((f) => WALK.some((top) => f.startsWith(top + '/')));
  } catch (error) {
    // Not a git checkout (a CI artifact, a stripped copy): fall back to a walk.
    const out = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory() && !SKIP_DIR.has(entry.name)) { walk(path.join(dir, entry.name)); continue; }
        if (entry.isFile() && /\.js$/.test(entry.name)) out.push(path.relative(ROOT, path.join(dir, entry.name)));
      }
    };
    for (const top of WALK) {
      const abs = path.join(ROOT, top);
      if (fs.existsSync(abs)) walk(abs);
    }
    tracked = out;
  }
  return tracked.sort();
}

/**
 * The page's own script, parsed as one program.
 *
 * index.html carries roughly 8,000 lines of application JavaScript inline, and
 * the only way to know it is still valid is to hand it to the parser. Base64
 * logo data is stripped first — not to make the check pass, but because several
 * megabytes of attribute noise slows the parser for no benefit.
 */
function inlineScripts() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  let index = 0;
  while ((match = re.exec(html)) !== null) {
    index += 1;
    if (/\bsrc\s*=/.test(match[1])) continue;
    if (/application\/(ld\+)?json/.test(match[1])) {
      // JSON-LD: valid JSON or nothing.
      try { JSON.parse(match[2]); out.push({ name: 'index.html <script#' + index + ' (ld+json)', ok: true }); }
      catch (error) { out.push({ name: 'index.html <script#' + index + ' (ld+json)', ok: false, error }); }
      continue;
    }
    const code = match[2].replace(/data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+/g, '""');
    try {
      new vm.Script(code, { filename: 'index.html<script#' + index + '>' });
      out.push({ name: 'index.html <script#' + index + '> (' + code.split('\n').length + ' lines)', ok: true });
    } catch (error) {
      out.push({ name: 'index.html <script#' + index + '>', ok: false, error });
    }
  }
  return out;
}

let failed = 0;
let checked = 0;

for (const file of sources()) {
  const abs = path.join(ROOT, file);
  checked += 1;
  /* node --check is the parser Node itself uses, and it is the only one that
     gets .mjs right: feeding an ES module through vm.Script reports
     "Cannot use import statement outside a module", which is a lie about the
     file and would train everyone to ignore this check. */
  const probe = cp.spawnSync(process.execPath, ['--check', abs], { encoding: 'utf8' });
  if (probe.status !== 0) {
    failed += 1;
    const first = String(probe.stderr || '').split('\n').filter(Boolean)[0] || 'unparsable';
    console.log('  PARSE  ' + file + '\n         ' + first);
  }
}

for (const entry of inlineScripts()) {
  checked += 1;
  if (!entry.ok) {
    failed += 1;
    console.log('  PARSE  ' + entry.name + '\n         ' + entry.error.message.split('\n')[0]);
  }
}

/* The exports the app depends on. A renamed function in lib/ is a 500 on
   /api/enroll the next time a parent submits, and nothing else catches it
   before the mail is due. */
const CONTRACTS = [
  ['lib/templates.js', ['schoolNotification', 'studentConfirmation', 'waitlistNotification',
    'REPLY_TO_EMAIL', 'BRAND_PRIMARY', 'readableInk', 'replyToMailto']],
  ['lib/email.js', ['PROGRAM', 'COLORS', 'getConfig', 'sendMail', 'wrapHtml', 'detailRow', 'escapeHtml']],
  ['lib/slip.js', ['buildSchedule', 'buildLines', 'renderSlip', 'slipText', 'peso', 'PLAN_SHAPES']],
  ['lib/calendar.js', []],
  ['api/enroll.js', []],
  ['api/notify.js', []],
  ['api/status.js', []]
];

for (const [file, names] of CONTRACTS) {
  const abs = path.join(ROOT, file);
  if (!fs.existsSync(abs)) {
    failed += 1;
    console.log('  MISSING ' + file);
    continue;
  }
  let mod;
  try {
    // eslint-disable-next-line import/no-dynamic-require, global-require
    mod = require(abs);
    checked += 1;
  } catch (error) {
    failed += 1;
    console.log('  REQUIRE ' + file + '\n         ' + error.message.split('\n')[0]);
    continue;
  }
  if (names.length && typeof mod !== 'object') {
    failed += 1;
    console.log('  SHAPE   ' + file + ' did not export an object');
    continue;
  }
  for (const name of names) {
    checked += 1;
    if (mod[name] === undefined) {
      failed += 1;
      console.log('  EXPORT  ' + file + ' is missing ' + name);
    }
  }
}

/* A Vercel function must export a handler, or the route 500s on the first hit. */
for (const route of fs.readdirSync(path.join(ROOT, 'api'))) {
  if (!/\.js$/.test(route)) continue;
  const abs = path.join(ROOT, 'api', route);
  let mod = null;
  try {
    // eslint-disable-next-line import/no-dynamic-require, global-require
    mod = require(abs);
  } catch (error) {
    /* Without this the whole checker dies with a loader stack trace and the one
       line of output that matters is buried under ten frames of Node. */
    failed += 1;
    console.log('  HANDLER api/' + route + ' cannot be loaded\n         '
      + String(error.message).split('\n')[0]);
    continue;
  }
  const handler = typeof mod === 'function' ? mod : mod && mod.default;
  checked += 1;
  if (typeof handler !== 'function') {
    failed += 1;
    console.log('  HANDLER api/' + route + ' exports no function');
  }
}

/* The page must not be left holding a reference to a function that no longer
   exists: index.html is the only consumer of the client-side helpers. */
const pageSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
for (const id of ['sendToTerminal', 'buildTerminalBody', 'submitForm', 'showEnroll', 'showTerm']) {
  checked += 1;
  if (!new RegExp('function ' + id + '\\b').test(pageSrc)) {
    failed += 1;
    console.log('  CLIENT  index.html no longer defines ' + id + '()');
  }
}

console.log('verify-sources: ' + checked + ' checks, ' + failed + ' problems');
process.exit(failed ? 1 : 0);
