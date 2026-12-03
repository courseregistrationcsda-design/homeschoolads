'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getSubmissionConfig,
  publicConfig,
  origin,
  publicContactEmail,
  webhookSecret,
  webhookUrl
} = require('../lib/config');

const ENV_KEYS = [
  'ALLOWED_ORIGIN',
  'CDA_APPS_SCRIPT_URL',
  'CDA_WEBHOOK_SECRET',
  'CDA_PUBLIC_CONTACT_EMAIL',
  'CDA_PRIVACY_POLICY_URL',
  'CDA_PRIVACY_NOTICE_VERSION',
  'CDA_DATA_RETENTION_DAYS',
  'CDA_PRIVACY_APPROVED',
  'CDA_SUBMISSIONS_ENABLED',
  'CDA_ALLOW_INSECURE_WEBHOOK'
];

function withEnv(values, callback) {
  const before = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, values);
  try {
    return callback();
  } finally {
    for (const key of ENV_KEYS) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  }
}

function validEnv(overrides = {}) {
  return {
    ALLOWED_ORIGIN: 'https://preview.example.test',
    CDA_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AbCdEf_123-xyz/exec',
    CDA_WEBHOOK_SECRET: 'a-dedicated-test-secret-that-is-longer-than-32-characters',
    CDA_PUBLIC_CONTACT_EMAIL: 'registration@csda.edu.ph',
    CDA_PRIVACY_POLICY_URL: 'https://privacy.csda-course-registration.ph/notice',
    CDA_PRIVACY_NOTICE_VERSION: '2027-01',
    CDA_DATA_RETENTION_DAYS: '120',
    CDA_PRIVACY_APPROVED: 'true',
    CDA_SUBMISSIONS_ENABLED: 'true',
    ...overrides
  };
}

test('complete approved HTTPS configuration is ready', () => {
  withEnv(validEnv(), () => {
    const config = getSubmissionConfig();
    assert.equal(config.ready, true);
    assert.deepEqual(config.missing, []);
    assert.equal(config.retentionDays, 120);
    assert.equal(config.allowedOrigin, 'https://preview.example.test');
  });
});

test('privacy and collection switches fail closed independently', () => {
  withEnv(validEnv({ CDA_PRIVACY_APPROVED: 'false' }), () => {
    const config = getSubmissionConfig();
    assert.equal(config.ready, false);
    assert.ok(config.missing.includes('CDA_PRIVACY_APPROVED'));
  });
  withEnv(validEnv({ CDA_SUBMISSIONS_ENABLED: 'false' }), () => {
    const config = getSubmissionConfig();
    assert.equal(config.ready, false);
    assert.ok(config.missing.includes('CDA_SUBMISSIONS_ENABLED'));
  });
});

test('placeholders cannot enable production collection', () => {
  withEnv(validEnv({
    CDA_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/REPLACE_WITH_NEW_DEPLOYMENT_ID/exec',
    CDA_WEBHOOK_SECRET: 'replace-with-a-dedicated-random-secret-at-least-32-characters',
    CDA_PUBLIC_CONTACT_EMAIL: 'pending-contact@example.invalid',
    CDA_PRIVACY_POLICY_URL: 'https://example.invalid/privacy-draft',
    CDA_PRIVACY_NOTICE_VERSION: 'pending-approval',
    CDA_DATA_RETENTION_DAYS: '0'
  }), () => {
    const config = getSubmissionConfig();
    assert.equal(config.ready, false);
    assert.ok(config.missing.includes('CDA_APPS_SCRIPT_URL'));
    assert.ok(config.missing.includes('CDA_WEBHOOK_SECRET'));
    assert.ok(config.missing.includes('CDA_PUBLIC_CONTACT_EMAIL'));
    assert.ok(config.missing.includes('CDA_PRIVACY_POLICY_URL'));
    assert.ok(config.missing.includes('CDA_PRIVACY_NOTICE_VERSION'));
    assert.ok(config.missing.includes('CDA_DATA_RETENTION_DAYS'));
  });
  withEnv(validEnv({ CDA_PRIVACY_POLICY_URL: 'https://school.example.org/privacy' }), () => {
    assert.ok(getSubmissionConfig().missing.includes('CDA_PRIVACY_POLICY_URL'));
  });
  assert.equal(webhookSecret('<dedicated random secret at least 32 characters>'), '');
});

test('allowed origins require HTTPS except loopback development', () => {
  assert.equal(origin('https://ads.example.test/path'), 'https://ads.example.test');
  assert.equal(origin('http://localhost:8000/path'), 'http://localhost:8000');
  assert.equal(origin('http://127.0.0.1:9000'), 'http://127.0.0.1:9000');
  assert.equal(origin('http://ads.example.test'), '');
  assert.equal(origin('javascript:alert(1)'), '');
});

test('public contact email rejects placeholders and reserved domains', () => {
  assert.equal(publicContactEmail('Registration@CSDA.edu.ph'), 'registration@csda.edu.ph');
  assert.equal(publicContactEmail('pending-contact@example.invalid'), '');
  assert.equal(publicContactEmail('team@school.example.org'), '');
  assert.equal(publicContactEmail('not-an-email'), '');
  withEnv(validEnv({ CDA_PUBLIC_CONTACT_EMAIL: '' }), () => {
    assert.ok(getSubmissionConfig().missing.includes('CDA_PUBLIC_CONTACT_EMAIL'));
  });
});

test('webhook URL accepts only Apps Script /exec unless explicit local-test override is on', () => {
  withEnv({}, () => {
    assert.equal(
      webhookUrl('https://script.google.com/macros/s/AbCdEf_123-xyz/exec'),
      'https://script.google.com/macros/s/AbCdEf_123-xyz/exec'
    );
    assert.equal(webhookUrl('https://script.google.com/macros/s/AbCdEf_123-xyz/dev'), '');
    assert.equal(webhookUrl('https://example.test/macros/s/id/exec'), '');
    assert.equal(webhookUrl('http://127.0.0.1:9999/webhook'), '');
  });
  withEnv({ CDA_ALLOW_INSECURE_WEBHOOK: 'true' }, () => {
    assert.equal(
      webhookUrl('http://127.0.0.1:9999/webhook'),
      'http://127.0.0.1:9999/webhook'
    );
  });
});

test('public configuration exposes privacy metadata but no operational secret or webhook URL', () => {
  withEnv(validEnv(), () => {
    const output = publicConfig(getSubmissionConfig());
    assert.deepEqual(output, {
      submissionsEnabled: true,
      operator: {
        name: 'Course Registration CSDA',
        contactEmail: 'registration@csda.edu.ph'
      },
      privacy: {
        approved: true,
        policyUrl: 'https://privacy.csda-course-registration.ph/notice',
        version: '2027-01',
        retentionDays: 120
      }
    });
    const serialized = JSON.stringify(output);
    assert.doesNotMatch(serialized, /dedicated-test-secret/);
    assert.doesNotMatch(serialized, /script\.google\.com/);
  });
});
