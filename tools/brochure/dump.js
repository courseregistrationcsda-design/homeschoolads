#!/usr/bin/env node
/* Dumps the brochure's public programme data from the running page.
 *
 *   npm run dev
 *   node tools/brochure/dump.js
 *
 * This uses Chromium's built-in --dump-dom mode rather than Puppeteer, so the
 * repository does not need a browser automation package just to refresh
 * data.json. The page emits a base64 marker only when brochure-data=1 is in the
 * query string. No submitted form data, readiness settings, or secrets are in
 * that marker.
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const baseUrl = process.env.BROCHURE_URL || 'http://127.0.0.1:8000/';
const url = new URL(baseUrl);
url.searchParams.set('brochure-data', '1');
url.searchParams.set('splash', '0');

function browserPath() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.CHROME,
    '/tmp/chrome/chrome-linux64/chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome'
  ];
  const found = candidates.find((candidate) => candidate && fs.existsSync(candidate));
  if (!found) {
    throw new Error('Chromium was not found. Set CHROME_PATH=/path/to/chrome.');
  }
  return found;
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'csda-brochure-'));
try {
  const env = { ...process.env };
  const bundledLibraries = '/tmp/chrome-libs/usr/lib/x86_64-linux-gnu';
  if (fs.existsSync(bundledLibraries)) {
    env.LD_LIBRARY_PATH = bundledLibraries + (env.LD_LIBRARY_PATH ? ':' + env.LD_LIBRARY_PATH : '');
  }

  const dom = execFileSync(browserPath(), [
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--virtual-time-budget=5000',
    '--user-data-dir=' + profile,
    '--dump-dom',
    url.toString()
  ], {
    encoding: 'utf8',
    env,
    maxBuffer: 20 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  const marker = dom.match(/<meta\s+id="csda-brochure-data"\s+content="([A-Za-z0-9+/=]+)"\s*\/?>/i);
  if (!marker) {
    throw new Error('The brochure data marker was not found. Confirm the local server is running and serves the current index.html.');
  }

  const data = JSON.parse(Buffer.from(marker[1], 'base64').toString('utf8'));
  const out = path.join(__dirname, 'data.json');
  fs.writeFileSync(out, JSON.stringify(data, null, 1) + '\n');
  console.log('wrote ' + path.relative(process.cwd(), out));
} catch (error) {
  console.error(error && error.message ? error.message : String(error));
  process.exitCode = 1;
} finally {
  fs.rmSync(profile, { recursive: true, force: true });
}
