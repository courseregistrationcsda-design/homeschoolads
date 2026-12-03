'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { applyCors, readBody } = require('../lib/http');

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; }
  };
}

test('same-origin POST without an Origin header is accepted by exact Host/protocol fallback', () => {
  const req = {
    headers: { host: '127.0.0.1:8000' },
    socket: { encrypted: false }
  };
  const res = response();
  assert.equal(applyCors(req, res, 'http://127.0.0.1:8000'), true);
  assert.equal(res.headers['access-control-allow-origin'], undefined);
});

test('cross-site fetch metadata blocks an omitted-Origin fallback', () => {
  const req = {
    headers: {
      host: 'ads.example.org',
      'x-forwarded-proto': 'https',
      'sec-fetch-site': 'cross-site'
    },
    socket: {}
  };
  assert.equal(applyCors(req, response(), 'https://ads.example.org'), false);
});

test('explicit cross-origin header cannot be bypassed by an allowed Host header', () => {
  const req = {
    headers: {
      origin: 'https://attacker.example',
      host: 'ads.example.org',
      'x-forwarded-proto': 'https'
    },
    socket: {}
  };
  const res = response();
  assert.equal(applyCors(req, res, 'https://ads.example.org'), false);
});

test('Vercel forwarded host/protocol reconstruct the exact same origin when Origin is omitted', () => {
  const req = {
    headers: {
      host: 'internal.invalid',
      'x-forwarded-host': 'ads.example.org',
      'x-forwarded-proto': 'https'
    },
    socket: {}
  };
  assert.equal(applyCors(req, response(), 'https://ads.example.org'), true);
});

test('body parser rejects oversized object and string payloads', () => {
  assert.deepEqual(readBody({ body: { value: 'x'.repeat(100001) } }), {});
  assert.deepEqual(readBody({ body: JSON.stringify({ value: 'x'.repeat(100001) }) }), {});
  assert.deepEqual(readBody({ body: { small: true } }), { small: true });
});
