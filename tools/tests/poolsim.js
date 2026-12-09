'use strict';

/**
 * poolsim — does a pooled family ever hear from us again?
 *
 *   node tools/tests/poolsim.js
 *
 * A parent joins the pool for a term that has not opened. What arrives?
 *
 * This test exists because the honest answer was nothing. `api/notify.js` sent
 * one email — to the school — and the page then said "We'll call and email you
 * when Term 1 opens", which nothing in the codebase was ever going to do:
 *
 *   · no scheduler (vercel.json has no `crons`)
 *   · no durable store (the pool exists only as an email in an inbox)
 *   · so no event can later trigger a message
 *
 * The test is written to describe that gap rather than to pass over it. It
 * submits for real, receives the mail over SMTP, then watches a simulated term
 * boundary — and asserts that the promise on screen has a sender behind it.
 */

const path = require('path');
const net = require('net');

const ROOT = path.resolve(__dirname, '../..');
const PORT = Number(process.env.POOLSIM_PORT || 2527);

let pass = 0;
let fail = 0;
const notes = [];
const chk = (name, ok, got) => {
  if (ok) pass += 1;
  else {
    fail += 1;
    console.log('  FAIL', name, JSON.stringify(got));
  }
};
const note = (s) => notes.push(s);

function headers(raw) {
  const head = raw.split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, ' ');
  const out = {};
  for (const line of head.split(/\r?\n/)) {
    const at = line.indexOf(':');
    if (at < 1) continue;
    out[line.slice(0, at).toLowerCase()] = line.slice(at + 1).trim();
  }
  return out;
}
function bodyOf(raw) {
  const at = raw.indexOf('\r\n\r\n');
  return at === -1 ? raw : raw.slice(at + 4);
}

function startSink() {
  let SMTPServer;
  try {
    // eslint-disable-next-line global-require
    SMTPServer = require('smtp-server').SMTPServer;
  } catch (error) {
    console.log('\n  poolsim needs smtp-server:  npm install --no-save smtp-server\n');
    process.exit(2);
  }
  const inbox = [];
  const server = new SMTPServer({
    authOptional: true,
    onAuth(a, s, cb) { cb(null, { user: 'sink' }); },
    onData(stream, session, cb) {
      let raw = '';
      stream.on('data', (c) => { raw += c.toString(); });
      stream.on('end', () => {
        inbox.push({ to: session.envelope.rcptTo.map((r) => r.address), raw });
        cb();
      });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', () => resolve({ server, inbox }));
  });
}

function call(handlerPath, payload) {
  // Fresh module per scenario: no state can leak between them, which is also
  // how a serverless function behaves on a cold start.
  const resolved = require.resolve(path.join(ROOT, handlerPath));
  delete require.cache[resolved];
  const handler = require(resolved);

  return new Promise((resolve, reject) => {
    const req = {
      method: 'POST',
      headers: { origin: '' },
      body: payload,
      socket: { remoteAddress: '127.0.0.1' }
    };
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      getHeader(k) { return this.headers[k.toLowerCase()]; },
      status(code) { this.statusCode = code; return this; },
      json(obj) { resolve({ status: this.statusCode, body: obj }); return this; },
      end() { resolve({ status: this.statusCode, body: null }); }
    };
    try {
      const maybe = handler(req, res);
      if (maybe && typeof maybe.catch === 'function') maybe.catch(reject);
    } catch (error) {
      reject(error);
    }
  });
}

