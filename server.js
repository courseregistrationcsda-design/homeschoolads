'use strict';

/**
 * Local preview server — mirrors what Vercel does, so `/api/enroll` and
 * `/api/notify` work exactly like production before you deploy.
 *
 *   npm install
 *   cp .env.example .env      (then fill in SMTP_USER / SMTP_PASS, or set EMAIL_DRY_RUN=true)
 *   npm run dev
 *
 * Zero dependencies beyond the API's own (nodemailer). Static files are served
 * from the repo root; /api/* hits the same handlers Vercel uses.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || '0.0.0.0';

// ── Tiny .env loader (no dotenv dependency) ──────────────────────────────
(function loadEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
  console.log('[env] loaded .env');
})();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

const API = {
  '/api/enroll': require('./api/enroll'),
  '/api/notify': require('./api/notify'),
  '/api/status': require('./api/status')
};

/** Minimal req/res shims matching the Vercel signature the handlers expect. */
function runApi(handler, req, res, body) {
  req.body = body;
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(payload));
  };

  Promise.resolve(handler(req, res)).catch((error) => {
    console.error('[api] unhandled error', error);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: false, error: 'Internal server error' }));
    }
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  // ── API routes ─────────────────────────────────────────────────────────
  const handler = API[pathname.replace(/\/$/, '')];
  if (handler) {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 100000) req.destroy(); // 100 KB guard
    });
    req.on('end', () => {
      let body = {};
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch (error) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, error: 'Invalid JSON body' }));
          return;
        }
      }
      runApi(handler, req, res, body);
    });
    return;
  }

  // ── Static files ───────────────────────────────────────────────────────
  let filePath = pathname === '/' ? '/index.html' : pathname;
  if (!path.extname(filePath)) {
    // mirror vercel.json cleanUrls
    const candidate = path.join(ROOT, `${filePath}.html`);
    if (fs.existsSync(candidate)) filePath = `${filePath}.html`;
  }

  const resolved = path.join(ROOT, path.normalize(filePath));
  if (!resolved.startsWith(ROOT)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  fs.readFile(resolved, (error, data) => {
    if (error) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end('<h1>404</h1><p>Not found.</p><p><a href="/">Back to the ad</a></p>');
      return;
    }
    res.setHeader('Content-Type', MIME[path.extname(resolved).toLowerCase()] || 'application/octet-stream');
    if (pathname.startsWith('/assets/')) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }
    res.end(data);
  });
});

server.listen(PORT, HOST, () => {
  const cfg = { dryRun: String(process.env.EMAIL_DRY_RUN).toLowerCase() === 'true' };
  console.log(`\n  CSDA ad running at http://localhost:${PORT}`);
  console.log(`  School inbox: ${process.env.SCHOOL_EMAIL || 'horizonenrollments.csda@gmail.com'}`);
  console.log(
    `  Email mode:   ${cfg.dryRun || !process.env.SMTP_PASS ? 'DRY RUN (logs only, nothing sent)' : 'LIVE via ' + (process.env.SMTP_HOST || 'smtp.gmail.com')}`
  );
  console.log(`  Try it: open the ad → Enroll in Term 1 → Reserve My Slot\n`);
});
