'use strict';

/**
 * terminalsim — proves the Terminal integration by receiving it.
 *
 *   node tools/tests/terminalsim.js        (needs jsdom: npm install --no-save jsdom)
 *
 * Like `mailsim.js`, nothing here trusts the code to have sent the right thing:
 * a real HTTP server is started on localhost, the page is loaded in a DOM, a
 * form is really submitted, and the assertions run on the raw bytes that land —
 * the method, the headers and the parsed JSON body.
 *
 * What it holds:
 *
 *   · the contract: POST, application/json, app_id "homeschoolads",
 *     source_email "courseregistration.csda@gmail.com", every submitted field
 *   · the aliases a generic intake looks for: full_name, email, phone,
 *     program, message
 *   · NO x-terminal-key — not in the source, not on the wire
 *   · the copy is fired and forgotten: a receiver that never answers must not
 *     delay the confirmation screen by so much as a tick
 *   · the 5-second AbortController really aborts
 *   · every failure path resolves to an outcome and never rejects
 *   · the gates: a honeypot submission, an automated test run, ?terminal=off
 *     and CONFIG.terminal.enabled=false all produce ZERO requests
 *
 * The live receiver is never contacted. `window.CSDA_TEST_MODE` blocks the
 * production endpoint outright, and the suite points the copy at its own sink.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = process.env.REPO || process.cwd();

const REQUIRED_ENDPOINT = 'https://theterminal-lake.vercel.app/api/catch';
const REQUIRED_APP_ID = 'homeschoolads';
const REQUIRED_SOURCE_EMAIL = 'courseregistration.csda@gmail.com';

let pass = 0;
let fail = 0;
const chk = (name, ok, got) => {
  if (ok) pass += 1;
  else {
    fail += 1;
    console.log('  FAIL', name, got === undefined ? '' : JSON.stringify(got));
  }
};
const section = (title) => console.log('\n── ' + title + ' ' + '─'.repeat(Math.max(0, 58 - title.length)));

/* ══════════════════════════════════════════════════════════════════════════
   The sink — a real server, so the assertions are on the wire, not on a mock
   ══════════════════════════════════════════════════════════════════════════ */

function startSink(statusCode) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      requests.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        raw,
        json: (() => { try { return JSON.parse(raw); } catch (e) { return null; } })()
      });
      res.writeHead(statusCode || 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        port,
        url: 'http://127.0.0.1:' + port + '/catch',
        requests,
        status: () => requests.length,
        last: () => requests[requests.length - 1],
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

/**
 * fetch() handed to the DOM. Sink-bound URLs travel over a real socket; the
 * app's own /api/* calls get an instant fake success so the enrollment path
 * completes without the test needing a mail transport.
 */
function makeDomFetch(sink) {
  return (url, init) => {
    const u = String(url);
    if (u === sink.url) {
      return new Promise((resolve, reject) => {
        const headers = (init && init.headers) || {};
        const req = http.request(
          {
            host: '127.0.0.1',
            port: sink.port,
            path: '/catch',
            method: 'POST',
            headers: {
              'Content-Type': headers['Content-Type'] || 'text/plain',
              'Content-Length': Buffer.byteLength((init && init.body) || '')
            }
          },
          (res) => {
            let data = '';
            res.on('data', (c) => { data += c; });
            res.on('end', () => resolve({
              ok: res.statusCode < 400,
              status: res.statusCode,
              text: () => Promise.resolve(data)
            }));
          }
        );
        req.on('error', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
        const signal = init && init.signal;
        if (signal) {
          if (signal.aborted) { req.destroy(); return; }
          signal.addEventListener('abort', () => req.destroy());
        }
        req.end((init && init.body) || '');
      });
    }
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ ok: true, reference: 'CSDA-E2E-0001', emailSent: true, schoolSent: true }),
      text: () => Promise.resolve('{"ok":true}')
    });
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   Loading the real page
   ══════════════════════════════════════════════════════════════════════════ */

