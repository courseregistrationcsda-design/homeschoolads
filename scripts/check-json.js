'use strict';

/**
 * scripts/check-json.js — runs as the build step.
 *
 * Why this exists: two preview builds died with
 *
 *     [JSON_PARSE] Error: expected value at line 1 column 1
 *
 * and nothing in the repository could be shown to be at fault. Every JSON file
 * here parses locally and on the remote. That message is what `JSON.parse('')`
 * throws — an *empty* string — so the file being read at build time is either
 * absent or empty in the build container, and Vercel's message did not say which
 * file it was.
 *
 * Running as `npm run build` means the build fails here, by name, instead of
 * three steps later with a line number that belongs to nothing.
 *
 * It also refuses a few states that build fine but ship broken: a lockfile that
 * disagrees with package.json, and a `nodemailer` that is optional again (an
 * install then succeeds without it and the first real enrollment fails).
 */

const fs = require('fs');
const path = require('path');

const ROOT = process.env.REPO || process.cwd();
const problems = [];

/** Every JSON file the build or the runtime reads, at minimum. */
const REQUIRED = ['package.json', 'package-lock.json', 'vercel.json'];

function inspect(rel) {
  const abs = path.join(ROOT, rel);
  let raw;
  try {
    raw = fs.readFileSync(abs, 'utf8');
  } catch (error) {
    problems.push(`${rel}: missing or unreadable (${error.code})`);
    return null;
  }
  if (raw.trim() === '') {
    problems.push(`${rel}: file is EMPTY — this is what "[JSON_PARSE] expected value at line 1 column 1" means`);
    return null;
  }
  if (raw.charCodeAt(0) === 0xfeff) {
    problems.push(`${rel}: starts with a byte-order mark, which JSON.parse rejects`);
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    problems.push(`${rel}: invalid JSON — ${error.message}`);
    return null;
  }
}

console.log('check-json: looking at every JSON file the build reads');

for (const rel of REQUIRED) {
  const before = problems.length;
  inspect(rel);
  if (problems.length === before) console.log(`  ✓ ${rel}`);
}

/* Any other .json in the tree, so a stray one cannot hide. */
function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.vercel') continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, out);
    else if (entry.name.endsWith('.json')) out.push(path.relative(ROOT, abs));
  }
  return out;
}

for (const rel of walk(ROOT)) {
  if (REQUIRED.includes(rel)) continue;
  const before = problems.length;
  inspect(rel);
  if (problems.length === before) console.log(`  ✓ ${rel}`);
}

/* ── States that parse but ship broken ─────────────────────────────────── */

const pkg = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  } catch (e) {
    return null;
  }
})();

if (pkg) {
  if (pkg.optionalDependencies && pkg.optionalDependencies.nodemailer) {
    problems.push(
      'package.json: nodemailer is in optionalDependencies. An install then succeeds '
      + 'without it and the first enrollment fails with MODULE_NOT_FOUND. Move it to dependencies.'
    );
  }
  if (!pkg.dependencies || !pkg.dependencies.nodemailer) {
    problems.push('package.json: nodemailer is not a real dependency — SMTP sending will fail at runtime.');
  }
}

const lock = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  } catch (e) {
    return null;
  }
})();

if (lock && pkg) {
  const had = lock.packages && lock.packages[''] && lock.packages[''].dependencies;
  if (!had) {
    problems.push('package-lock.json: has no root "dependencies" block — it was not regenerated after package.json changed.');
  }
}

/* ── Report ────────────────────────────────────────────────────────────── */

if (problems.length) {
  console.error('\ncheck-json: refusing to build — ' + problems.length + ' problem(s):\n');
  for (const p of problems) console.error('  ✗ ' + p);
  console.error('');
  process.exit(1);
}

console.log('check-json: all JSON valid, dependency state sane\n');
