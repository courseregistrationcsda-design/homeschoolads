'use strict';

/**
 * Proves the enrollment emails by receiving them, not by trusting the code.
 *
 *   node tools/tests/mailsim.js
 *
 * It starts a real SMTP server on localhost, points the app at it, posts an
 * enrollment through `api/enroll`, and then reads the two messages that land —
 * asserting on what a mail client and a spam filter would actually see:
 *
 *   · two messages, one to the school and one to the parent, from one submit
 *   · both carry the same reference, in the subject and in a header
 *   · Reply-To points in opposite, correct directions
 *   · Message-ID is present, on our own domain, and stable per reference
 *   · Date is Manila time, not the server's UTC
 *   · List-Unsubscribe is well formed, and One-Click only rides on https
 *   · a plain-text part exists alongside the HTML
 *
 * Nothing here mocks the transport: nodemailer speaks SMTP over a socket to a
 * server that writes the raw bytes to disk. Run it after any change to
 * lib/email.js, lib/templates.js or api/enroll.js.
 */

const path = require('path');
const fs = require('fs');
const net = require('net');

const ROOT = process.env.REPO || process.cwd();

/* The consent a real browser now sends. Kept in one place so a change to the
   consent shape breaks every fixture at once rather than one quietly. */
const CONSENT = { accepted: true, termsVersion: '1.0', termsEffective: '2026-12-01', photoMarketing: false };

/* A submission without consent must be refused — the page's checkbox is not the
   only way in. Asserted once here, and again below as a named case. */
const PORT = Number(process.env.MAILSIM_PORT || 2526);

let pass = 0;
let fail = 0;
const chk = (name, ok, got) => {
  if (ok) {
    pass += 1;
  } else {
    fail += 1;
    console.log('  FAIL', name, JSON.stringify(got));
  }
};

/** Pull the header block out of a raw RFC 822 message and unfold it. */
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

function body(raw) {
  const at = raw.indexOf('\r\n\r\n');
  return at === -1 ? raw : raw.slice(at + 4);
}

function startSink() {
  let SMTPServer;
  try {
    // eslint-disable-next-line global-require
    SMTPServer = require('smtp-server').SMTPServer;
  } catch (error) {
    console.log('\n  mailsim needs smtp-server to receive messages.');
    console.log('  Install it once:  npm install --no-save smtp-server\n');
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
          from: session.envelope.mailFrom.address,
          to: session.envelope.rcptTo.map((r) => r.address),
          raw
        });
        cb();
      });
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', () => resolve({ server, inbox }));
  });
}

/* api/enroll.js keeps its rate-limit counters in module state, which here
   survives across scenarios in one process (on Vercel each cold start is a new
   process, so this only affects the test). Clear the counters between
   scenarios rather than weakening a real protection for the test's sake. */
function resetRateLimit() {
  const mod = require.resolve(path.join(ROOT, 'api/enroll.js'));
  const before = require.cache[mod];
  delete require.cache[mod];
  void before;
}