function loadDom(opts) {
  let JSDOM;
  try {
    ({ JSDOM } = require('jsdom'));
  } catch (error) {
    console.log('\n  terminalsim needs jsdom:  npm install --no-save jsdom\n');
    process.exit(2);
  }
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: opts.url || 'https://csda.test/?splash=0',
    beforeParse(window) {
      window.matchMedia = window.matchMedia || (() => ({
        matches: false, addEventListener() {}, removeEventListener() {},
        addListener() {}, removeListener() {}
      }));
      window.HTMLElement.prototype.scrollIntoView = function () {};
      /* The gate. Set before any page script runs, so nothing this suite does
         can reach the production receiver even by accident. */
      window.CSDA_TEST_MODE = true;
      if (opts.testMode === false) delete window.CSDA_TEST_MODE;
      if (opts.sink) {
        if (opts.override) window.CSDA_TERMINAL_ENDPOINT = opts.sink.url;
        window.fetch = makeDomFetch(opts.sink);
      }
    }
  });
  return dom;
}

/* A payload with the shape the enrollment screen really builds. */
const ENROLL_FIELDS = {
  studentName: 'Ana Lim Cruz',
  grade: 'Grade 6',
  mode: 'Online',
  parentName: 'Rosa Cruz',
  parentPhone: '0917 123 4567',
  parentEmail: 'rosa@example.com',
  studentEmail: 'rosa@example.com',
  notes: 'Beginner, needs a laptop to borrow',
  website: '',
  consent: {
    accepted: true, termsVersion: '1.0', termsEffective: '2026-12-01', photoMarketing: true
  },
  term: 'Term 1: Graphic Design',
  discounts: { earlyBird: true, trial: false, sibling: true, friend: false },
  siblingName: 'Maria Cruz',
  siblingGrade: 'Grade 4',
  plan: 'two',
  planInstalments: 2,
  total: 4140
};

