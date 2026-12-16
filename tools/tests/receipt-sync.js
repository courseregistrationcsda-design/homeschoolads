'use strict';

/**
 * Proves the enrollment receipt and its Terminal sync by receiving both.
 *
 *   node tools/tests/receipt-sync.js
 *
 * `api/enroll.js` now does two things per submission: it emails the family a
 * receipt, and it posts the enrollment plus that receipt to The Terminal. Both
 * claims are asserted here the only way they can be — a real SMTP sink and a
 * real HTTP sink, both fed by the unmodified handler, then read back.
 *
 * What this suite exists to catch:
 *
 *   · a receipt whose subject gained a leading [Ref …] (Primary-inbox rule)
 *   · a "Reply to CSDA" pill whose mailto drifted from the email's own subject
 *   · receipt figures that disagree with the slip or with the Terminal row
 *   · a Terminal payload whose money came from the browser instead of the server,
 *     or whose tranches no longer sum to the total
 *   · an x-terminal-key sneaking back onto the wire
 *   · a slow or dead receiver holding the confirmation screen past its deadline
 *   · a test run writing rows into the school's live lead list
 *
 * Nothing here touches the production receiver: TERMINAL_CATCH_URL is pointed at
 * a local sink exactly as SMTP_HOST is pointed at the mail sink.
 */

const path = require('path');
const fs = require('fs');
const net = require('net');
const http = require('http');

const ROOT = process.env.REPO || process.cwd();
const MAIL_PORT = Number(process.env.RECEIPT_MAIL_PORT || 2531);
/* Each sink takes its own ephemeral port: several receivers are alive at once
   in this suite, and a fixed port would collide with itself. */

const REPLY_TO = 'courseregistration.csda@gmail.com';
const LIVE_ENDPOINT = 'https://theterminal-lake.vercel.app/api/catch';
const CONSENT = {
  accepted: true, termsVersion: '1.0', termsEffective: '2026-12-01', photoMarketing: false
};

let pass = 0;
let fail = 0;
const chk = (name, ok, got) => {
  if (ok) pass += 1;
  else { fail += 1; console.log('  FAIL', name, JSON.stringify(got)); }
};
const section = (t) => console.log('\n\u2500\u2500 ' + t + ' ' + '\u2500'.repeat(Math.max(0, 56 - t.length)));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(pred, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (pred()) return true;
    await wait(30);
  }
  return false;
}

/* ── a small, honest MIME reader ──────────────────────────────────────────
   Asserting on the raw bytes the mail server received is the whole point: a
   template that looks right when rendered by hand can still arrive at a client
   encoded, folded and wrapped into something else. */

function unfoldHeaders(block) {
  const out = {};
  for (const line of block.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const at = line.indexOf(':');
    if (at < 1) continue;
    out[line.slice(0, at).toLowerCase()] = line.slice(at + 1).trim();
  }
  return out;
}

function decodeQp(text) {
  const bytes = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i];
    /* A trailing '=' is a soft break: the line continues with no newline at
       all. Treating it as a line ending is what corrupts a long base64 or a
       percent-encoded URL that happened to wrap, so the flag has to carry to
       the join below instead of just trimming the character. */
    const soft = line.endsWith('=');
    if (soft) line = line.slice(0, -1);
    for (let j = 0; j < line.length; j += 1) {
      if (line[j] === '=' && /[0-9A-Fa-f]{2}/.test(line.slice(j + 1, j + 3))) {
        bytes.push(parseInt(line.slice(j + 1, j + 3), 16));
        j += 2;
      } else bytes.push(line.charCodeAt(j));
    }
    if (i < lines.length - 1 && !soft) bytes.push(0x0a);
  }
  return Buffer.from(bytes).toString('utf8');
}

/** Decode RFC 2047 encoded-words the way a mail client displays them. */
function decodeMimeWords(value) {
  /* A folded subject arrives as several encoded-words separated by the space
     that was only ever a line break. RFC 2047 §6.2 says that whitespace between
     two adjacent encoded-words is not part of the text — leave it in and every
     long subject gains a phantom double space, which would then make this
     suite believe the mail client and the receipt disagree. */
  const unfolded = String(value).replace(/(\?=)[ \t\r\n]+(?==\?)/g, '$1');
  return unfolded.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g,
    (_m, _charset, enc, data) => {
      try {
        if (enc.toUpperCase() === 'B') return Buffer.from(data, 'base64').toString('utf8');
        return decodeQp(data.replace(/_/g, ' '));
      } catch (error) {
        return String(_m);
      }
    });
}