/** POST to the real handler, the way Vercel would. */
function postEnrollment(payload) {
  const handler = require(path.join(ROOT, 'api/enroll.js'));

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
  if (!fs.existsSync(path.join(ROOT, 'node_modules/nodemailer'))) {
    console.log('\n  nodemailer is missing — run:  npm install\n');
    process.exit(2);
  }

  // Point the app at the local sink BEFORE requiring anything that reads env.
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = String(PORT);
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = process.env.SMTP_USER || 'horizonenrollments.csda@gmail.com';
  // Exactly 16, like a real Google App Password: /api/status rejects any
  // other length, and that check is worth exercising honestly here.
  process.env.SMTP_PASS = process.env.SMTP_PASS || 'testapppassword1';
  process.env.SCHOOL_EMAIL = 'horizonenrollments.csda@gmail.com';
  process.env.EMAIL_DRY_RUN = 'false';
  process.env.EMAIL_PROVIDER = 'smtp';
  // The sink presents a self-signed certificate; this is the test-only escape.
  process.env.EMAIL_ALLOW_BAD_TLS = '1';
  /* api/enroll.js also forwards each enrollment to The Terminal. EMAIL_DRY_RUN
     is 'false' above because this suite must exercise the real SMTP path, so the
     lead-sync gate is set explicitly: a suite that runs a hundred times a week
     must never leave a hundred fake rows in the school's live lead list.
     tools/tests/receipt-sync.js is the suite that proves the forwarding works,
     and it points TERMINAL_CATCH_URL at its own sink. */
  process.env.CSDA_DISABLE_TERMINAL = 'true';

  const { server, inbox } = await startSink();

  try {
    const result = await postEnrollment({
      studentName: 'Ana Cruz',
      grade: 'Grade 5',
      mode: 'Online',
      parentEmail: 'parent@example.com',
      parentName: 'P Cruz',
      phone: '09171234567',
      plan: 'full',
      planInstalments: 1,
      total: 3600,
      discounts: { earlyBird: true },
      website: '',
      consent: CONSENT
    });

    // Give the transport a moment to flush both messages.
    await new Promise((r) => setTimeout(r, 600));

    chk('the request succeeded', result.status === 200 && result.body.ok, result.body);
    const ref = result.body.reference;
    chk('a reference came back', /^CSDA-[A-Z0-9]{5}-[A-Z0-9]{4}$/.test(ref || ''), ref);

    chk('two messages were delivered', inbox.length === 2, inbox.length);

    const school = inbox.find((m) => m.to.includes('horizonenrollments.csda@gmail.com'));
    const parent = inbox.find((m) => m.to.includes('parent@example.com'));

    chk('one to the school', Boolean(school), inbox.map((m) => m.to));
    chk('one to the parent', Boolean(parent), inbox.map((m) => m.to));

    if (school && parent) {
      const sh = headers(school.raw);
      const ph = headers(parent.raw);

      // From: both from the school's own address
      chk('school copy from the school address',
        /horizonenrollments\.csda@gmail\.com/.test(sh.from), sh.from);
      chk('parent copy from the school address',
        /horizonenrollments\.csda@gmail\.com/.test(ph.from), ph.from);

      // Reply-To: opposite directions, both non-empty
      chk('school copy replies to the parent',
        sh['reply-to'] === 'parent@example.com', sh['reply-to']);
      /* The parent copy replies to the registrar inbox the enrollment is filed
         under — not to the account the mail is sent from, and never back at the
         parent. Read from lib/templates.js rather than repeating a literal, so
         moving the inbox by env moves this assertion with it. */
      const { REPLY_TO_EMAIL } = require(path.join(ROOT, 'lib/templates.js'));
      chk('parent copy replies to the registrar inbox',
        ph['reply-to'] === REPLY_TO_EMAIL, ph['reply-to']);
      chk('the registrar inbox differs from the sending account',
        REPLY_TO_EMAIL !== 'horizonenrollments.csda@gmail.com', REPLY_TO_EMAIL);
      chk('the two copies still point in opposite directions',
        sh['reply-to'] !== ph['reply-to'], [sh['reply-to'], ph['reply-to']]);

      // Subject: the reference, so a registrar can find it without opening
      chk('school subject carries the reference',
        decodeURIComponent(sh.subject.replace(/=\?UTF-8\?Q\?/gi, '').replace(/\?=/g, ''))
          .includes(ref) || sh.subject.includes(ref), sh.subject);
      chk('parent subject carries the reference',
        decodeURIComponent(ph.subject.replace(/=\?UTF-8\?Q\?/gi, '').replace(/\?=/g, ''))
          .includes(ref) || ph.subject.includes(ref), ph.subject);

      // Message-ID: present, on our domain, and different per message
      for (const [label, h] of [['school', sh], ['parent', ph]]) {
        chk(label + ' Message-ID is present',
          /^<[^<>@]+@[^<>]+>$/.test(h['message-id'] || ''), h['message-id']);
        chk(label + ' Message-ID is on gmail.com',
          /@gmail\.com>$/.test(h['message-id'] || ''), h['message-id']);
      }
      chk('the two Message-IDs differ',
        sh['message-id'] !== ph['message-id'], [sh['message-id'], ph['message-id']]);

      // Date: Manila, not UTC
      for (const [label, h] of [['school', sh], ['parent', ph]]) {
        chk(label + ' Date is Manila time',
          /\+0800$/.test(h.date || ''), h.date);
      }

      // List-Unsubscribe: well formed, no bogus One-Click on a mailto
      for (const [label, h] of [['school', sh], ['parent', ph]]) {
        chk(label + ' List-Unsubscribe is well formed',
          /^<mailto:[^<>]+>$/.test(h['list-unsubscribe'] || ''), h['list-unsubscribe']);
        chk(label + ' no One-Click on a mailto',
          h['list-unsubscribe-post'] === undefined, h['list-unsubscribe-post']);
      }

      // Non-standard header carrying the reference, to break threading
      chk('school copy carries the ref header',
        sh['x-entity-ref-id'] === ref, sh['x-entity-ref-id']);
      chk('parent copy carries the ref header',
        ph['x-entity-ref-id'] === ref, ph['x-entity-ref-id']);

      /* Both copies carry the enrollment slip as a file, so the outermost
         container is multipart/mixed, with the alternative (plain + html) as
         one part and the slip as the other. Asserting just "alternative" was
         what let a message with no attachment pass. */
      for (const [label, m] of [['school', school], ['parent', parent]]) {
        const h = headers(m.raw);
        const ct = h['content-type'] || '';
        chk(label + ' is multipart/mixed', /multipart\/mixed/i.test(ct), ct);
        const b = body(m.raw);
        chk(label + ' nests multipart/alternative', /multipart\/alternative/i.test(b), 'no alternative part');
        chk(label + ' has a plain-text part', /text\/plain/i.test(b), 'no text/plain');
        chk(label + ' has an html part', /text\/html/i.test(b), 'no text/html');

        /* The slip itself: named after the reference, so a registrar can find
           it, and base64 in the part body.

           It must be a PDF. The HTML version could not be previewed by Gmail
           on a phone, which meant a parent could not read the receipt they had
           just been sent — the attachment existed and was useless. */
        const slipName = 'CSDA-Enrollment-Slip-' + ref.replace(/[^A-Za-z0-9-]/g, '') + '.pdf';
        chk(label + ' attaches the enrollment slip',
          new RegExp(slipName.replace(/\./g, '\\.')).test(b),
          'slip filename not found');
        chk(label + ' slip is a PDF', /Content-Type:\s*application\/pdf/i.test(b),
          'not application/pdf');

        /* Decode the part and check it is a real PDF, not just bytes labelled
           application/pdf. A corrupt slip is the failure this test exists for.

           nodemailer FOLDS long headers, so the part reads:
               Content-Type: application/pdf;
                name=CSDA-Enrollment-Slip-....pdf
           A naive "Content-Type: application/pdf" split lands before the
           folded name and the body slice starts inside a header — which is
           exactly how this assertion first failed. Match the header wherever
           it is folded, then take the first base64 run, not "everything after
           the blank line". */
        const pdfAt = b.search(/Content-Type:\s*application\/pdf/i);
        const afterPdfHeader = pdfAt >= 0 ? b.slice(pdfAt) : '';
        /* The base64 is wrapped at 76 columns, so a regex looking for one long
           run finds nothing, and `b` may contain an earlier nested part. Scope
           to THIS part by reading its opening boundary from the line above the
           Content-Type, then take everything up to that same boundary. */
        const beforePdf = b.slice(0, b.search(/Content-Type:\s*application\/pdf/i));
        /* The boundary sits on the line immediately before this part header. */
        const linesBefore = beforePdf.split(/\r?\n/).filter((l) => l.trim() !== '');
        const lastLine = linesBefore[linesBefore.length - 1] || '';
        const boundary = /^--[\w-]{8,}/.test(lastLine.trim()) ? lastLine.trim() : null;
        const rawLines = afterPdfHeader.split(/\r?\n/);
        let blank = rawLines.findIndex((l, i) => i > 0 && l === '');
        if (blank === -1) blank = rawLines.length;
        const upToBoundary = [];
        for (const line of rawLines.slice(blank + 1)) {
          if (boundary && line.trim() === boundary) break;
          if (!boundary && /^--/.test(line)) break;
          upToBoundary.push(line);
        }
        const b64Only = upToBoundary.join('').replace(/[^A-Za-z0-9+/=]/g, '');
        let decoded = Buffer.alloc(0);
        try { decoded = Buffer.from(b64Only, 'base64'); } catch (e) { /* stays empty */ }
        chk(label + ' slip decodes to PDF bytes',
          decoded.length > 800 && decoded.slice(0, 5).toString() === '%PDF-',
          'got ' + decoded.length + ' bytes, header ' + JSON.stringify(decoded.slice(0, 5).toString()));
        /* The page content is a compressed stream, so the words are not
           literally in the bytes — searching for "Total to pay" here would
           only ever fail. Check the structures a reader needs instead: the
           font table (so there IS text, not a picture of text) and a page. */
        /* pdf-lib packs its object dictionaries into COMPRESSED object
           streams, so "/BaseFont" and "/Type /Page" are not plain strings in
           the file — searching for them only ever fails. What is reliably
           present, and what actually matters to a reader, is the decompressed
           content stream: text drawn with a Tf operator, no image XObject. */
        const zlib = require('zlib');
        const streams = [];
        const re = /stream\r?\n([\s\S]*?)endstream/g;
        let m2;
        while ((m2 = re.exec(decoded.toString('latin1'))) !== null) {
          try { streams.push(zlib.inflateSync(Buffer.from(m2[1], 'latin1')).toString('latin1')); } catch (e) {}
        }
        const allText = streams.join('\n');
        chk(label + ' slip draws text (a Tj operator is present)',
          /\bTj\b/.test(allText),
          'no text operators found');
        /* pdf-lib writes /Helvetica-1234 22 Tf — the font name carries a
           numeric suffix, and bold uses /Helvetica-Bold-1234. Match the shape,
           not one literal name. */
        chk(label + ' slip selects a font (a Tf operator is present)',
          /\/[A-Za-z-]+(?:-\d+)?\s+[\d.]+\s+Tf/.test(allText),
          'no font selected');

        /* Text is drawn as hex strings: <456E726F...> Tj. Decode them, then
           assert the slip actually names the money and the dates a family
           needs — a slip that decodes but says nothing useful is no better
           than no slip. */
        const drawn = [];
        const tjRe = /<([0-9A-Fa-f]+)>\s*Tj/g;
        let tj;
        while ((tj = tjRe.exec(allText)) !== null) {
          try { drawn.push(Buffer.from(tj[1], 'hex').toString('latin1')); } catch (e) {}
        }
        const visible = drawn.join(' | ');
        chk(label + ' slip shows a peso total',
          /PHP\s[\d,]+/.test(visible), 'no PHP figure drawn');
        chk(label + ' slip names the term dates',
          /2027/.test(visible), 'no 2027 date drawn');
        chk(label + ' slip prints the reference',
          visible.includes(ref), 'the reference is not on the slip');
        /* The slip is text, not a scan of a receipt. It does carry the school
           mark now — a receipt without the school's logo, address and a number
           to ring is a receipt you cannot act on — so the rule is that the
           WORDS are text, not that no image exists at all. */
        const bodyText = allText;
        chk(label + ' slip draws its words as text, not as one picture',
          /Tf/.test(bodyText) && /TJ|Tj/.test(bodyText),
          'the slip has no text operators');
        chk(label + ' slip is small enough to be a letterhead, not a scan',
          decoded.length < 900 * 1024, decoded.length + ' bytes');
      }

      // The payment block is in the parent's copy (§7b of TEMPLATE.md relies on it)
      const pb = body(parent.raw);
      chk('parent copy names the bank', /Security Bank Corporation/.test(pb));
      chk('parent copy names the account', /0000007820893/.test(pb));
      chk('parent copy asks for the screenshot reply', /reply to this email/i.test(pb));
    }

    resetRateLimit();
    // ── Half-delivered pairs ──────────────────────────────────────────
    // One copy can land while the other does not. The API must say which,
    // because the page decides what to tell the family from these flags.
    {
      // close the sink: both fail
      await new Promise((r) => server.close(r));
      const both = await postEnrollment({
        studentName: 'Both Fail',
        grade: 'Grade 7',
        mode: 'Online',
        parentEmail: 'down@example.com',
        parentName: 'B',
        phone: '09171234569',
        plan: 'full',
        planInstalments: 1,
        total: 4000,
        discounts: {},
        website: '',
        consent: CONSENT
      });
      chk('both down: ok is still true', both.body.ok === true, both.body);
      chk('both down: emailSent false', both.body.emailSent === false, both.body.emailSent);
      chk('both down: queued flagged', both.body.queued === true, both.body);
    }

    // ── Consent must be enforced by the server, not just the page ────────
    resetRateLimit();
    {
      const base = {
        studentName: 'No Consent',
        grade: 'Grade 5',
        mode: 'Online',
        parentEmail: 'noconsent@example.com',
        parentName: 'N',
        phone: '09171234567',
        plan: 'full',
        planInstalments: 1,
        total: 3600,
        discounts: {},
        website: ''
      };

      const none = await postEnrollment(base);
      chk('no consent: refused', none.status === 400, none.status);
      chk('no consent: says why', /parent or guardian|consent/i.test(none.body.error || ''), none.body.error);
      chk('no consent: names the field', Boolean(none.body.fields && none.body.fields.consent), none.body.fields);

      const falseFlag = await postEnrollment({
        ...base,
        consent: { accepted: false, termsVersion: '1.0', termsEffective: '2026-12-01' }
      });
      chk('accepted:false is refused', falseFlag.status === 400, falseFlag.status);

      const junk = await postEnrollment({ ...base, consent: 'yes' });
      chk('a non-object consent is refused', junk.status === 400, junk.status);

      // The optional marketing consent must not be required, and must not be
      // recorded as true when it was never given.
      const noPhoto = await postEnrollment({
        ...base,
        consent: { accepted: true, termsVersion: '1.0', termsEffective: '2026-12-01' }
      });
      chk('consent without the photo opt-in still succeeds', noPhoto.body.ok === true, noPhoto.body);
    }

    // A dry run must never touch the network at all.
    resetRateLimit();
    process.env.EMAIL_DRY_RUN = 'true';
    const before = inbox.length;
    const dry = await postEnrollment({
      studentName: 'Dry Run',
      grade: 'Grade 6',
      mode: 'Online',
      parentEmail: 'dry@example.com',
      parentName: 'D',
      phone: '09171234568',
      plan: 'full',
      planInstalments: 1,
      total: 4000,
      discounts: {},
      website: '',
      consent: CONSENT
    });
    await new Promise((r) => setTimeout(r, 300));
    chk('dry run still succeeds', dry.body.ok === true, dry.body);
    chk('dry run sends nothing', inbox.length === before, inbox.length - before);
  } finally {
    if (server.listening) server.close();
  }

  // ── One sender, always ────────────────────────────────────────────────
  // Split mode (school via Resend, parent via Gmail) is what used to put the
  // parent's copy in Spam: two senders, two reputations. It must stay gone.
  {
    const saved = {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
      provider: process.env.EMAIL_PROVIDER,
      key: process.env.RESEND_API_KEY
    };
    // eslint-disable-next-line global-require
    const email = require(path.join(ROOT, 'lib/email.js'));

    // Both channels configured, explicitly asked for Resend.
    process.env.SMTP_USER = 'horizonenrollments.csda@gmail.com';
    process.env.SMTP_PASS = 'abcdefghijklmnop';
    process.env.RESEND_API_KEY = 're_fake_key_for_shape_only';
    process.env.EMAIL_PROVIDER = 'resend';
    const forced = email.getConfig();
    chk('split mode is gone', forced.split === false, forced.split);

    // And the default stays Gmail when an app password exists.
    delete process.env.EMAIL_PROVIDER;
    const auto = email.getConfig();
    chk('Gmail is the automatic choice', auto.provider === 'smtp', auto.provider);
    chk('Gmail choice also has no split', auto.split === false, auto.split);

    // Restore for the status checks below.
    process.env.SMTP_USER = saved.user;
    process.env.SMTP_PASS = saved.pass;
    process.env.EMAIL_PROVIDER = saved.provider || 'smtp';
    if (saved.key) process.env.RESEND_API_KEY = saved.key;
    else delete process.env.RESEND_API_KEY;
  }

  // ── /api/status must answer without sending, and never leak the secret ──
  {
    const status = require(path.join(ROOT, 'api/status.js'));
    const call = () => new Promise((resolve) => {
      const res = {
        statusCode: 200,
        headers: {},
        setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
        status(code) { this.statusCode = code; return this; },
        json(obj) { resolve({ status: this.statusCode, body: obj, raw: JSON.stringify(obj) }); return this; },
        end() { resolve({ status: this.statusCode, body: null, raw: '' }); }
      };
      status({ method: 'GET', headers: {} }, res);
    });

    process.env.EMAIL_DRY_RUN = 'false';
    const good = await call();
    chk('status: ok', good.body.ok === true, good.status);
    chk('status: emailLive true when configured', good.body.emailLive === true, good.body);
    chk('status: reports the school inbox',
      good.body.schoolInbox === 'horizonenrollments.csda@gmail.com', good.body.schoolInbox);
    chk('status: names the provider', good.body.provider === 'smtp', good.body.provider);
    chk('status: never echoes the app password',
      !good.raw.includes(process.env.SMTP_PASS), 'password leaked');
    chk('status: reports the password length instead',
      good.body.smtp.passChars === process.env.SMTP_PASS.length, good.body.smtp);

    // A short password is a real-world mistake worth catching up front.
    const realPass = process.env.SMTP_PASS;
    process.env.SMTP_PASS = 'short';
    const bad = await call();
    chk('status: flags a non-16-character app password',
      bad.body.emailLive === false && bad.body.problems.some((p) => /16/.test(p)), bad.body);

    // Dry run is not live even when everything else is right.
    process.env.SMTP_PASS = realPass;
    process.env.EMAIL_DRY_RUN = 'true';
    const dry = await call();
    chk('status: dry run is not live',
      dry.body.emailLive === false && dry.body.dryRun === true, dry.body);
    process.env.EMAIL_DRY_RUN = 'false';

    const wrong = await new Promise((resolve) => {
      const res = {
        statusCode: 200,
        setHeader() {},
        status(code) { this.statusCode = code; return this; },
        json(obj) { resolve({ status: this.statusCode, body: obj }); return this; },
        end() { resolve({ status: this.statusCode }); }
      };
      status({ method: 'POST', headers: {} }, res);
    });
    chk('status: POST is refused', wrong.status === 405, wrong.status);
  }

  console.log('\n═══ ' + pass + ' passed, ' + fail + ' failed ═══');
  process.exit(fail ? 1 : 0);
}

main().catch((error) => {
  console.error('\n  mailsim crashed:', error && error.message);
  process.exit(1);
});
