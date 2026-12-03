'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { once } = require('node:events');
const enrollHandler = require('../api/enroll');
const notifyHandler = require('../api/notify');
const { signEncodedPayload } = require('../lib/apps-script');

const secret = 'integration-secret-that-is-definitely-longer-than-32-characters';
const origin = 'http://localhost:8000';

function enrollment(overrides = {}) {
  return {
    requestId: crypto.randomUUID(),
    studentName: 'Sample Student',
    grade: 'Grade 5',
    mode: 'Online',
    guardianName: 'Sample Guardian',
    guardianPhone: '0917 123 4567',
    guardianEmail: 'guardian@example.test',
    notes: 'Test only',
    discounts: { earlyBird: false, trial: false, sibling: false, friend: false },
    plan: 'full',
    quotedTotal: 4000,
    guardianAttestation: true,
    privacyConsent: true,
    privacyVersion: '2027-01',
    website: '',
    ...overrides
  };
}

function notify(overrides = {}) {
  return {
    requestId: crypto.randomUUID(),
    guardianName: 'Sample Guardian',
    guardianPhone: '0917 123 4567',
    guardianEmail: 'guardian@example.test',
    interest: 'Term 2: Digital Illustration',
    privacyConsent: true,
    privacyVersion: '2027-01',
    website: '',
    ...overrides
  };
}

async function invoke(handler, body, requestOrigin = origin, method = 'POST') {
  const headers = {};
  const response = {
    statusCode: 200,
    body: undefined,
    ended: false,
    headers,
    setHeader(name, value) { headers[String(name).toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; this.ended = true; return this; },
    end(payload) { this.body = payload; this.ended = true; return this; }
  };
  const request = {
    method,
    body,
    headers: {
      origin: requestOrigin,
      'x-forwarded-for': '203.0.113.42'
    },
    socket: { remoteAddress: '127.0.0.1' }
  };
  await handler(request, response);
  return response;
}

async function startWebhook() {
  const state = {
    mode: 'success',
    received: [],
    rows: new Map(),
    simulatedMailCount: 0
  };
  const server = http.createServer((request, response) => {
    let raw = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => { raw += chunk; });
    request.on('end', () => {
      if (state.mode === 'http500') {
        response.writeHead(500, { 'Content-Type': 'text/plain' });
        response.end('mock failure');
        return;
      }

      const body = JSON.parse(raw || '{}');
      const signatureValid = body.signature === signEncodedPayload(body.payload, secret);
      assert.equal(signatureValid, true, 'Vercel webhook signature must verify');
      const envelope = JSON.parse(Buffer.from(body.payload, 'base64url').toString('utf8'));
      state.received.push(envelope);

      if (state.mode === 'schema') {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ ok: false, stored: false, code: 'SCHEMA_MISMATCH' }));
        return;
      }
      if (state.mode === 'not-stored') {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ ok: true, stored: false }));
        return;
      }

      const existing = state.rows.get(envelope.requestId);
      if (existing && existing.payloadHash !== envelope.data.payloadHash) {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ ok: false, stored: false, code: 'IDEMPOTENCY_CONFLICT' }));
        return;
      }
      const duplicate = Boolean(existing);
      const reference = existing
        ? existing.reference
        : (envelope.action === 'enrollment' ? 'CSDA-MOCK-001' : 'NOTIFY-MOCK-001');
      if (!duplicate) {
        state.rows.set(envelope.requestId, { reference, payloadHash: envelope.data.payloadHash });
        if (envelope.action === 'enrollment') state.simulatedMailCount += 2;
      }
      const payload = {
        ok: true,
        stored: true,
        requestId: envelope.requestId,
        reference,
        duplicate
      };
      if (envelope.action === 'enrollment') {
        payload.parentEmailStatus = state.mode === 'partial' ? 'failed' : 'sent';
        payload.staffEmailStatus = 'sent';
      }
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(payload));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, state, port: server.address().port };
}