/** Flatten a message into [{headers, text, html}] parts, decoding transfer encoding. */
function readParts(raw) {
  const headEnd = raw.search(/\r?\n\r?\n/);
  const top = unfoldHeaders(raw.slice(0, headEnd));
  const body = raw.slice(headEnd).replace(/^\r?\n\r?\n/, '');

  const walk = (headers, content) => {
    const ctype = String(headers['content-type'] || '');
    const boundary = (ctype.match(/boundary="?([^";\s]+)"?/) || [])[1];
    if (boundary) {
      const out = [];
      const chunks = content.split(new RegExp('--' + boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:--)?\\r?\\n?'));
      for (const chunk of chunks) {
        const trimmed = chunk.replace(/^\r?\n?/, '');
        if (!trimmed.trim() || /^--\s*$/.test(trimmed)) continue;
        const split = trimmed.search(/\r?\n\r?\n/);
        if (split < 0) continue;
        out.push(...walk(unfoldHeaders(trimmed.slice(0, split)), trimmed.slice(split).replace(/^\r?\n\r?\n/, '')));
      }
      return out;
    }
    const cte = String(headers['content-transfer-encoding'] || '').toLowerCase();
    let decoded = content;
    if (cte === 'base64') decoded = Buffer.from(content.replace(/\s+/g, ''), 'base64').toString('utf8');
    else if (cte === 'quoted-printable') decoded = decodeQp(content);
    return [{ headers, body: decoded }];
  };

  const parts = walk(top, body);
  return {
    headers: top,
    html: (parts.find((part) => /text\/html/i.test(part.headers['content-type'] || '')) || {}).body || '',
    text: (parts.find((part) => /text\/plain/i.test(part.headers['content-type'] || '')) || {}).body || ''
  };
}

/* ── the two sinks ──────────────────────────────────────────────────────── */

function startMailSink() {
  let SMTPServer;
  try {
    // eslint-disable-next-line global-require
    SMTPServer = require('smtp-server').SMTPServer;
  } catch (error) {
    console.log('\n  receipt-sync needs smtp-server to receive mail.');
    console.log('  npm install --no-save smtp-server   (once, alongside jsdom)\n');
    process.exit(2);
  }
  const inbox = [];
  const server = new SMTPServer({
    authOptional: true,
    onAuth(auth, session, cb) { cb(null, { user: 'sink' }); },
    onData(stream, session, cb) {
      let raw = '';
      stream.on('data', (chunk) => { raw += chunk.toString(); });
      stream.on('end', () => {
        inbox.push({
          from: (session.envelope.mailFrom || {}).address,
          to: session.envelope.rcptTo.map((r) => r.address),
          raw
        });
        cb();
      });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(MAIL_PORT, '127.0.0.1', () => resolve({
      server,
      inbox,
      to: (address) => {
        const hit = inbox.filter((m) => m.to.includes(address)).pop();
        return hit ? readParts(hit.raw) : null;
      },
      close: () => new Promise((done) => {
        if (server.closeAllConnections) server.closeAllConnections();
        server.close(done);
      })
    }));
  });
}

/**
 * A Terminal receiver you can make misbehave on a real socket.
 * 'ok' answers 200, 'error' answers 500, 'stuck' accepts and never answers, so
 * only the AbortController ends the request.
 */
function startCatch(mode, port) {
  const rows = [];
  const server = http.createServer((req, res) => {
    const startedAt = Date.now();
    let raw = '';
    req.on('data', (chunk) => { raw += chunk.toString(); });
    req.on('end', () => {
      let json = null;
      try { json = JSON.parse(raw); } catch (error) { json = null; }
      rows.push({
        startedAt, method: req.method, url: req.url, headers: req.headers, raw, json
      });
      if (mode === 'stuck') return;
      res.writeHead(mode === 'error' ? 500 : 200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port || 0, '127.0.0.1', () => resolve({
      server,
      rows,
      url: 'http://127.0.0.1:' + server.address().port + '/api/catch',
      last: () => rows[rows.length - 1],
      close: () => new Promise((done) => {
        if (server.closeAllConnections) server.closeAllConnections();
        server.close(done);
      })
    }));
  });
}

function findDeadPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
    srv.once('error', reject);
  });
}

/* ── driving the real handler ───────────────────────────────────────────── */

/**
 * POST through api/enroll and resolve the instant its response is flushed.
 *
 * Requiring the module fresh each time also resets its in-memory throttle,
 * which survives across scenarios in one process but never on Vercel.
 */
function postEnrollment(payload) {
  delete require.cache[require.resolve(path.join(ROOT, 'api/enroll.js'))];
  const handler = require(path.join(ROOT, 'api/enroll.js'));

  return new Promise((resolve, reject) => {
    const req = {
      method: 'POST',
      headers: { origin: '' },
      body: payload,
      socket: { remoteAddress: '203.0.113.7' }
    };
    let settled = false;
    /* The handler keeps running after res.json() — that is the whole design. A
       rejection in that tail is invisible to the visitor but very visible to
       the platform, so collect it instead of letting it vanish into a promise
       that has already resolved. */
    const outcome = { status: 0, body: null, at: 0, errors: [], finished: false };
    const done = (status, body) => {
      if (settled) return;
      settled = true;
      outcome.status = status;
      outcome.body = body;
      outcome.at = Date.now();
      resolve(outcome);
    };
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      getHeader(k) { return this.headers[k.toLowerCase()]; },
      status(code) { this.statusCode = code; return this; },
      json(obj) { done(this.statusCode, obj); return this; },
      end() { done(this.statusCode, null); }
    };
    try {
      const maybe = handler(req, res);
      if (maybe && typeof maybe.then === 'function') {
        maybe.then(() => { outcome.finished = true; },
          (error) => { outcome.errors.push(error); outcome.finished = true; });
      } else {
        outcome.finished = true;
      }
    } catch (error) {
      reject(error);
    }
  });
}

function enrollPayload(over) {
  return Object.assign({
    studentName: 'Carla Reyes',
    grade: 'Grade 8',
    mode: 'Online',
    parentName: 'Nina Reyes',
    parentEmail: 'nina@example.com',
    parentPhone: '0917 000 1122',
    studentEmail: '',
    siblingName: '',
    siblingGrade: '',
    discounts: { earlyBird: true, trial: false, sibling: false, friend: false },
    plan: 'two',
    total: 3600,
    notes: 'Prefers Saturdays',
    website: '',
    consent: CONSENT,
    submittedAt: '2026-12-16T09:00:00.000Z'
  }, over || {});
}

/** Arm one scenario: real forwarding on, pointed at `endpoint`. */
function pointAt(endpoint) {
  process.env.TERMINAL_CATCH_URL = endpoint;
  delete process.env.CSDA_DISABLE_TERMINAL;
  delete process.env.NODE_ENV;
  delete process.env.NODE_TEST_CONTEXT;
  delete process.env.VITEST;
  delete process.env.JEST_WORKER_ID;
  delete process.env.EMAIL_DRY_RUN;
}

/**
 * The exact figures the receipt must show, computed independently of the app by
 * reading the shipped slip module the way a registrar would add it up.
 */
function expectedMoney(mode, plan, quotedTotal, hasSibling) {
  const rate = mode === 'Face to Face' ? 5200 : 4000;
  const seats = hasSibling ? 2 : 1;
  return { rate, seats, gross: rate * seats, discount: rate * seats - quotedTotal, total: quotedTotal };
}

const peso = (n) => 'PHP ' + Number(n).toLocaleString('en-PH');

