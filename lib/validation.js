'use strict';

const crypto = require('node:crypto');

const VALID_GRADES = ['Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10'];
const VALID_MODES = ['Online', 'Face to Face'];
const VALID_INTERESTS = [
  'Term 1: Graphic Design',
  'Term 2: Digital Illustration',
  'Term 3: Motion Graphics',
  'Term 4: Video Editing'
];
const PLAN_IDS = ['full', 'two', 'three'];
const PLAN_INSTALLMENTS = { full: 1, two: 2, three: 3 };

function clean(value, maxLength = 200) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function isValidEmail(value) {
  const email = clean(value, 254);
  if (!email || /[<>()[\],;:\\"]/u.test(email)) return false;
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/u.test(email);
}

function isValidPhone(value) {
  const phone = clean(value, 40);
  if (!/^[+()\d][\d\s()\-]{5,}$/u.test(phone)) return false;
  return (phone.match(/\d/g) || []).length >= 7;
}

function requestId(value) {
  const candidate = clean(value, 80).toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(candidate)
    ? candidate
    : '';
}

function makeRequestId() {
  return crypto.randomUUID();
}

function fingerprint(data) {
  const stable = { ...data };
  delete stable.consentedAt;
  delete stable.payloadHash;
  return crypto.createHash('sha256').update(JSON.stringify(stable)).digest('hex');
}

function normalizeDiscounts(value) {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    earlyBird: raw.earlyBird === true,
    trial: raw.trial === true,
    sibling: raw.sibling === true,
    friend: raw.friend === true
  };
}

function validateConsent(body, config, errors, guardianRequired) {
  if (guardianRequired && body.guardianAttestation !== true) {
    errors.guardianAttestation = 'Please confirm you are the parent, legal guardian, or authorized adult.';
  }
  if (body.privacyConsent !== true || clean(body.privacyVersion, 100) !== config.privacyVersion) {
    errors.privacyConsent = 'Please review and accept the approved privacy notice.';
  }
}

function validateEnrollment(body, config) {
  const id = requestId(body.requestId);
  const studentName = clean(body.studentName, 100);
  const grade = clean(body.grade, 20);
  const mode = clean(body.mode, 20);
  const guardianName = clean(body.guardianName, 100);
  const guardianPhone = clean(body.guardianPhone, 40);
  const guardianEmail = clean(body.guardianEmail, 254).toLowerCase();
  const notes = clean(body.notes, 300);
  const discounts = normalizeDiscounts(body.discounts);
  const siblingName = discounts.sibling ? clean(body.siblingName, 100) : '';
  const siblingGrade = discounts.sibling ? clean(body.siblingGrade, 20) : '';
  const plan = PLAN_IDS.includes(String(body.plan)) ? String(body.plan) : 'full';
  const totalNumber = Number(body.quotedTotal);
  const quotedTotal = Number.isFinite(totalNumber) && totalNumber > 0 && totalNumber <= 100000
    ? Math.round(totalNumber)
    : null;
  const errors = {};

  if (!id) errors.requestId = 'Please refresh the page and try again.';
  if (studentName.length < 2) errors.studentName = 'Please enter the student’s full name.';
  if (!VALID_GRADES.includes(grade)) errors.grade = 'Please choose a grade from 4 to 10.';
  if (!VALID_MODES.includes(mode)) errors.mode = 'Please choose Online or Face to Face.';
  if (guardianName.length < 2) errors.guardianName = 'Please enter the parent or guardian’s name.';
  if (!isValidPhone(guardianPhone)) errors.guardianPhone = 'Please enter a reachable contact number.';
  if (!isValidEmail(guardianEmail)) errors.guardianEmail = 'Please enter a valid parent or guardian email.';
  if (discounts.sibling && siblingName.length < 2) errors.siblingName = 'Please enter the second child’s full name.';
  if (discounts.sibling && !VALID_GRADES.includes(siblingGrade)) errors.siblingGrade = 'Please choose the second child’s grade.';
  if (!PLAN_IDS.includes(String(body.plan))) errors.plan = 'Please choose a payment-plan preference.';
  if (!quotedTotal) errors.quotedTotal = 'Please review the quoted total.';
  validateConsent(body, config, errors, true);

  const data = {
    requestId: id,
    studentName,
    grade,
    mode,
    guardianName,
    guardianPhone,
    guardianEmail,
    notes,
    discounts,
    siblingName,
    siblingGrade,
    plan,
    planInstallments: PLAN_INSTALLMENTS[plan],
    quotedTotal,
    term: 'Term 1: Graphic Design',
    guardianAttestation: true,
    consentVersion: config.privacyVersion,
    consentedAt: new Date().toISOString(),
    retentionDays: config.retentionDays,
    source: 'creative-digital-arts-vercel'
  };
  data.payloadHash = fingerprint(data);

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    data
  };
}

function validateNotify(body, config) {
  const id = requestId(body.requestId);
  const guardianName = clean(body.guardianName, 100);
  const guardianPhone = clean(body.guardianPhone, 40);
  const guardianEmail = clean(body.guardianEmail, 254).toLowerCase();
  const interest = clean(body.interest, 120);
  const errors = {};

  if (!id) errors.requestId = 'Please refresh the page and try again.';
  if (guardianName.length < 2) errors.guardianName = 'Please enter your name.';
  if (!isValidPhone(guardianPhone)) errors.guardianPhone = 'Please enter a reachable contact number.';
  if (!isValidEmail(guardianEmail)) errors.guardianEmail = 'Please enter a valid email address.';
  if (!VALID_INTERESTS.includes(interest)) errors.interest = 'Please choose a listed program or term.';
  validateConsent(body, config, errors, false);

  const data = {
    requestId: id,
    guardianName,
    guardianPhone,
    guardianEmail,
    interest,
    consentVersion: config.privacyVersion,
    consentedAt: new Date().toISOString(),
    retentionDays: config.retentionDays,
    source: 'creative-digital-arts-vercel'
  };
  data.payloadHash = fingerprint(data);

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    data
  };
}

module.exports = {
  VALID_GRADES,
  VALID_MODES,
  VALID_INTERESTS,
  clean,
  isValidEmail,
  isValidPhone,
  requestId,
  makeRequestId,
  fingerprint,
  validateEnrollment,
  validateNotify
};