async function main() {
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = String(PORT);
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = 'horizonenrollments.csda@gmail.com';
  process.env.SMTP_PASS = 'testapppassword1';
  process.env.SCHOOL_EMAIL = 'horizonenrollments.csda@gmail.com';
  process.env.EMAIL_DRY_RUN = 'false';
  process.env.EMAIL_PROVIDER = 'smtp';
  process.env.EMAIL_ALLOW_BAD_TLS = '1';

  const { server, inbox } = await startSink();

  try {
    /* ── 1. A parent joins the pool ───────────────────────────────────── */
    const submitted = await call('api/notify.js', {
      name: 'Ana Cruz',
      phone: '09171234567',
      email: 'parent@example.com',
      interest: 'Term 2: Digital Illustration',
      website: ''
    });
    await new Promise((r) => setTimeout(r, 500));

    chk('pool submission is accepted', submitted.status === 200 && submitted.body.ok, submitted.body);
    const ref = submitted.body.reference;
    chk('pool submission gets a POOL- reference', /^POOL-[A-Z0-9]{5}-[A-Z0-9]{4}$/.test(ref || ''), ref);

    /* ── 2. What actually arrived ─────────────────────────────────────── */
    const toSchool = inbox.filter((m) => m.to.includes('horizonenrollments.csda@gmail.com'));
    const toParent = inbox.filter((m) => m.to.includes('parent@example.com'));

    chk('the school is told', toSchool.length === 1, toSchool.length);
    note(`messages sent on pool join: ${inbox.length} (school ${toSchool.length}, parent ${toParent.length})`);

    // The finding, stated as an assertion so it cannot regress silently in the
    // wrong direction later.
    chk('the parent receives a confirmation', toParent.length === 1, toParent.length);

    if (toParent.length === 0) {
      note('CONFIRMED GAP: a pooled family gets no email at all on submitting.');
      note('The page says "We\'ll call and email you when Term 1 opens" — unbacked.');
    }

    if (toSchool.length === 1) {
      const h = headers(toSchool[0].raw);
      chk('school copy carries the pool reference', (h.subject || '').includes(ref), h.subject);
      chk('school copy replies to the parent', h['reply-to'] === 'parent@example.com', h['reply-to']);
      chk('school copy is from the school address',
        /horizonenrollments\.csda@gmail\.com/.test(h.from || ''), h.from);
      chk('school copy has a Message-ID', /^<[^<>@]+@[^<>]+>$/.test(h['message-id'] || ''), h['message-id']);
      chk('school copy has a Manila date', /\+0800$/.test(h.date || ''), h.date);
      const b = bodyOf(toSchool[0].raw);
      chk('school copy names the term they want', /Digital Illustration/.test(b));
      chk('school copy asks for a call AND an email', /Call .* and email/i.test(b), 'call/email instruction');
    }

    /* ── 3. The promise on the page ───────────────────────────────────── */
    const fs = require('fs');
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const promise = /We'll call and email you when/.test(html);
    chk('the page promises a follow-up', promise, 'promise text missing');

    /* ── 4. Is there anything that could ever keep that promise? ──────── */
    // Walk to a simulated "term opens" moment and see whether any sender wakes
    // up. There is no cron entry, so nothing can. This is asserted structurally
    // rather than by waiting, because waiting proves only that a timer did not
    // fire on a test machine.
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    const hasCron = Boolean(vercel.crons && vercel.crons.length);
    chk('a scheduler exists to send pool alerts', hasCron, vercel.crons || 'no crons');

    if (!hasCron) {
      note('CONFIRMED GAP: vercel.json declares no crons, so no event can ever');
      note('  fire "the term is open" to a pooled family.');
    }

    // And nothing durable to enumerate the pool from, even if a cron existed.
    const apiFiles = fs.readdirSync(path.join(ROOT, 'api')).filter((f) => f.endsWith('.js'));
    const durable = apiFiles.some((f) => {
      const src = fs.readFileSync(path.join(ROOT, 'api', f), 'utf8');
      return /@vercel\/kv|@vercel\/postgres|@supabase|firebase|sqlite|lowdb|redis/i.test(src);
    });
    chk('the pool is stored somewhere durable', durable, apiFiles.join(','));

    if (!durable) {
      note('CONFIRMED GAP: no durable store. The pool lives only as emails in an');
      note('  inbox, so a cron would have nothing to enumerate.');
    }

    /* ── 5. Timing that IS handled: the page knows when a term opens ───── */
    // The countdown/model can compute the opening date. That is the raw material
    // an alert job would need; it is present, it is just never consumed.
    const phasesim = fs.existsSync(path.join(ROOT, 'tools/tests/phasesim.js'));
    chk('the term-boundary logic the alerts would need is testable', phasesim);

    /* ── 6. A participant re-submitting ───────────────────────────────── */
    const before = inbox.length;
    const again = await call('api/notify.js', {
      name: 'Ana Cruz',
      phone: '09171234567',
      email: 'parent@example.com',
      interest: 'Term 2: Digital Illustration',
      website: ''
    });
    await new Promise((r) => setTimeout(r, 400));
    chk('re-submitting is accepted', again.status === 200 && again.body.ok, again.body);
    chk('re-submitting mints a second reference',
      again.body.reference !== ref, [ref, again.body.reference]);
    chk('re-submitting sends a second school email', inbox.length === before + 1, inbox.length - before);
    note(`re-submit creates a duplicate pool entry with a new reference (${ref} → ${again.body.reference})`);
    note('  Nothing dedupes by email or phone, so a family who submits twice looks like two students.');

    /* ── 7. Bot trap and validation still behave ──────────────────────── */
    const before2 = inbox.length;
    const bot = await call('api/notify.js', {
      name: 'Bot', phone: '09171234567', email: 'a@b.com', website: 'http://spam'
    });
    chk('bot trap returns ok without sending', bot.status === 200 && inbox.length === before2, bot.body);

    const badPhone = await call('api/notify.js', {
      name: 'Real Child', phone: 'abc', email: 'parent@example.com', website: ''
    });
    chk('a bad phone is rejected', badPhone.status === 400, badPhone.body);

    const noEmail = await call('api/notify.js', {
      name: 'Real Child', phone: '09171234567', email: 'not-an-email', website: ''
    });
    chk('a bad email is rejected', noEmail.status === 400, noEmail.body);
  } finally {
    if (server.listening) server.close();
  }

  console.log('\n  ── what the simulation found ─────────────────────────────');
  for (const n of notes) console.log('  · ' + n);

  console.log('\n═══ ' + pass + ' passed, ' + fail + ' failed ═══');
  if (fail) {
    console.log('\n  The failures above are FINDINGS, not test bugs. Each one is a');
    console.log('  promise the page makes that nothing in the code keeps:');
    console.log('    · a pooled family is never emailed');
    console.log('    · no scheduler can ever fire "the term is open"');
    console.log('    · no store exists to enumerate the pool from');
    console.log('  See AUDIT.md §2 for what it would take to make them pass.');
    console.log('  This suite is expected to fail until then.\n');
  }
  process.exit(fail ? 1 : 0);
}

main().catch((error) => {
  console.error('\n  poolsim crashed:', error && error.message);
  process.exit(1);
});