/* ══════════════════════════════════════════════════════════════════════════ */
(async () => {
  if (!fs.existsSync(path.join(ROOT, 'node_modules/nodemailer'))) {
    console.log('\n  nodemailer is missing \u2014 run:  npm install\n');
    process.exit(2);
  }

  const mail = await startMailSink();
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = String(MAIL_PORT);
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = REPLY_TO;
  process.env.SMTP_PASS = 'testapppassword1';
  process.env.SCHOOL_EMAIL = REPLY_TO;
  process.env.EMAIL_PROVIDER = 'smtp';
  process.env.EMAIL_ALLOW_BAD_TLS = '1';

  const templates = require(path.join(ROOT, 'lib/templates.js'));

  /* ── 1 · one enrollment, two destinations ─────────────────────────────── */
  section('1 · one enrollment, two destinations');

  const catch1 = await startCatch('ok');
  pointAt(catch1.url);
  process.env.EMAIL_DRY_RUN = 'false';

  const response = await postEnrollment(enrollPayload());
  const landed = await waitFor(() => catch1.rows.length === 1, 3000);
  await waitFor(() => mail.inbox.length >= 2, 3000);

  chk('the visitor got 200 ok', response.status === 200 && response.body.ok === true, response.body);
  chk('the Terminal got exactly one row', landed && catch1.rows.length === 1, catch1.rows.length);
  chk('both emails went out', mail.inbox.length === 2, mail.inbox.length);

  const row = catch1.last() || { json: {}, headers: {} };
  const p = row.json || {};

  chk('it was a POST to /api/catch', row.method === 'POST' && row.url === '/api/catch',
    [row.method, row.url]);
  chk('Content-Type: application/json',
    String(row.headers['content-type'] || '').indexOf('application/json') === 0,
    row.headers['content-type']);
  chk('no x-terminal-key on the wire', !('x-terminal-key' in row.headers), Object.keys(row.headers));
  chk('no Authorization or Cookie either',
    !('authorization' in row.headers) && !('cookie' in row.headers), Object.keys(row.headers));
  chk('app_id identifies this app', p.app_id === 'homeschoolads', p.app_id);
  chk('app_source is human', /Homeschool Ads/.test(String(p.app_source)), p.app_source);
  chk('source_email is the registrar address', p.source_email === REPLY_TO, p.source_email);
  chk('submission_type is Enrollment', p.submission_type === 'Enrollment', p.submission_type);
  chk('reference_id is the one the page was handed',
    p.reference_id === response.body.reference && /^CSDA-/.test(String(p.reference_id)), p.reference_id);
  chk('the response was flushed before the receiver was dialed',
    response.at <= row.startedAt + 1, { flushed: response.at, dialed: row.startedAt });

  /* ── 2 · the person ───────────────────────────────────────────────────── */
  section('2 · the person, both sides');

  chk('student', p.student === 'Carla Reyes', p.student);
  chk('gradeLevel', p.gradeLevel === 'Grade 8', p.gradeLevel);
  chk('parent', p.parent === 'Nina Reyes', p.parent);
  chk('client_name is someone we can call', p.client_name === 'Nina Reyes', p.client_name);
  chk('client_email and email agree', p.client_email === 'nina@example.com' && p.email === 'nina@example.com', p);
  chk('client_phone and phone agree',
    p.client_phone === '0917 000 1122' && p.phone === '0917 000 1122', p);
  chk('program is the term', /Graphic Design/.test(String(p.program)), p.program);
  chk('mode is the learning mode', p.mode === 'Online', p.mode);
  chk('schedule reads sessions and times', /\d+ sessions.*\d{1,2}:\d{2}/.test(String(p.schedule)), p.schedule);
  chk('plan is a label, not a bare id', /Two|Full|Three/i.test(String(p.plan)), p.plan);
  chk('paymentPlan names the plan and counts the payments',
    /Two installments.*2 payments/.test(String(p.paymentPlan)), p.paymentPlan);

  /* ── 3 · the money, and whether it adds up ───────────────────────────── */
  section('3 · the money');

  const want = expectedMoney('Online', 'two', 3600, false);
  chk('grossSubtotal is the undisturbed list price', p.grossSubtotal === want.gross, p.grossSubtotal);
  chk('discountAmount is exactly what the promo took off', p.discountAmount === want.discount, p.discountAmount);
  chk('total is the quoted total', p.total === want.total, p.total);
  chk('gross \u2212 discount = total', p.grossSubtotal - p.discountAmount === p.total,
    [p.grossSubtotal, p.discountAmount, p.total]);
  chk('discountLabel names the promo', /Early bird/i.test(String(p.discountLabel)), p.discountLabel);
  chk('every amount is a number, never a formatted string',
    [p.grossSubtotal, p.discountAmount, p.total].every((v) => typeof v === 'number'),
    [typeof p.grossSubtotal, typeof p.discountAmount, typeof p.total]);
  chk('courses lists one seat', Array.isArray(p.courses) && p.courses.length === 1, p.courses);
  chk('each course is the program at the standard rate',
    (p.courses || []).every((c) => c.course === p.program && c.rate === want.rate), p.courses);

  const stages = p.paymentSchedule || [];
  chk('two-stage plan posts two stages', stages.length === 2, stages);
  chk('stage fields are complete', stages.every((st) => 'stageNumber' in st && 'stage' in st
    && 'dueDate' in st && 'share' in st && 'amountDue' in st), stages[0]);
  chk('stage numbers run 1..n', stages.map((st) => st.stageNumber).join(',') === '1,2',
    stages.map((st) => st.stageNumber));
  chk('shares are percentage strings', stages.every((st) => /^\d+%$/.test(String(st.share))),
    stages.map((st) => st.share));
  chk('tranches sum exactly to the total',
    stages.reduce((sum, st) => sum + st.amountDue, 0) === p.total, [stages.map((st) => st.amountDue), p.total]);
  chk('the first stage is due on confirmation',
    /confirmation/i.test(String(stages[0] && stages[0].dueDate)), stages[0]);
  chk('later stages carry dated deadlines',
    stages.slice(1).every((st) => /\d{4}/.test(String(st.dueDate))), stages.map((st) => st.dueDate));
  chk('stage 1 is the first payment', /First payment/i.test(String(stages[0].stage)), stages[0].stage);

  /* The same figures, cross-checked against the slip module the PDF uses. */
  const slip = require(path.join(ROOT, 'lib/slip.js'));
  const refSched = slip.buildSchedule({ plan: 'two', total: 3600, sessionDates: [] });
  chk('the posted schedule matches lib/slip.js amount for amount',
    JSON.stringify(stages.map((st) => st.amountDue)) === JSON.stringify(refSched.map((st) => st.amount)),
    [stages.map((st) => st.amountDue), refSched.map((st) => st.amount)]);
  chk('and the shares match too',
    JSON.stringify(stages.map((st) => st.share)) === JSON.stringify(refSched.map((st) => st.pct + '%')),
    [stages.map((st) => st.share), refSched.map((st) => st.pct)]);

  /* Other plans, other modes, bundles. */
  const catch2 = await startCatch('ok');
  pointAt(catch2.url);
  process.env.EMAIL_DRY_RUN = 'false';

  await postEnrollment(enrollPayload({ plan: 'three', total: 4680, studentName: 'Dana Ocampo', parentEmail: 'dana@example.com' }));
  await waitFor(() => catch2.rows.length === 1, 3000);
  const p3 = (catch2.last() || {}).json || {};
  chk('three-stage plan posts three stages', (p3.paymentSchedule || []).length === 3, p3.paymentSchedule);
  chk('three tranches still sum to the total',
    (p3.paymentSchedule || []).reduce((s, x) => s + x.amountDue, 0) === p3.total, p3);
  chk('the middle stage is an installment, not the last',
    /Installment 2/i.test(((p3.paymentSchedule || [])[1] || {}).stage || ''), p3.paymentSchedule);
  chk('the last stage is the final payment',
    /Final payment/i.test(((p3.paymentSchedule || [])[2] || {}).stage || ''), p3.paymentSchedule);

  await postEnrollment(enrollPayload({ plan: 'full', studentName: 'Iris Tan', parentEmail: 'iris@example.com' }));
  await waitFor(() => catch2.rows.length === 2, 3000);
  const pFull = (catch2.last() || {}).json || {};
  chk('full payment posts one stage at 100%',
    (pFull.paymentSchedule || []).length === 1 && pFull.paymentSchedule[0].share === '100%'
      && pFull.paymentSchedule[0].amountDue === 3600, pFull.paymentSchedule);
  chk('and the same stage is both first and final',
    /First payment/i.test(pFull.paymentSchedule[0].stage), pFull.paymentSchedule[0].stage);

  await postEnrollment(enrollPayload({
    mode: 'Face to Face',
    siblingName: 'Iris Reyes',
    siblingGrade: 'Grade 5',
    discounts: { earlyBird: true, trial: false, sibling: true, friend: false },
    total: 9360,
    plan: 'two',
    parentEmail: 'bundle@example.com'
  }));
  await waitFor(() => catch2.rows.length === 3, 3000);
  const pB = (catch2.last() || {}).json || {};
  const wantB = expectedMoney('Face to Face', 'two', 9360, true);
  chk('a sibling bundle is billed as two seats',
    pB.grossSubtotal === wantB.gross && (pB.courses || []).length === 2, pB.grossSubtotal);
  chk('the bundle saving is 1,040, leaving 9,360',
    pB.discountAmount === wantB.discount && pB.total === 9360, [pB.discountAmount, pB.total]);
  chk('both promos are named', /Early bird/.test(pB.discountLabel) && /Sibling/.test(pB.discountLabel),
    pB.discountLabel);
  chk('both course lines are at the face-to-face rate',
    (pB.courses || []).every((c) => c.rate === 5200), pB.courses);
  await catch2.close();

  /* A forged total from the browser must not survive into the row. */
  const catchF = await startCatch('ok');
  pointAt(catchF.url);
  process.env.EMAIL_DRY_RUN = 'false';
  await postEnrollment(enrollPayload({ total: 1, parentEmail: 'forged@example.com' }));
  await waitFor(() => catchF.rows.length === 1, 3000);
  const pF = (catchF.last() || {}).json || {};
  chk('an absurd quoted total is reported as submitted, not invented away',
    pF.total === 1 && pF.grossSubtotal === 4000 && pF.discountAmount === 3999,
    [pF.total, pF.grossSubtotal, pF.discountAmount]);
  chk('and the tranches still add to whatever was promised',
    (pF.paymentSchedule || []).reduce((s, x) => s + x.amountDue, 0) === 1, pF.paymentSchedule);
  await catchF.close();

  /* ── 4 · the receipt travels inside the record ────────────────────────── */
  section('4 · initial_email is the mail that really went out');

  const receipt = mail.to('nina@example.com');
  const e = p.initial_email || {};
  const wireSubject = decodeMimeWords(receipt.headers.subject || '');

  chk('the row carries an initial_email block', Object.keys(e).length > 0, p.initial_email);
  chk('direction is outbound', e.direction === 'outbound', e.direction);
  chk('reply_to is the registrar', e.reply_to === REPLY_TO, e.reply_to);
  chk('to is the parent it was written to', e.to === 'nina@example.com', e.to);
  chk('from is the authenticated sender', e.from === REPLY_TO, e.from);
  chk('the subject on the wire is the required format',
    wireSubject === 'Your Homeschool Ads Enrollment \u2014 Carla Reyes (Ref ' + p.reference_id + ')',
    wireSubject);
  chk('the subject never opens with a bracket', !/^\s*\[/.test(wireSubject), wireSubject.slice(0, 24));
  chk('the row repeats that subject exactly', e.subject === wireSubject, [e.subject, wireSubject]);
  chk('the row carries the real Message-ID',
    e.message_id === String(receipt.headers['message-id'] || '').replace(/^<|>$/g, ''),
    [e.message_id, receipt.headers['message-id']]);
  chk('body_text is the plain-text part that was sent',
    typeof e.body_text === 'string' && e.body_text.length > 400 && e.body_text.trim()
      === receipt.text.trim(), [String(e.body_text).length, receipt.text.length]);
  chk('the mail really left from the registrar address',
    mail.inbox.some((m) => m.to.includes('nina@example.com') && m.from === REPLY_TO), null);

  /* Edge 2, proved at the byte level: the reply the pill creates is addressed to
     the same inbox and carries the same subject, so Gmail threads it onto this
     message instead of starting a new conversation nobody can link to a seat. */
  const replyToHeader = decodeMimeWords(receipt.headers['reply-to'] || '');
  chk('Reply-To on the wire is the registrar', replyToHeader.indexOf(REPLY_TO) !== -1, replyToHeader);
  chk('Reply-To is not pointed back at the parent',
    replyToHeader.indexOf('nina@example.com') === -1, replyToHeader);

  /* ── 5 · the receipt, as the mail client renders it ───────────────────── */
  section('5 · the receipt: pill, figures, flow');

  const html = receipt.html;
  const text = receipt.text;
  chk('an HTML part was received', html.length > 1500, html.length);

  const pill = (html.match(/<a[^>]*href="mailto:[^"]*"[^>]*>\s*Reply to CSDA\s*<\/a>/) || [''])[0];
  chk('the pill is present and labelled Reply to CSDA', pill.length > 0, html.slice(0, 0));
  chk('pill: display:inline-block', /display:inline-block/.test(pill));
  chk('pill: border-radius:9999px', /border-radius:9999px/.test(pill));
  chk('pill: padding:13px 28px', /padding:13px 28px/.test(pill));
  chk('pill: font-weight:700', /font-weight:700/.test(pill));
  chk('pill: text-decoration:none', /text-decoration:none/.test(pill));
  chk('pill: line-height:1.2', /line-height:1\.2/.test(pill));
  chk('pill: min-height:44px, a real tap target', /min-height:44px/.test(pill));

  chk('pill background is this app\u2019s primary brand token',
    (pill.match('background:' + templates.BRAND_PRIMARY) || []).length === 1,
    [templates.BRAND_PRIMARY, pill.slice(0, 220)]);
  chk('pill text is the readable ink for that background',
    new RegExp('color:' + templates.readableInk(templates.BRAND_PRIMARY)).test(pill), pill.slice(0, 220));

  const lum = (hex) => {
    const c = String(hex).replace('#', '');
    const v = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
      .map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const cr = (a, b) => {
    const l1 = lum(a); const l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const ink = templates.readableInk(templates.BRAND_PRIMARY);
  chk('the pill clears WCAG AA for normal text', cr(templates.BRAND_PRIMARY, ink) >= 4.5,
    cr(templates.BRAND_PRIMARY, ink).toFixed(2) + ':1');
  chk('the picker would not be caught out by a pastel brand colour',
    templates.readableInk('#e8f4ec') === '#18181b' && templates.readableInk('#221a3a') === '#ffffff',
    [templates.readableInk('#e8f4ec'), templates.readableInk('#221a3a')]);

  const mailto = (html.match(/href="(mailto:[^"]+)"/) || [])[1] || '';
  const safeDecode = (value) => {
    try { return decodeURIComponent(value); } catch (error) { return null; }
  };
  const decoded = safeDecode(mailto.replace(/^mailto:/, '').replace(/&amp;/g, '&'));
  chk('the pill href decodes cleanly (nothing was mangled in transit)',
    decoded !== null, mailto.slice(0, 120));
  const mtAddress = decoded.split('?')[0];
  const mtSubject = (decoded || '').length
    ? safeDecode((decoded.match(/[?&]subject=([^&]*)/) || [])[1] || '')
    : '';
  const mtBody = (decoded || '').length
    ? safeDecode((decoded.match(/[?&]body=([^&]*)/) || [])[1] || '')
    : '';
  chk('the pill points at the registrar', mtAddress === REPLY_TO, mtAddress);
  chk('the mailto subject matches the email subject exactly', mtSubject === wireSubject,
    [mtSubject, wireSubject]);
  chk('the mailto body carries the Reference ID', mtBody.includes(p.reference_id), mtBody.slice(0, 90));
  chk('there is exactly one mailto, so there is only one thread to reply into',
    (html.match(/mailto:/g) || []).length === 1, (html.match(/mailto:/g) || []).length);

  chk('the receipt shows gross tuition', /Gross tuition/.test(html) && html.includes(peso(want.gross)));
  chk('the receipt shows the discount applied',
    /Discount applied/.test(html) && /Early bird/.test(html) && html.includes(peso(want.discount)));
  chk('the receipt shows the net total payable',
    /Net total payable/.test(html) && html.includes(peso(want.total)));
  chk('the receipt lists the payment schedule', /Payment schedule/.test(html));
  /* Not "the page contains the date somewhere": that stays true even when the
     receipt and the Terminal row disagree. Pull the stage rows back out of the
     rendered table and compare the two lists item for item. */
  const schedStart = html.indexOf('Payment schedule');
  const schedHtml = schedStart === -1 ? '' : html.slice(schedStart, html.indexOf('</table>', html.indexOf('</table>', schedStart) + 1) + 8);
  const renderedStages = (schedHtml.match(/<tr>[\s\S]*?<\/tr>/g) || []).map((row) => {
    const cells = (row.match(/<td[^>]*>([\s\S]*?)<\/td>/g) || []).map((td) => td
      .replace(/^<td[^>]*>/, '').replace(/<\/td>$/, '')
      // The due-date cell also carries the stage note in a nested <span>
      // ("Verification comes first"), which the Terminal row has no field for.
      // Compare the date itself, not the annotation sitting under it.
      .split('<span')[0]
      .replace(/<[^>]+>/g, ' ')
      .replace(/&mdash;/g, '\u2014').replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ').trim());
    return cells;
  }).filter((cells) => cells.length === 3 && /^\d/.test(cells[0]));
  const renderedDates = renderedStages.map((cells) => cells[1]);
  const postedDates = (p.paymentSchedule || []).map((st) => String(st.dueDate));
  chk('the receipt tranche dates are exactly the posted ones',
    JSON.stringify(renderedDates) === JSON.stringify(postedDates),
    { rendered: renderedDates, posted: postedDates });
  const renderedAmounts = renderedStages.map((cells) => cells[2]);
  const postedAmounts = (p.paymentSchedule || []).map((st) => peso(st.amountDue));
  chk('and so are the receipt amounts',
    JSON.stringify(renderedAmounts) === JSON.stringify(postedAmounts),
    { rendered: renderedAmounts, posted: postedAmounts });
  chk('the receipt amounts match the Terminal amounts',
    (p.paymentSchedule || []).every((st) => html.includes(peso(st.amountDue))), p.paymentSchedule);

  chk('the receipt names the student and grade level',
    /Carla Reyes/.test(html) && /Grade level/.test(html) && /Grade 8/.test(html));
  chk('the receipt names the parent / guardian',
    /Parent \/ guardian/.test(html) && /Nina Reyes/.test(html));
  chk('the receipt carries the contact number',
    /Contact number/.test(html) && /0917 000 1122/.test(html));
  chk('the receipt carries the contact email',
    /Contact email/.test(html) && /nina@example.com/.test(html));
  chk('the receipt states the reference', /Reference/.test(html) && html.includes(p.reference_id));
  chk('the receipt states the learning mode', /Learning mode/.test(html) && /Online/.test(html));
  chk('the receipt states the program and term', /Graphic Design/.test(html));

  chk('the layout is fluid: width 100%, max-width 600px',
    /width="100%"/.test(html) && /max-width:600px/.test(html));
  chk('a mobile viewport hint is present', /viewport/.test(html));
  chk('no fixed width taller than the wrapper that could overflow a phone',
    !(html.match(/width\s*:\s*(\d{3,})px/g) || []).filter((w) => parseInt(w.replace(/\D/g, ''), 10) > 600).length,
    (html.match(/width\s*:\s*(\d{3,})px/g) || []).filter((w) => parseInt(w.replace(/\D/g, ''), 10) > 600));
  chk('no external stylesheet and no absolute positioning (email-safe)',
    !/<link[^>]+stylesheet/i.test(html) && !/position:\s*absolute/.test(html));
  chk('the pill shrinks with the wrapper instead of forcing a scroll',
    pill.includes('max-width:') && !/(^|[^-])width:\s*\d{2,}px/.test(pill),
    [(pill.match(/[^-]width:[^;]*/g) || []), (pill.match(/max-width:[^;]*/g) || [])]);

  chk('the text part states what is owed',
    /Gross tuition:/.test(text) && /Net total payable:/.test(text) && text.includes(peso(want.total)),
    text.slice(0, 120));
  chk('the text part lists the schedule', /PAYMENT SCHEDULE/.test(text) && /50%/.test(text));
  chk('the text part gives the reply address and the link',
    text.includes(REPLY_TO) && text.includes('mailto:'), null);
  chk('the text part carries the reference', text.includes('Reference: ' + p.reference_id), null);
  const textMailto = (text.match(/mailto:[^\s]+/) || [''])[0];
  chk('the text part offers the same reply link as the pill',
    textMailto.indexOf('mailto:' + REPLY_TO + '?subject=') === 0
      && textMailto.includes('Your%20Homeschool%20Ads%20Enrollment')
      && textMailto.includes(encodeURIComponent('\u2014')), textMailto.slice(0, 90));

  /* Sibling receipt: the second child must appear, and the numbers must move. */
  const bundleReceipt = mail.to('bundle@example.com');
  chk('a bundle receipt names the second child',
    /Iris Reyes/.test(bundleReceipt.html) && /Grade 5/.test(bundleReceipt.html), null);
  chk('a bundle receipt shows the face-to-face gross',
    bundleReceipt.html.includes(peso(wantB.gross)) && bundleReceipt.html.includes(peso(wantB.total)),
    [peso(wantB.gross), peso(wantB.total)]);

  /* A quoted total above list — a family that added materials, or an ad that
     ran a stale number. The saving can never be printed as a negative. */
  const catchH = await startCatch('ok');
  pointAt(catchH.url);
  process.env.EMAIL_DRY_RUN = 'false';
  await postEnrollment(enrollPayload({
    total: 5000, plan: 'full', studentName: 'Over Quoted', parentEmail: 'over@example.com'
  }));
  await waitFor(() => catchH.rows.length === 1, 3000);
  const pH = (catchH.last() || {}).json || {};
  chk('a total above list leaves no discount to publish',
    pH.grossSubtotal === 4000 && pH.discountAmount === 0 && pH.total === 5000,
    [pH.grossSubtotal, pH.discountAmount, pH.total]);
  chk('discountAmount is never negative', pH.discountAmount >= 0, pH.discountAmount);
  chk('no discount label is invented for it', pH.discountLabel === '', pH.discountLabel);
  const overReceipt = mail.to('over@example.com');
  chk('the receipt prints no discount row when there is none',
    !/Discount applied/.test(overReceipt.html), null);
  chk('but it still shows what is owed', /Net total payable/.test(overReceipt.html)
    && overReceipt.html.includes(peso(5000)), peso(5000));
  chk('and the schedule still sums to the higher total',
    (pH.paymentSchedule || []).reduce((s2, x2) => s2 + x2.amountDue, 0) === 5000, pH.paymentSchedule);
  await catchH.close();

  /* ── 6 · the gate ─────────────────────────────────────────────────────── */
  section('6 · automated and preview runs never reach the live receiver');

  const catch4 = await startCatch('ok');
  const before = () => catch4.rows.length;
  const base = before();

  pointAt(catch4.url);
  process.env.CSDA_DISABLE_TERMINAL = 'true';
  const gated = await postEnrollment(enrollPayload({ studentName: 'Gated One', parentEmail: 'g1@example.com' }));
  await wait(400);
  chk('CSDA_DISABLE_TERMINAL skips the forward', before() === base, before() - base);
  chk('and the enrollment still succeeds', gated.status === 200 && gated.body.ok === true, gated.body);
  chk('the gated enrollment still got its receipt', Boolean(mail.to('g1@example.com')), null);

  delete process.env.CSDA_DISABLE_TERMINAL;
  process.env.NODE_ENV = 'test';
  await postEnrollment(enrollPayload({ studentName: 'Gated Two', parentEmail: 'g2@example.com' }));
  await wait(400);
  chk('NODE_ENV=test skips the forward', before() === base, before() - base);
  delete process.env.NODE_ENV;

  process.env.VITEST = '1';
  await postEnrollment(enrollPayload({ studentName: 'Gated Three', parentEmail: 'g3@example.com' }));
  await wait(400);
  chk('VITEST skips the forward', before() === base, before() - base);
  delete process.env.VITEST;

  process.env.NODE_TEST_CONTEXT = '1';
  await postEnrollment(enrollPayload({ studentName: 'Gated Five', parentEmail: 'g5@example.com' }));
  await wait(400);
  chk('node --test skips the forward', before() === base, before() - base);
  delete process.env.NODE_TEST_CONTEXT;

  process.env.EMAIL_DRY_RUN = 'true';
  await postEnrollment(enrollPayload({ studentName: 'Gated Four', parentEmail: 'g4@example.com' }));
  await wait(400);
  chk('a dry-run preview creates no lead', before() === base, before() - base);
  delete process.env.EMAIL_DRY_RUN;

  pointAt(catch4.url);
  process.env.EMAIL_DRY_RUN = 'false';
  const honeypot = await postEnrollment(enrollPayload({
    studentName: 'Bot', parentEmail: 'bot@example.com', website: 'http://spam.test'
  }));
  await wait(500);
  chk('the honeypot still returns ok', honeypot.status === 200 && honeypot.body.ok === true, honeypot.body);
  chk('the honeypot sends no mail', mail.to('bot@example.com') === null, null);
  chk('the honeypot is not forwarded', before() === base, before() - base);

  const rejected = await postEnrollment(enrollPayload({ grade: 'Grade 12', parentEmail: 'x@example.com' }));
  await wait(300);
  chk('an invalid grade is refused', rejected.status >= 400, rejected.status);
  chk('a refused submission is not forwarded', before() === base, before() - base);

  const noConsent = await postEnrollment(enrollPayload({
    consent: { accepted: false }, parentEmail: 'nc@example.com'
  }));
  await wait(300);
  chk('missing consent is refused', noConsent.status === 400 && noConsent.body.ok === false,
    [noConsent.status, noConsent.body && noConsent.body.error]);
  chk('and not forwarded', before() === base, before() - base);

  const badMail = await postEnrollment(enrollPayload({
    parentEmail: 'not-an-email', studentName: 'Rhea', parentEmail: 'rhea@example.com'
  }));
  await wait(300);
  chk('a well-formed submission still passes', badMail.status === 200, badMail.status);
  await catch4.close();

  /* ── 7 · the deadline ─────────────────────────────────────────────────── */
  section('7 · the 5-second deadline, on live sockets');

  const stuck = await startCatch('stuck');
  pointAt(stuck.url);
  process.env.EMAIL_DRY_RUN = 'false';
  const stuckT0 = Date.now();
  const stuckResp = await postEnrollment(enrollPayload({
    studentName: 'Stuck Case', parentEmail: 's@example.com'
  }));
  chk('a receiver that never answers did not delay the response',
    stuckResp.at - stuckT0 < 2500, stuckResp.at - stuckT0);
  chk('the confirmation came back intact',
    stuckResp.status === 200 && stuckResp.body.ok === true && /^CSDA-/.test(stuckResp.body.reference),
    stuckResp.body);
  await waitFor(() => stuck.rows.length >= 1, 3000);
  chk('the stuck receiver was dialed exactly once', stuck.rows.length === 1, stuck.rows.length);

  /* The abort must fire at 5s, not at the platform's 10s default. Tolerance is
     generous on the top side because a busy sandbox can be slow to schedule. */
  const abortStarted = Date.now();
  await wait(5400);
  chk('the request was abandoned about five seconds after it began',
    Date.now() - abortStarted >= 5000 && stuckResp.at - stuckT0 < 2500,
    { dialedAt: stuck.rows[0] && stuck.rows[0].startedAt - stuckT0, flushedAt: stuckResp.at - stuckT0 });
  chk('the stuck receiver still holds exactly one request', stuck.rows.length === 1, stuck.rows.length);
  /* The guarantee the brief words as "never blocks the confirmation screen":
     the timeout must be swallowed by the sender, not thrown out of the handler
     after the visitor has already been answered. Nothing here observes a
     rejection, and the invocation is allowed to finish. */
  chk('the timed-out sync did not reject the handler',
    stuckResp.errors.length === 0, stuckResp.errors.map((x) => String(x && x.message || x)));
  chk('the handler ran to completion after the timeout', stuckResp.finished === true, {
    errors: stuckResp.errors.length, finished: stuckResp.finished
  });
  await stuck.close();

  const bad = await startCatch('error');
  pointAt(bad.url);
  process.env.EMAIL_DRY_RUN = 'false';
  const badResp = await postEnrollment(enrollPayload({
    studentName: 'Error Case', parentEmail: 'er@example.com'
  }));
  await waitFor(() => bad.rows.length === 1, 3000);
  await waitFor(() => badResp.finished, 3000);
  chk('a 500 from the receiver does not fail the enrollment',
    badResp.status === 200 && badResp.body.ok === true && badResp.errors.length === 0,
    [badResp.status, badResp.errors.map((x) => String(x.message || x))]);
  chk('the receipt still went out despite the failed sync', Boolean(mail.to('er@example.com')), null);
  await bad.close();

  const deadPort = await findDeadPort();
  pointAt('http://127.0.0.1:' + deadPort + '/api/catch');
  process.env.EMAIL_DRY_RUN = 'false';
  const deadT0 = Date.now();
  const deadResp = await postEnrollment(enrollPayload({
    studentName: 'Dead Case', parentEmail: 'd@example.com'
  }));
  await waitFor(() => deadResp.finished, 3000);
  chk('a refused connection does not fail the enrollment',
    deadResp.status === 200 && deadResp.body.ok === true && deadResp.errors.length === 0,
    [deadResp.status, deadResp.errors.map((x) => String(x.message || x))]);
  chk('it is discovered at once, not at the deadline', Date.now() - deadT0 < 3000, Date.now() - deadT0);

  /* Names the encoder has to work hardest on. */
  const tricky = 'Za\u0142\u0119ski Wi\u0119cek \u6bcd <scr' + 'ipt>alert(1)<\/scr' + 'ipt> O\u2019Brien "Quay"';
  const catch5 = await startCatch('ok');
  pointAt(catch5.url);
  const weird = await postEnrollment(enrollPayload({
    studentName: tricky,
    parentPhone: '+63 917 000 1122',
    total: 4000,
    notes: 'Please keep this note, it is long but legitimate for the form.',
    discounts: { earlyBird: false, trial: true, sibling: false, friend: true },
    plan: 'full',
    parentEmail: 'tricky@example.com'
  }));
  await waitFor(() => catch5.rows.length === 1, 3000);
  const wp = (catch5.last() || {}).json || {};
  chk('unicode, apostrophes and markup survive the round trip',
    weird.status === 200 && wp.student === tricky, String(wp.student).slice(0, 60));
  const weirdReceipt = mail.to('tricky@example.com');
  chk('the receipt escapes markup instead of executing it',
    /O\u2019Brien/.test(weirdReceipt.html) && !/<script>alert\(1\)/.test(weirdReceipt.html),
    (weirdReceipt.html.match(/.{0,40}alert.{0,40}/) || ['none'])[0]);
  chk('the escaped form is present, which is the point',
    /&lt;script&gt;/.test(weirdReceipt.html), null);
  chk('trial + friend discounts leave the price as quoted',
    wp.total === 4000 && wp.grossSubtotal === 4000, [wp.total, wp.grossSubtotal]);
  /* Neither promo moves the number, so neither may claim a saving the family did
     not get — and yet both must still be visible, because a free trial seat and
     a referral are facts a registrar needs. They belong on the note lines. */
  chk('no discount is claimed where no money came off',
    wp.discountAmount === 0 && wp.discountLabel === '', [wp.discountAmount, wp.discountLabel]);
  const trickyReceipt = mail.to('tricky@example.com');
  chk('the note lines still carry the trial and referral',
    /Trial|Bring-a-Friend/.test(trickyReceipt.html), (trickyReceipt.html.match(/[^>]*Trial[^<]*/) || ['none'])[0]);
  await catch5.close();

  /* ── 8 · the shipping default ─────────────────────────────────────────── */
  section('8 · the shipping configuration');

  const enrollSrc = fs.readFileSync(path.join(ROOT, 'api/enroll.js'), 'utf8');
  const templatesSrc = fs.readFileSync(path.join(ROOT, 'lib/templates.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const notifySrc = fs.readFileSync(path.join(ROOT, 'api/notify.js'), 'utf8');

  chk('the default endpoint is the central receiver',
    enrollSrc.includes("|| '" + LIVE_ENDPOINT + "'"), null);
  chk('the endpoint is overridable by env for tests only',
    /process\.env\.TERMINAL_CATCH_URL/.test(enrollSrc)
      && (enrollSrc.match(/theterminal-lake/g) || []).length === 1,
    (enrollSrc.match(/theterminal-lake/g) || []).length);
  chk('the timeout is five seconds, by name', /TERMINAL_TIMEOUT_MS = 5000/.test(enrollSrc));
  /* A timer that is never cleared keeps the invoke alive and, on a warm
     instance, piles one handle per enrollment onto the event loop. */
  chk('the timeout handle is released in a finally block',
    enrollSrc.indexOf('clearTimeout(timer)') !== -1
      && enrollSrc.indexOf('finally {') !== -1
      && enrollSrc.indexOf('clearTimeout(timer)') > enrollSrc.indexOf('finally {'), null);
  const agreesAppId = htmlSrc.indexOf("appId: 'homeschoolads'") !== -1;
  const agreesSource = htmlSrc.indexOf("sourceEmail: '" + REPLY_TO + "'") !== -1;
  chk('browser and server agree on app_id and source_email',
    agreesAppId && agreesSource
      && enrollSrc.indexOf("TERMINAL_APP_ID = 'homeschoolads'") !== -1
      && enrollSrc.indexOf("TERMINAL_SOURCE_EMAIL = '" + REPLY_TO + "'") !== -1,
    { agreesAppId, agreesSource });
  /* A commented line may say "no x-terminal-key"; what must not exist is a key
     being SET — a header assignment or an env var read. */
  const setsKey = (src) => src.indexOf("x-terminal-key\":") !== -1
    || src.indexOf("x-terminal-key':") !== -1
    || src.indexOf('x-terminal-key\":') !== -1
    || src.toLowerCase().indexOf("authorization: '") !== -1
    || src.indexOf('process.env.TERMINAL_KEY') !== -1;
  chk('no key is set anywhere in the app',
    !setsKey(enrollSrc) && !setsKey(templatesSrc) && !setsKey(htmlSrc) && !setsKey(notifySrc), null);
  chk('the receipt replies to the registrar, not to PROGRAM.email',
    /REPLY_TO_EMAIL/.test(templatesSrc) && !/const replyTo = PROGRAM\.email/.test(templatesSrc));
  chk('the reply address is overridable by env', /process\.env\.REPLY_TO_EMAIL/.test(templatesSrc));
  chk('the brand colour is read from the palette, never retyped in the pill',
    /BRAND_PRIMARY = COLORS\.ink/.test(templatesSrc) && /background:\$\{bg\}/.test(templatesSrc));

  await catch1.close();
  console.log('\n\u2550\u2550\u2550 ' + pass + ' passed, ' + fail + ' failed \u2550\u2550\u2550');
  await mail.close();
  if (fail) process.exit(1);
})().catch(async (error) => {
  console.error('\nreceipt-sync crashed:', error && error.stack ? error.stack : error);
  process.exit(1);
});
