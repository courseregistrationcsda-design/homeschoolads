'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
  createEnvelope,
  keyedHash,
  signEncodedPayload,
  sendToAppsScript
} = require('../lib/apps-script');

const secret = 'test-secret-that-is-definitely-longer-than-thirty-two-characters';

function decodeEnvelope(envelope) {
  return JSON.parse(Buffer.from(envelope.payload, 'base64url').toString('utf8'));
}

test('HMAC envelope binds version, action, request ID, timestamp and data', () => {
  const requestId = crypto.randomUUID();
  const now = Date.parse('2026-11-27T02:00:00.000Z');
  const envelope = createEnvelope('notify', { requestId, value: 'example' }, secret, now);
  const decoded = decodeEnvelope(envelope);

  assert.equal(decoded.version, 1);
  assert.equal(decoded.action, 'notify');
  assert.equal(decoded.requestId, requestId);
  assert.equal(decoded.timestamp, '2026-11-27T02:00:00.000Z');
  assert.equal(decoded.data.value, 'example');
  assert.equal(envelope.signature, signEncodedPayload(envelope.payload, secret));
  assert.notEqual(envelope.signature, signEncodedPayload(envelope.payload, secret + '-wrong'));
});

test('keyed abuse hashes are stable, purpose-separated, and do not reveal raw values', () => {
  const network = keyedHash('203.0.113.7', secret, 'network');
  const networkAgain = keyedHash('203.0.113.7', secret, 'network');
  const contact = keyedHash('203.0.113.7', secret, 'contact');
  assert.match(network, /^[a-f0-9]{32}$/);
  assert.equal(network, networkAgain);
  assert.notEqual(network, contact);
  assert.doesNotMatch(network, /203|113/);
});

test('webhook sender includes only keyed abuse metadata and requires stored:true', async () => {
  const requestId = crypto.randomUUID();
  let captured;
  const fetchMock = async (url, options) => {
    captured = { url, options, body: JSON.parse(options.body) };
    return new Response(JSON.stringify({
      ok: true,
      stored: true,
      requestId,
      reference: 'NOTIFY-ABC-123'
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const result = await sendToAppsScript(
    'notify',
    { requestId, guardianEmail: 'guardian@example.test' },
    { ip: '203.0.113.7', contact: 'guardian@example.test' },
    { scriptUrl: 'https://script.google.com/macros/s/example/exec', secret },
    { fetch: fetchMock, now: Date.now() }
  );

  assert.equal(result.stored, true);
  const decoded = decodeEnvelope(captured.body);
  assert.match(decoded.data.abuse.networkKey, /^[a-f0-9]{32}$/);
  assert.match(decoded.data.abuse.contactKey, /^[a-f0-9]{32}$/);
  const serialized = JSON.stringify(captured.body);
  assert.doesNotMatch(serialized, /203\.0\.113\.7/);
  assert.doesNotMatch(serialized, /guardian@example\.test/);
  assert.equal(captured.body.signature, signEncodedPayload(captured.body.payload, secret));
});

test('ok without durable storage is rejected', async () => {
  const requestId = crypto.randomUUID();
  const fetchMock = async () => new Response(JSON.stringify({
    ok: true,
    stored: false
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  await assert.rejects(
    sendToAppsScript(
      'notify',
      { requestId },
      { ip: '127.0.0.1', contact: 'guardian@example.test' },
      { scriptUrl: 'https://script.google.com/macros/s/example/exec', secret },
      { fetch: fetchMock }
    ),
    (error) => error && error.code === 'WEBHOOK_HTTP_200'
  );
});

test('unreadable webhook responses and timeouts fail without a storage claim', async () => {
  const requestId = crypto.randomUUID();
  await assert.rejects(
    sendToAppsScript(
      'notify',
      { requestId },
      { ip: '127.0.0.1', contact: 'guardian@example.test' },
      { scriptUrl: 'https://script.google.com/macros/s/example/exec', secret },
      { fetch: async () => new Response('not json', { status: 200 }) }
    ),
    (error) => error && error.code === 'INVALID_WEBHOOK_RESPONSE'
  );

  const abortingFetch = (url, options) => new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      reject(error);
    }, { once: true });
  });

  await assert.rejects(
    sendToAppsScript(
      'notify',
      { requestId },
      { ip: '127.0.0.1', contact: 'guardian@example.test' },
      { scriptUrl: 'https://script.google.com/macros/s/example/exec', secret },
      { fetch: abortingFetch, timeoutMs: 5 }
    ),
    (error) => error && error.code === 'WEBHOOK_TIMEOUT'
  );
});