const POOL_FIELDS = {
  name: 'Ben Dimaano',
  phone: '0928 555 0134',
  email: 'ben@example.com',
  interest: 'Term 3: 3D & Motion',
  website: ''
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ══════════════════════════════════════════════════════════════════════════ */

(async function main() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const js = (html.match(/<script\b[^>]*>([\s\S]*?)<\/script>/) || [, ''])[1];

  /* ── 1 · the contract, read out of the source ─────────────────────────── */
  section('1 · the contract in source');

  const cfgBlock = (js.match(/terminal:\s*\{[\s\S]*?\}/) || [''])[0];
  chk('CONFIG.terminal exists', cfgBlock.length > 20, cfgBlock.slice(0, 60));
  chk('endpoint is the central receiver',
    cfgBlock.indexOf(REQUIRED_ENDPOINT) !== -1, cfgBlock.slice(0, 80));
  chk('app_id is "homeschoolads"', /appId:\s*'homeschoolads'/.test(cfgBlock));
  chk('source_email is the school address',
    new RegExp("sourceEmail:\\s*'" + REQUIRED_SOURCE_EMAIL.replace('.', '\\.') + "'").test(cfgBlock));
  chk('timeout is 5 seconds', /timeoutMs:\s*5000/.test(cfgBlock), cfgBlock);

  /* Rule 3 of the brief, asserted on the whole repository rather than one file:
     a key here would be readable by every visitor, which is the reason the
     receiver does not ask for one. */
  const keyHunt = /x[-_]terminal[-_]key|terminal[-_]api[-_]key|TERMINAL_KEY|terminalKey/i;
  const scanned = ['index.html', 'server.js', 'api/enroll.js', 'api/notify.js', 'api/status.js',
    'lib/email.js', 'lib/templates.js', 'lib/references.js', 'scripts/check-email.js'];
  const leaked = scanned.filter((f) => {
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) return false;
    const text = fs.readFileSync(p, 'utf8');
    if (!keyHunt.test(text)) return false;
    /* Only a real header/secret counts. Prose that says "no x-terminal-key"
       is the point of the rule, so comment lines are excluded. */
    return text.split('\n').some((line) => {
      if (!keyHunt.test(line)) return false;
      const code = line.replace(/\/\/.*$/, '').replace(/\/\*[\s\S]*?\*\//g, '');
      return /[:=]\s*['"`]|headers\s*[:{]|\bsetHeader\b/i.test(code);
    });
  });
  chk('no x-terminal-key anywhere in the app', leaked.length === 0, leaked);
  chk('no Authorization header either', !/['"]authorization['"]/i.test(js));
  chk('no credentials: include (no cookies sent)', !/credentials\s*:/.test(js));

  /* The receiver is a cross-origin POST: only Content-Type is set, and it is
     exactly what the brief asks for. */
  const sender = (js.match(/async function sendToTerminal[\s\S]*?\n  \}/) || [''])[0];
  chk('sendToTerminal exists', sender.length > 500, sender.length);
  chk('it POSTs', /method:\s*'POST'/.test(sender));
  chk("Content-Type: application/json",
    /headers:\s*\{\s*'Content-Type':\s*'application\/json'/.test(sender));
  chk('it uses an AbortController', /new AbortController\(\)/.test(sender));
  chk('it aborts at timeoutMs', /setTimeout\(\(\)\s*=>\s*\{[^}]*abort\(\)/.test(sender));
  chk('it is wrapped in try/catch', /try\s*\{[\s\S]*await fetchImpl[\s\S]*catch\s*\(error\)/.test(sender));
  chk('the timeout is cleared in finally', /finally\s*\{[^}]*clearTimeout\(timer\)/.test(sender));
  chk('keepalive so a closed tab still delivers', /keepalive:\s*true/.test(sender));

  /* One sender per form.
     An enrollment is forwarded by api/enroll.js, because only the server holds
     what the report is judged on: the reference it minted, the real Message-ID
     of the mail that went out, the receipt text. A browser copy alongside it
     would write two rows per enrollment, and the thinner one would then look
     like the truth. The waitlist pool has no server-side sync, so it still
     sends from the page. */
  const clientHooks = [...js.matchAll(/sendToTerminal\('(enroll|notify)'/g)].map((m) => m[1]);
  chk('the waitlist pool sends from the browser',
    clientHooks.filter((h) => h === 'notify').length === 1, clientHooks);
  chk('the enrollment form does NOT send from the browser',
    !clientHooks.includes('enroll'), clientHooks);
  chk('a client-side send is never awaited', !/await\s+sendToTerminal/.test(js));
  const poolRegion = js.slice(js.indexOf("sendToTerminal('notify'"), js.indexOf("await submitForm('notify'"));
  chk('pool copy starts before /api/notify is awaited',
    poolRegion.length > 0 && poolRegion.length < 400, poolRegion.length);

  const clientUrlCount = (html.match(/theterminal-lake\.vercel\.app/g) || []).length;
  const enrollJs = fs.readFileSync(path.join(ROOT, 'api/enroll.js'), 'utf8');
  const notifyJs = fs.readFileSync(path.join(ROOT, 'api/notify.js'), 'utf8');
  const serverUrlCount = (enrollJs.match(/theterminal-lake\.vercel\.app/g) || []).length;
  chk('the browser names the receiver exactly once', clientUrlCount === 1, clientUrlCount);
  chk('api/enroll.js names it exactly once', serverUrlCount === 1, serverUrlCount);
  chk('api/notify.js does not forward \u2014 the page owns that form',
    !notifyJs.includes('theterminal-lake'));

  /* The server-side sender, read off the source that ships it. Its behavioural
     proof (real POST, real bytes, real gate) lives in receipt-sync.js, which
     drives this handler against sockets it owns. */
  chk('server: same identity as the page',
    /TERMINAL_APP_ID = 'homeschoolads'/.test(enrollJs)
      && /TERMINAL_SOURCE_EMAIL = 'courseregistration\.csda@gmail\.com'/.test(enrollJs));
  chk('server: five-second deadline', /TERMINAL_TIMEOUT_MS = 5000/.test(enrollJs));
  chk('server: the response is flushed before the sync is awaited',
    /res\.status\(200\)\.json\(\{[\s\S]*?await syncEnrollmentToTerminal\(terminalSync\);/.test(enrollJs));
  chk('server: both exit paths sync',
    (enrollJs.match(/await syncEnrollmentToTerminal\(terminalSync\);/g) || []).length === 2,
    (enrollJs.match(/await syncEnrollmentToTerminal\(terminalSync\);/g) || []).length);
  const serverSender = (enrollJs.match(/async function syncEnrollmentToTerminal[\s\S]*?\n\}/) || [''])[0];
  chk('server: JSON POST with no key header',
    /method: 'POST'/.test(serverSender)
      && /'Content-Type': 'application\/json'/.test(serverSender)
      && !/x-terminal-key/i.test(serverSender), serverSender.slice(0, 60));
  chk('server: try/catch, abort, and a finally that clears the timer',
    /try \{[\s\S]*await fetch\([\s\S]*catch \(error\)[\s\S]*finally \{[\s\S]*clearTimeout\(timer\)/.test(serverSender));
  chk('server: gated out of automated runs', /function terminalSyncDisabled/.test(enrollJs));

  /* ── 2 · the payload, built and received ──────────────────────────────── */
  section('2 · the payload the receiver gets');

  const sink = await startSink();
  const dom = loadDom({ url: 'https://csda.test/?splash=0' });
  const win = dom.window;

  const build = win.buildTerminalBody;
  chk('buildTerminalBody is reachable from the DOM', typeof build === 'function', typeof build);

  const enrollBody = build('enroll', ENROLL_FIELDS);
  const poolBody = build('notify', POOL_FIELDS);

  chk('enrollment body built', enrollBody && typeof enrollBody === 'object');
  chk('form is labelled "enrollment"', enrollBody.form === 'enrollment', enrollBody.form);
  chk('app_id on the body', enrollBody.app_id === REQUIRED_APP_ID, enrollBody.app_id);
  chk('source_email on the body', enrollBody.source_email === REQUIRED_SOURCE_EMAIL, enrollBody.source_email);
  chk('submitted_at is a real timestamp', !Number.isNaN(Date.parse(enrollBody.submitted_at)));
  chk('form label is "waitlist-pool" for the pool', poolBody.form === 'waitlist-pool', poolBody.form);

  /* "All submitted form fields" — nothing may be dropped on the way. */
  const dropped = Object.keys(ENROLL_FIELDS).filter((k) => k !== 'website' && !(k in enrollBody));
  chk('every submitted field survives', dropped.length === 0, dropped);
  chk('the honeypot field itself is not forwarded', !('website' in enrollBody));
  const droppedPool = Object.keys(POOL_FIELDS).filter((k) => k !== 'website' && !(k in poolBody));
  chk('pool fields all survive', droppedPool.length === 0, droppedPool);

  /* The conventional columns, mapped from what this app actually calls them. */
  chk('full_name = the student', enrollBody.full_name === 'Ana Lim Cruz', enrollBody.full_name);
  chk('email = the parent address', enrollBody.email === 'rosa@example.com', enrollBody.email);
  chk('phone = the parent number', enrollBody.phone === '0917 123 4567', enrollBody.phone);
  chk('program = the term', enrollBody.program === 'Term 1: Graphic Design', enrollBody.program);
  chk('message = the notes', enrollBody.message === 'Beginner, needs a laptop to borrow', enrollBody.message);
  chk('pool full_name = the student', poolBody.full_name === 'Ben Dimaano', poolBody.full_name);
  chk('pool email = the address given', poolBody.email === 'ben@example.com', poolBody.email);
  chk('pool phone = the number given', poolBody.phone === '0928 555 0134', poolBody.phone);
  chk('pool program = the interest', poolBody.program === 'Term 3: 3D & Motion', poolBody.program);

  /* Flattened scalars for an intake that only stores top-level columns. */
  chk('consent flattened', enrollBody.consent_accepted === true);
  chk('photo marketing flattened', enrollBody.photo_marketing === true);
  chk('discounts flattened to labels', enrollBody.discounts_list === 'earlyBird, sibling', enrollBody.discounts_list);
  chk('nested consent object still present', enrollBody.consent && enrollBody.consent.termsVersion === '1.0');
  chk('no consent flags invented for the pool', poolBody.consent_accepted === false && poolBody.photo_marketing === false);
  chk('pool has no discounts_list', !('discounts_list' in poolBody));

  /* A honeypot-filled submission is a bot. api/enroll.js already answers those
     with a fake success; the receiver must not file them as leads. */
  const bot = build('enroll', Object.assign({}, ENROLL_FIELDS, { website: 'http://seo.example' }));
  chk('honeypot submission produces no payload', bot === null, bot);
  const whitespaceBot = build('enroll', Object.assign({}, ENROLL_FIELDS, { website: '   ' }));
  chk('a whitespace-only honeypot is not a bot', whitespaceBot !== null);
  chk('no fields at all produces no payload', build('enroll', null) === null);

  /* ── 3 · it really goes out over the wire ─────────────────────────────── */
  section('3 · the request on the wire');

  const outcome = await win.sendToTerminal('enroll', ENROLL_FIELDS, { endpoint: sink.url, fetch: makeDomFetch(sink) });
  chk('reported as sent', outcome && outcome.sent === true, outcome);
  chk('sink received exactly one request', sink.status() === 1, sink.status());

  const hit = sink.last();
  chk('it is a POST', hit.method === 'POST', hit.method);
  chk('to /catch', hit.url === '/catch', hit.url);
  chk('Content-Type is application/json',
    hit.headers['content-type'] === 'application/json', hit.headers['content-type']);
  chk('the body parses as JSON', hit.json && typeof hit.json === 'object');
  chk('app_id arrives', hit.json && hit.json.app_id === REQUIRED_APP_ID);
  chk('source_email arrives', hit.json && hit.json.source_email === REQUIRED_SOURCE_EMAIL);
  chk('full_name arrives', hit.json && hit.json.full_name === 'Ana Lim Cruz');
  chk('notes arrive verbatim', hit.json && hit.json.notes === ENROLL_FIELDS.notes);
  chk('total arrives as a number', hit.json && hit.json.total === 4140, hit.json && hit.json.total);
  chk('no x-terminal-key header on the wire', !('x-terminal-key' in hit.headers), Object.keys(hit.headers));
  chk('no cookie or auth header rides along',
    !('cookie' in hit.headers) && !('authorization' in hit.headers), Object.keys(hit.headers));
  chk('the body is small enough for keepalive', Buffer.byteLength(hit.raw) < 8192, Buffer.byteLength(hit.raw));

  await win.sendToTerminal('notify', POOL_FIELDS, { endpoint: sink.url, fetch: makeDomFetch(sink) });
  chk('the pool form also lands', sink.status() === 2, sink.status());
  chk('pool arrives labelled as a waitlist', sink.last().json.form === 'waitlist-pool', sink.last().json.form);

  const beforeBot = sink.status();
  await win.sendToTerminal('enroll', Object.assign({}, ENROLL_FIELDS, { website: 'http://spam.example' }),
    { endpoint: sink.url, fetch: makeDomFetch(sink) });
  chk('a bot submission sends nothing', sink.status() === beforeBot, sink.status() - beforeBot);

  /* ── 4 · the gates: no fake rows in production ────────────────────────── */
  section('4 · the gates');

  /* CSDA_TEST_MODE is set in beforeParse for this DOM. The production endpoint
     must therefore be unreachable, no matter what the payload says. */
  const blocked = await win.sendToTerminal('enroll', ENROLL_FIELDS);
  chk('production endpoint is blocked under test mode',
    blocked.sent === false && /blocked:test-mode/.test(blocked.reason), blocked);
  chk('blocking costs no request', sink.status() === beforeBot, sink.status());

  const offDom = loadDom({ url: 'https://csda.test/?splash=0&terminal=off' });
  const offOutcome = await offDom.window.sendToTerminal('enroll', ENROLL_FIELDS,
    { endpoint: sink.url, fetch: makeDomFetch(sink) });
  chk('?terminal=off stops the copy',
    /blocked:query-off/.test(offOutcome.reason), offOutcome);
  offDom.window.close();

  const liveDom = loadDom({ url: 'https://csda.test/?splash=0' });
  const beforeDisabled = sink.status();
  liveDom.window.eval('CONFIG.terminal.enabled = false');
  const disabledOutcome = await liveDom.window.sendToTerminal('enroll', ENROLL_FIELDS,
    { endpoint: sink.url, fetch: makeDomFetch(sink) });
  chk('CONFIG.terminal.enabled=false stops the copy',
    /blocked:disabled/.test(disabledOutcome.reason), disabledOutcome);
  chk('disabling sends nothing', sink.status() === beforeDisabled, sink.status());
  liveDom.window.close();

  /* The sink redirect must be dead outside an automated run. Otherwise any
     script on the page could quietly aim the visitor's form data somewhere
     else, and THE-TERMINAL.md's claim would be a comment rather than a fact.
     A recording fetch is used so this proves the choice of URL without ever
     opening a socket to the live receiver. */
  const redirectDom = loadDom({ url: 'https://csda.test/?splash=0', testMode: false });
  const dialedUrls = [];
  const sinkBeforeHijack = sink.status();
  redirectDom.window.CSDA_TERMINAL_ENDPOINT = sink.url;
  redirectDom.window.fetch = (url) => {
    dialedUrls.push(String(url));
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') });
  };
  await redirectDom.window.sendToTerminal('enroll', ENROLL_FIELDS);
  chk('the test sink redirect is ignored outside test mode',
    dialedUrls.length === 1 && dialedUrls[0] === REQUIRED_ENDPOINT, dialedUrls);
  chk('a hijack attempt leaves the sink untouched',
    sink.status() === sinkBeforeHijack, sink.status() - sinkBeforeHijack);
  redirectDom.window.close();

  /* No override + no gate bypass = the real receiver is never dialed. Assert
     the guard is what stops it, not merely that fetch is absent. */
  const bareDom = loadDom({ url: 'https://csda.test/?splash=0' });
  const bare = await bareDom.window.sendToTerminal('enroll', ENROLL_FIELDS);
  chk('a page under test mode cannot reach the live receiver',
    bare.sent === false && bare.reason.indexOf('blocked:test-mode') === 0, bare);
  chk('with no fetch implementation it degrades quietly',
    bareDom.window.fetch === undefined, typeof bareDom.window.fetch);

  /* ── 5 · failure paths never throw ───────────────────────────────────── */
  section('5 · failure paths');

  /* A receiver that hangs: the abort must fire at timeoutMs, and the caller
     must already be long gone by the time it does. */
  let sawSignal = false;
  let aborted = false;
  const hangingFetch = (url, init) => new Promise((resolve, reject) => {
    sawSignal = Boolean(init && init.signal);
    if (init && init.signal) {
      init.signal.addEventListener('abort', () => {
        aborted = true;
        const err = new Error('The user aborted a request.');
        err.name = 'AbortError';
        reject(err);
      });
    }
  });

  /* Bounded by a watchdog: if the abort were ever missing from the source, this
     await would hang forever and the suite would time out instead of reporting
     which rule broke. A slow answer must fail the check, not the run. */
  const withWatchdog = (promise, ms, label) => Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve({ sent: false, reason: 'no-answer-' + label, status: 0 }), ms))
  ]);

  const t0 = Date.now();
  const hangOutcome = await withWatchdog(win.sendToTerminal('enroll', ENROLL_FIELDS,
    { endpoint: sink.url, fetch: hangingFetch, timeoutMs: 200 }), 1500, 'abort');
  const elapsed = Date.now() - t0;
  chk('an AbortController really reaches fetch', sawSignal);
  chk('the hung request is aborted', aborted);
  chk('abort happens at the deadline', elapsed >= 150 && elapsed < 1200, elapsed);
  chk('a timeout resolves, it does not throw', hangOutcome.sent === false && hangOutcome.reason === 'timeout', hangOutcome);

  const rejectFetch = () => Promise.reject(new TypeError('Failed to fetch'));
  const netOutcome = await win.sendToTerminal('enroll', ENROLL_FIELDS, { endpoint: sink.url, fetch: rejectFetch });
  chk('a network rejection resolves to an outcome',
    netOutcome.sent === false && netOutcome.reason === 'network', netOutcome);

  let threw = null;
  try {
    await win.sendToTerminal('enroll', ENROLL_FIELDS, {
      endpoint: sink.url,
      fetch: () => { throw new Error('boom'); }
    });
  } catch (error) {
    threw = error;
  }
  chk('a synchronous throw is caught', threw === null, threw && threw.message);

  const badJson = await win.sendToTerminal('enroll', ENROLL_FIELDS, {
    endpoint: sink.url,
    fetch: () => Promise.resolve({ ok: true, status: 200, text: () => { throw new Error('no body'); } })
  });
  chk('a body that cannot be drained still counts as delivered',
    badJson.sent === true && badJson.reason === 'ok', badJson);

  const errSink = await startSink(500);
  const errOutcome = await win.sendToTerminal('enroll', ENROLL_FIELDS,
    { endpoint: errSink.url, fetch: makeDomFetch(errSink) });
  chk('a 500 from the receiver is not an exception',
    errOutcome.sent === false && errOutcome.reason === 'status-500' && errOutcome.status === 500, errOutcome);
  chk('a 500 still reaches the receiver', errSink.status() === 1);
  await errSink.close();

  const noFetch = await bareDom.window.sendToTerminal('enroll', ENROLL_FIELDS, {
    endpoint: sink.url, fetch: null
  });
  chk('no fetch implementation is reported, not thrown',
    noFetch.sent === false && noFetch.reason === 'no-fetch', noFetch);

  /* The gate must not break production: outside an automated run, an explicit
     endpoint is allowed through, and the URL the app would dial is the
     receiver named in the brief. Neither assertion touches the network — the
     first goes to a sink, the second to a spy that records and discards. */
  const liveDom2 = loadDom({ url: 'https://csda.test/?splash=0', testMode: false });
  const liveSink = await startSink();
  const allowed = await liveDom2.window.sendToTerminal('enroll', ENROLL_FIELDS,
    { endpoint: liveSink.url, fetch: makeDomFetch(liveSink) });
  chk('outside test mode the same call is allowed', allowed.sent === true, allowed);
  chk('and it really arrives', liveSink.status() === 1, liveSink.status());

  const dialed = [];
  await liveDom2.window.sendToTerminal('enroll', ENROLL_FIELDS, {
    fetch: (url) => { dialed.push(String(url)); return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{}') }); }
  });
  chk('in production the app dials the central receiver',
    dialed.length === 1 && dialed[0] === REQUIRED_ENDPOINT, dialed);
  chk('nothing was sent from that DOM to a sink', liveSink.status() === 1, liveSink.status());

  await liveSink.close();
  liveDom2.window.close();

  /* ── 6 · proved at the real forms ───────────────────────────────────── */
  section('6 · non-blocking and single-sender, at the forms');

  const e2eSink = await startSink();
  const e2e = loadDom({ url: 'https://csda.test/?splash=0', sink: e2eSink, override: true });
  const ew = e2e.window;
  const edoc = ew.document;
  const realFetch = ew.fetch;

  /* 6a · the waitlist pool against a receiver that NEVER answers.
     This is the form the browser still owns, so it is where the non-blocking
     claim is tested: if the page waited for it, the confirmation never appears. */
  let stuckHits = 0;
  ew.fetch = (url, init) => {
    if (String(url) === e2eSink.url) {
      stuckHits += 1;
      return new Promise(() => {});   // never settles, never aborts inside the window
    }
    return realFetch(url, init);
  };

  ew.showTerm(2);
  await wait(200);
  const poolForm = edoc.getElementById('notify-form');
  chk('the waitlist pool form renders in a term journey', Boolean(poolForm));

  if (poolForm) {
    const put = (id, value) => { const el = edoc.getElementById(id); if (el) el.value = value; };
    put('notify-name', 'Ben Dimaano');
    put('notify-phone', '0928 555 0134');
    put('notify-email', 'ben@example.com');

    const poolStarted = Date.now();
    poolForm.dispatchEvent(new ew.Event('submit', { bubbles: true, cancelable: true }));
    let poolPaintedAt = 0;
    for (let k = 0; k < 80 && !poolPaintedAt; k += 1) {
      await wait(25);
      if (poolForm.style.display === 'none') poolPaintedAt = Date.now() - poolStarted;
    }

    chk('the stuck receiver was dialed from the browser', stuckHits === 1, stuckHits);
    chk('nothing completed at the receiver', e2eSink.status() === 0, e2eSink.status());
    chk('a receiver that never answers did not hold the pool confirmation',
      poolPaintedAt > 0 && poolPaintedAt < 1500, poolPaintedAt);
    chk('the pool confirmation is the visible one',
      edoc.getElementById('notify-success').classList.contains('show'),
      edoc.getElementById('notify-success').className);
    chk('a pool reference was issued',
      /Reference: /.test((edoc.getElementById('notify-ref') || {}).textContent || ''),
      (edoc.getElementById('notify-ref') || {}).textContent);

    /* Values as a visitor typed them are the values the receiver reads. */
    const fromDom = ew.buildTerminalBody('notify', {
      name: 'Ben Dimaano', phone: '0928 555 0134',
      email: 'ben@example.com', interest: 'Term 2: Digital Illustration', website: ''
    });
    chk('DOM-entered values are the ones sent',
      fromDom.full_name === 'Ben Dimaano' && fromDom.email === 'ben@example.com'
        && fromDom.phone === '0928 555 0134'
        && fromDom.program === 'Term 2: Digital Illustration', fromDom);
  } else {
    chk('the waitlist pool form renders in a term journey', false, 'no #notify-form after showTerm(2)');
  }

  /* 6b · the enrollment form: the server owns the copy, so the browser must be
     silent here. Nothing new arrives at the sink, and the confirmation paints. */
  ew.fetch = realFetch;
  ew.showEnroll();
  await wait(150);
  const form = edoc.getElementById('enroll-form');
  chk('the enrollment screen rendered', Boolean(form));

  if (form) {
    const set = (id, value) => { const el = edoc.getElementById(id); if (el) el.value = value; };
    set('f-name', 'Carla Reyes');
    set('f-grade', 'Grade 8');
    set('f-mode', 'Online');
    set('f-parent-name', 'Nina Reyes');
    set('f-email', 'nina@example.com');
    set('f-phone', '0917 000 1122');
    set('f-notes', 'Prefers Saturdays');
    const consent = edoc.getElementById('enroll-consent');
    if (consent) consent.checked = true;

    const sinkBefore = e2eSink.status();
    const startedAt = Date.now();
    form.dispatchEvent(new ew.Event('submit', { bubbles: true, cancelable: true }));
    let paintedAt = 0;
    for (let k = 0; k < 80 && !paintedAt; k += 1) {
      await wait(25);
      if (form.style.display === 'none') paintedAt = Date.now() - startedAt;
    }

    chk('the enrollment form sends nothing to the receiver from the browser',
      e2eSink.status() === sinkBefore, e2eSink.status() - sinkBefore);
    chk('the enrollment confirmation still appears', paintedAt > 0 && paintedAt < 1500, paintedAt);
    chk('the student name reached the on-screen receipt',
      ((edoc.getElementById('rc-student') || {}).textContent || '') === 'Carla Reyes',
      (edoc.getElementById('rc-student') || {}).textContent);
  } else {
    chk('the enrollment screen rendered', false, 'no #enroll-form after showEnroll()');
  }

  /* 6c · and when the receiver does answer, the pool row is complete. */
  ew.showTerm(4);
  await wait(200);
  const pool2 = edoc.getElementById('notify-form');
  chk('a second term journey renders its own pool form', Boolean(pool2));
  if (pool2) {
    const put2 = (id, value) => { const el = edoc.getElementById(id); if (el) el.value = value; };
    put2('notify-name', 'Ines Ramos');
    put2('notify-phone', '0939 444 7788');
    put2('notify-email', 'ines@example.com');
    pool2.dispatchEvent(new ew.Event('submit', { bubbles: true, cancelable: true }));
    await wait(300);
    chk('a reachable receiver does get the pool row', e2eSink.status() >= 1, e2eSink.status());
    if (e2eSink.status()) {
      const row = e2eSink.last();
      chk('the pool row is labelled a waitlist', row.json.form === 'waitlist-pool', row.json.form);
      chk('the pool row carries the student', row.json.full_name === 'Ines Ramos', row.json.full_name);
      chk('no x-terminal-key on the wire', !('x-terminal-key' in row.headers), Object.keys(row.headers));
      chk('no honeypot value in the row', !('website' in row.json));
    }
  }

  e2e.window.close();
  bareDom.window.close();
  await e2eSink.close();
  await sink.close();
  win.close();

  /* ══════════════════════════════════════════════════════════════════════ */
  console.log('\n═══ ' + pass + ' passed, ' + fail + ' failed ═══');
  if (fail) process.exit(1);
})().catch((error) => {
  console.error('\nterminalsim crashed:', error);
  process.exit(1);
});
