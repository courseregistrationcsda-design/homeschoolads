'use strict';

function text(value, max = 500) {
  return String(value || '').trim().slice(0, max);
}

function truthy(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').trim().toLowerCase());
}

function positiveInteger(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

function publicContactEmail(value) {
  const candidate = text(value, 254).toLowerCase();
  const match = candidate.match(/^[a-z0-9._%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})$/i);
  if (!match) return '';
  const domain = match[1].toLowerCase();
  const placeholderDomain =
    domain === 'localhost' ||
    /\.(?:invalid|test|example)$/i.test(domain) ||
    /^(?:[^.]+\.)*example\.(?:com|net|org)$/i.test(domain);
  return placeholderDomain ? '' : candidate;
}

function webhookSecret(value) {
  const candidate = text(value, 1000);
  const placeholder =
    /^(?:replace[-_ ]?with|change[-_ ]?me|changeme|placeholder)/i.test(candidate) ||
    /[<>]/.test(candidate);
  return candidate.length >= 32 && !placeholder ? candidate : '';
}

function httpsUrl(value) {
  try {
    const url = new URL(text(value, 2000));
    const hostname = url.hostname.toLowerCase();
    const reservedPlaceholder =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      /\.(?:invalid|test|example)$/i.test(hostname) ||
      /^(?:[^.]+\.)*example\.(?:com|net|org)$/i.test(hostname);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !reservedPlaceholder
    ) ? url.toString() : '';
  } catch (error) {
    return '';
  }
}

function origin(value) {
  try {
    const url = new URL(text(value, 1000));
    const localHttp =
      url.protocol === 'http:' &&
      ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname);
    return url.protocol === 'https:' || localHttp ? url.origin : '';
  } catch (error) {
    return '';
  }
}

function webhookUrl(value) {
  const raw = text(value, 2000);
  try {
    const url = new URL(raw);
    const deployment = url.pathname.match(/^\/macros\/s\/([A-Za-z0-9_-]+)\/exec$/);
    const placeholderDeployment = deployment &&
      /(?:replace[_-]?with|placeholder|your[_-]?deployment|deployment[_-]?id)/i.test(deployment[1]);
    const isAppsScript =
      url.protocol === 'https:' &&
      url.hostname === 'script.google.com' &&
      Boolean(deployment) &&
      !placeholderDeployment;
    const localAllowed =
      truthy(process.env.CDA_ALLOW_INSECURE_WEBHOOK) &&
      url.protocol === 'http:' &&
      ['127.0.0.1', 'localhost'].includes(url.hostname);
    return isAppsScript || localAllowed ? url.toString() : '';
  } catch (error) {
    return '';
  }
}

function getSubmissionConfig() {
  const allowedOrigin = origin(process.env.ALLOWED_ORIGIN);
  const scriptUrl = webhookUrl(process.env.CDA_APPS_SCRIPT_URL);
  const secret = webhookSecret(process.env.CDA_WEBHOOK_SECRET);
  const privacyPolicyUrl = httpsUrl(process.env.CDA_PRIVACY_POLICY_URL);
  const rawPrivacyVersion = text(process.env.CDA_PRIVACY_NOTICE_VERSION, 100);
  const privacyVersion = /(?:pending|draft|placeholder|todo|tbd)/i.test(rawPrivacyVersion)
    ? ''
    : rawPrivacyVersion;
  const retentionDays = positiveInteger(process.env.CDA_DATA_RETENTION_DAYS);
  const privacyApproved = truthy(process.env.CDA_PRIVACY_APPROVED);
  const publicEmail = publicContactEmail(process.env.CDA_PUBLIC_CONTACT_EMAIL);
  const switchedOn = truthy(process.env.CDA_SUBMISSIONS_ENABLED);

  const missing = [];
  if (!allowedOrigin) missing.push('ALLOWED_ORIGIN');
  if (!scriptUrl) missing.push('CDA_APPS_SCRIPT_URL');
  if (!secret) missing.push('CDA_WEBHOOK_SECRET');
  if (!publicEmail) missing.push('CDA_PUBLIC_CONTACT_EMAIL');
  if (!privacyApproved) missing.push('CDA_PRIVACY_APPROVED');
  if (!privacyPolicyUrl) missing.push('CDA_PRIVACY_POLICY_URL');
  if (!privacyVersion) missing.push('CDA_PRIVACY_NOTICE_VERSION');
  if (!retentionDays) missing.push('CDA_DATA_RETENTION_DAYS');
  if (!switchedOn) missing.push('CDA_SUBMISSIONS_ENABLED');

  return {
    allowedOrigin,
    scriptUrl,
    secret,
    privacyPolicyUrl,
    privacyVersion,
    retentionDays,
    privacyApproved,
    publicEmail,
    switchedOn,
    ready: missing.length === 0,
    missing
  };
}

function publicConfig(config = getSubmissionConfig()) {
  return {
    submissionsEnabled: config.ready,
    operator: {
      name: 'Course Registration CSDA',
      contactEmail: config.publicEmail
    },
    privacy: {
      approved: config.privacyApproved && Boolean(config.privacyPolicyUrl),
      policyUrl: config.privacyPolicyUrl,
      version: config.privacyVersion,
      retentionDays: config.retentionDays
    }
  };
}

module.exports = {
  getSubmissionConfig,
  publicConfig,
  truthy,
  positiveInteger,
  publicContactEmail,
  webhookSecret,
  origin,
  webhookUrl
};
