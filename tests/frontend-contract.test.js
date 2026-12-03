'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const normalizedMarkup = html.replace(/\\"/g, '"');
const scriptMatch = html.match(/<script>([\s\S]*)<\/script>\s*<\/body>/i);

test('embedded browser script parses', () => {
  assert.ok(scriptMatch, 'expected embedded application script');
  assert.doesNotThrow(() => new vm.Script(scriptMatch[1], { filename: 'index-embedded.js' }));
});

test('student email and browser PII fallback are removed', () => {
  for (const forbidden of [
    'id="f-email"',
    'studentEmail',
    'csda_registrations',
    'makeLocalReference',
    'saveLocally',
    'buildMailto',
    'enroll-mailto'
  ]) {
    assert.equal(normalizedMarkup.includes(forbidden), false, `must not contain ${forbidden}`);
  }
});

test('enrollment has guardian attestation, privacy consent and fail-closed readiness gate', () => {
  assert.match(normalizedMarkup, /id="f-guardian-attestation"/);
  assert.match(html, /'f-privacy-consent'/);
  assert.match(normalizedMarkup, /data-submission-kind="enroll"/);
  assert.match(normalizedMarkup, /data-ready-label="Send enrollment request" disabled/);
  assert.match(html, /loadSubmissionConfig\(\);/);
  assert.match(html, /data\.ok === true && data\.stored === true/);
  assert.match(html, /!result\.ok \|\| result\.stored !== true/);
});

test('notify-me collects guardian contact and term interest, not child identity', () => {
  const start = normalizedMarkup.indexOf('<form class="form" id="notify-form"');
  const end = normalizedMarkup.indexOf('</form>', start);
  assert.ok(start > -1 && end > start);
  const form = normalizedMarkup.slice(start, end);
  assert.match(form, /Parent \/ guardian name/);
  assert.match(form, /Parent \/ guardian contact number/);
  assert.match(form, /Parent \/ guardian email/);
  assert.match(form, /Program \/ term interest/);
  assert.match(form, /privacyConsentMarkup\('notify'\)/);
  assert.match(html, /'notify-privacy-consent'/);
  assert.doesNotMatch(form, /<label[^>]*>[^<]*(?:student|child)/i);
  assert.doesNotMatch(form, /id="notify-(?:student|child)/i);
  assert.match(html, /No immediate email is sent for this request/);
});

test('independent operator and public contact come from the reviewed configuration', () => {
  assert.doesNotMatch(html, /\bH01\b/);
  assert.doesNotMatch(html, /horizonenrollments\.csda@gmail\.com/i);
  assert.match(html, /Course Registration CSDA may use these details/);
  assert.match(html, /data\.operator && data\.operator\.contactEmail/);
  assert.match(html, /data-contact-email/);
});

test('success wording is storage-truthful and contains no unsupported reservation action', () => {
  assert.match(html, /Enrollment request saved/);
  assert.match(html, /securely saved/);
  assert.match(html, /does not reserve or confirm a seat/i);
  assert.doesNotMatch(html, />Reserve My Slot</i);
  assert.doesNotMatch(html, />Reserve a seat/i);
  assert.doesNotMatch(html, /your Term 1 seat is reserved/i);
});

test('submission buttons retain legible explicit colors in disabled and interaction states', () => {
  assert.match(html, /\.btn:disabled[\s\S]*background:#e5e7eb!important;color:#374151!important/);
  assert.match(html, /\.enroll-submit\{[\s\S]*background:var\(--berry\)!important;color:#fff!important/);
  assert.match(html, /\.enroll-submit:hover\{background:var\(--berry-dark\)!important\}/);
  assert.match(html, /\.enroll-submit:focus-visible[\s\S]*outline:3px solid/);
  const enrollRule = html.match(/\.enroll-submit\{([\s\S]*?)\}/);
  assert.ok(enrollRule);
  assert.doesNotMatch(enrollRule[1], /position\s*:\s*(fixed|sticky)/);
});

test('server errors are rendered as text rather than injected HTML', () => {
  assert.doesNotMatch(html, /errorBox\.innerHTML\s*=\s*result\.error/);
  assert.match(html, /errorBox\.textContent = result\.error/);
});