test('Vercel APIs sign, validate, store truthfully, and preserve idempotency', async (t) => {
  const webhook = await startWebhook();
  t.after(() => webhook.server.close());

  const envBefore = { ...process.env };
  t.after(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in envBefore)) delete process.env[key];
    }
    Object.assign(process.env, envBefore);
  });

  Object.assign(process.env, {
    ALLOWED_ORIGIN: origin,
    CDA_APPS_SCRIPT_URL: `http://127.0.0.1:${webhook.port}/webhook`,
    CDA_ALLOW_INSECURE_WEBHOOK: 'true',
    CDA_WEBHOOK_SECRET: secret,
    CDA_PUBLIC_CONTACT_EMAIL: 'registration@csda.edu.ph',
    CDA_PRIVACY_POLICY_URL: 'https://privacy.csda-course-registration.ph/notice',
    CDA_PRIVACY_NOTICE_VERSION: '2027-01',
    CDA_DATA_RETENTION_DAYS: '120',
    CDA_PRIVACY_APPROVED: 'true',
    CDA_SUBMISSIONS_ENABLED: 'true'
  });

  await t.test('enrollment requires confirmed storage and sends guardian-only data', async () => {
    webhook.state.mode = 'success';
    const body = enrollment({ studentEmail: 'must-not-pass@example.test' });
    const response = await invoke(enrollHandler, body);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.ok, true);
    assert.equal(response.body.stored, true);
    assert.equal(response.body.parentEmailSent, true);
    assert.equal(response.body.staffEmailSent, true);

    const envelope = webhook.state.received.at(-1);
    assert.equal(envelope.action, 'enrollment');
    assert.equal(envelope.data.guardianEmail, 'guardian@example.test');
    assert.equal(envelope.data.guardianAttestation, true);
    assert.equal(envelope.data.term, 'Term 1: Graphic Design');
    assert.equal(Object.hasOwn(envelope.data, 'studentEmail'), false);
    assert.match(envelope.data.abuse.networkKey, /^[a-f0-9]{32}$/);
    assert.match(envelope.data.abuse.contactKey, /^[a-f0-9]{32}$/);
    assert.doesNotMatch(JSON.stringify(envelope.data.abuse), /203\.0\.113\.42|guardian@example\.test/);
  });

  await t.test('same request ID returns the same row/reference without duplicate simulated mail', async () => {
    webhook.state.mode = 'success';
    const body = enrollment();
    const first = await invoke(enrollHandler, body);
    const mailAfterFirst = webhook.state.simulatedMailCount;
    const second = await invoke(enrollHandler, body);
    assert.equal(first.body.reference, second.body.reference);
    assert.equal(second.body.duplicate, true);
    assert.equal(webhook.state.simulatedMailCount, mailAfterFirst);

    const changed = await invoke(enrollHandler, { ...body, notes: 'Changed after timeout' });
    assert.equal(changed.statusCode, 409);
    assert.equal(changed.body.stored, false);
    assert.match(changed.body.error, /changed after an earlier save attempt/i);
    assert.equal(webhook.state.simulatedMailCount, mailAfterFirst);
  });

  await t.test('partial email failure remains a durable 202 success with separate outcomes', async () => {
    webhook.state.mode = 'partial';
    const response = await invoke(enrollHandler, enrollment());
    assert.equal(response.statusCode, 202);
    assert.equal(response.body.stored, true);
    assert.equal(response.body.parentEmailSent, false);
    assert.equal(response.body.staffEmailSent, true);
    assert.match(response.body.message, /saved/i);
  });

  await t.test('notify-me stores guardian contact and interest without child identity', async () => {
    webhook.state.mode = 'success';
    const response = await invoke(notifyHandler, notify({ childName: 'Must Not Pass' }));
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.stored, true);
    const envelope = webhook.state.received.at(-1);
    assert.equal(envelope.action, 'notify');
    assert.equal(envelope.data.interest, 'Term 2: Digital Illustration');
    assert.equal(Object.hasOwn(envelope.data, 'childName'), false);
    assert.equal(Object.hasOwn(response.body, 'parentEmailSent'), false);
  });

  await t.test('consent failure is rejected before the webhook', async () => {
    webhook.state.mode = 'success';
    const before = webhook.state.received.length;
    const response = await invoke(enrollHandler, enrollment({
      guardianAttestation: false,
      privacyConsent: false
    }));
    assert.equal(response.statusCode, 400);
    assert.equal(response.body.stored, false);
    assert.equal(webhook.state.received.length, before);
  });

  await t.test('schema and unconfirmed-storage responses never become success', async () => {
    webhook.state.mode = 'schema';
    const schema = await invoke(enrollHandler, enrollment());
    assert.equal(schema.statusCode, 503);
    assert.equal(schema.body.ok, false);
    assert.equal(schema.body.stored, false);

    webhook.state.mode = 'not-stored';
    const unconfirmed = await invoke(notifyHandler, notify());
    assert.equal(unconfirmed.statusCode, 502);
    assert.equal(unconfirmed.body.ok, false);
    assert.equal(unconfirmed.body.stored, false);
  });

  await t.test('strict Origin control rejects cross-origin submission before storage', async () => {
    webhook.state.mode = 'success';
    const before = webhook.state.received.length;
    const response = await invoke(enrollHandler, enrollment(), 'https://attacker.example');
    assert.equal(response.statusCode, 403);
    assert.equal(response.body.stored, false);
    assert.equal(webhook.state.received.length, before);
  });

  await t.test('honeypot is discarded without a row or success body', async () => {
    webhook.state.mode = 'success';
    const before = webhook.state.received.length;
    const response = await invoke(notifyHandler, notify({ website: 'bot-filled' }));
    assert.equal(response.statusCode, 204);
    assert.equal(webhook.state.received.length, before);
  });
});
