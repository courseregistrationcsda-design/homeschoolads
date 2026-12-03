'use strict';

/**
 * Isolated Creative Digital Arts intake owned by Course Registration CSDA.
 *
 * Deploy this as a NEW Apps Script web app under its authorized Google account.
 * It uses only the separate spreadsheet configured in Script Properties and
 * does not call or modify existing H01 handlers, sheets, or triggers.
 */

const CDA_PROTOCOL_VERSION = 1;
const CDA_MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
const CDA_RATE_WINDOW_MS = 10 * 60 * 1000;
const CDA_EMAIL_SENDING_STALE_MS = 15 * 60 * 1000;
const CDA_MAX_EMAIL_ATTEMPTS = 3;
const CDA_VALID_INTERESTS = [
  'Term 1: Graphic Design',
  'Term 2: Digital Illustration',
  'Term 3: Motion Graphics',
  'Term 4: Video Editing'
];

const CDA_ENROLLMENT_HEADERS = [
  'request_id',
  'payload_hash',
  'reference',
  'received_at',
  'status',
  'student_name',
  'grade',
  'learning_mode',
  'program_term',
  'guardian_name',
  'guardian_phone',
  'guardian_email',
  'notes',
  'sibling_name',
  'sibling_grade',
  'payment_plan',
  'plan_installments',
  'quoted_total_php',
  'early_bird',
  'trial',
  'sibling_discount',
  'friend_offer',
  'consent_version',
  'consented_at',
  'guardian_attestation',
  'parent_email_status',
  'staff_email_status',
  'email_attempts',
  'last_email_attempt_at',
  'last_email_error',
  'source'
];

const CDA_NOTIFY_HEADERS = [
  'request_id',
  'payload_hash',
  'reference',
  'received_at',
  'status',
  'guardian_name',
  'guardian_phone',
  'guardian_email',
  'interest',
  'consent_version',
  'consented_at',
  'source'
];

function doGet() {
  const props = PropertiesService.getScriptProperties();
  return cdaJson_({
    ok: true,
    service: 'creative-digital-arts-intake',
    enabled:
      cdaTrue_(props.getProperty('CDA_SUBMISSIONS_ENABLED')) &&
      cdaTrue_(props.getProperty('CDA_PRIVACY_APPROVED')),
    version: CDA_PROTOCOL_VERSION
  });
}

function doPost(event) {
  let requestId = '';
  let action = '';
  try {
    const envelope = cdaVerifyEnvelope_(event && event.postData ? event.postData.contents : '');
    requestId = envelope.requestId;
    action = envelope.action;

    const result = action === 'enrollment'
      ? cdaProcessEnrollment_(envelope.data)
      : cdaProcessNotify_(envelope.data);

    console.log(JSON.stringify({ service: 'cda', action: action, requestId: requestId, result: 'stored' }));
    return cdaJson_(result);
  } catch (error) {
    const code = error && error.code ? error.code : 'INTERNAL_ERROR';
    console.error(JSON.stringify({ service: 'cda', action: action, requestId: requestId, result: 'rejected', code: code }));
    return cdaJson_({ ok: false, stored: false, requestId: requestId || undefined, code: code });
  }
}

/** Owner-only one-time setup. Run from the Apps Script editor before deployment. */
function setupCdaSheets() {
  const spreadsheet = cdaSpreadsheet_();
  cdaEnsureSheet_(spreadsheet, 'enrollments', CDA_ENROLLMENT_HEADERS, true);
  cdaEnsureSheet_(spreadsheet, 'notifyme', CDA_NOTIFY_HEADERS, true);
  console.log('CDA sheet schemas are ready.');
}

/** Owner-only trigger setup. Run only after retention and email policy approval. */
function installCdaMaintenanceTriggers() {
  ['retryFailedCdaEmails', 'purgeExpiredCdaRecords'].forEach(function (handler) {
    ScriptApp.getProjectTriggers().forEach(function (trigger) {
      if (trigger.getHandlerFunction() === handler) ScriptApp.deleteTrigger(trigger);
    });
  });
  ScriptApp.newTrigger('retryFailedCdaEmails').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('purgeExpiredCdaRecords').timeBased().everyDays(1).atHour(3).create();
}

function cdaVerifyEnvelope_(rawBody) {
  const props = PropertiesService.getScriptProperties();
  if (String(rawBody || '').length > 50000) cdaThrow_('INVALID_REQUEST');
  if (!cdaTrue_(props.getProperty('CDA_SUBMISSIONS_ENABLED'))) cdaThrow_('SUBMISSIONS_DISABLED');
  if (!cdaTrue_(props.getProperty('CDA_PRIVACY_APPROVED'))) cdaThrow_('SUBMISSIONS_DISABLED');

  const secret = String(props.getProperty('CDA_WEBHOOK_SECRET') || '');
  if (!cdaSecret_(secret)) cdaThrow_('SERVER_CONFIG_ERROR');

  let body;
  try {
    body = JSON.parse(String(rawBody || ''));
  } catch (error) {
    cdaThrow_('INVALID_REQUEST');
  }
  const encoded = String((body && body.payload) || '');
  const supplied = String((body && body.signature) || '');
  if (
    !/^[A-Za-z0-9_-]+$/.test(encoded) ||
    !/^[A-Za-z0-9_-]{43}$/.test(supplied) ||
    encoded.length > 30000
  ) cdaThrow_('INVALID_REQUEST');

  const expectedBytes = Utilities.computeHmacSha256Signature(
    'v1.' + encoded,
    secret,
    Utilities.Charset.UTF_8
  );
  const expected = Utilities.base64EncodeWebSafe(expectedBytes).replace(/=+$/g, '');
  if (!cdaConstantTimeEqual_(expected, supplied)) cdaThrow_('INVALID_SIGNATURE');

  let envelope;
  try {
    const decoded = Utilities.newBlob(Utilities.base64DecodeWebSafe(cdaPad64_(encoded)))
      .getDataAsString('UTF-8');
    envelope = JSON.parse(decoded);
  } catch (error) {
    cdaThrow_('INVALID_REQUEST');
  }

  if (!envelope || envelope.version !== CDA_PROTOCOL_VERSION) cdaThrow_('INVALID_REQUEST');
  if (!['enrollment', 'notify'].includes(envelope.action)) cdaThrow_('INVALID_REQUEST');
  if (!cdaUuid_(envelope.requestId)) cdaThrow_('INVALID_REQUEST');
  if (!envelope.data || envelope.data.requestId !== envelope.requestId) cdaThrow_('INVALID_REQUEST');
  if (!/^[a-f0-9]{64}$/.test(String(envelope.data.payloadHash || ''))) cdaThrow_('INVALID_REQUEST');

  const sentAt = new Date(envelope.timestamp).getTime();
  if (!Number.isFinite(sentAt) || Math.abs(Date.now() - sentAt) > CDA_MAX_CLOCK_SKEW_MS) {
    cdaThrow_('STALE_REQUEST');
  }

  const expectedVersion = String(props.getProperty('CDA_PRIVACY_NOTICE_VERSION') || '');
  const expectedRetention = Number(props.getProperty('CDA_DATA_RETENTION_DAYS') || 0);
  const policyUrl = String(props.getProperty('CDA_PRIVACY_POLICY_URL') || '');
  const staffEmail = String(props.getProperty('CDA_STAFF_EMAIL') || '');
  if (
    !expectedVersion ||
    /(?:pending|draft|placeholder|todo|tbd)/i.test(expectedVersion) ||
    !Number.isInteger(expectedRetention) ||
    expectedRetention < 1 ||
    !cdaHttpsUrl_(policyUrl) ||
    !cdaEmail_(staffEmail)
  ) cdaThrow_('SERVER_CONFIG_ERROR');

  const consentedAt = new Date(envelope.data.consentedAt).getTime();
  if (
    envelope.data.consentVersion !== expectedVersion ||
    Number(envelope.data.retentionDays) !== expectedRetention ||
    !Number.isFinite(consentedAt) ||
    Math.abs(sentAt - consentedAt) > CDA_MAX_CLOCK_SKEW_MS ||
    envelope.data.source !== 'creative-digital-arts-vercel'
  ) cdaThrow_('INVALID_CONSENT');

  return envelope;
}

function cdaProcessEnrollment_(data) {
  cdaValidateEnrollment_(data);
  const spreadsheet = cdaSpreadsheet_();
  const sheet = cdaEnsureSheet_(spreadsheet, 'enrollments', CDA_ENROLLMENT_HEADERS, false);
  const columns = cdaHeaderMap_(CDA_ENROLLMENT_HEADERS);

  const saved = cdaWithLock_(function () {
    const existing = cdaFindRequest_(sheet, data.requestId, CDA_ENROLLMENT_HEADERS);
    if (existing) {
      if (existing.values[columns.payload_hash - 1] !== data.payloadHash) {
        cdaThrow_('IDEMPOTENCY_CONFLICT');
      }
      return { duplicate: true, row: existing.row, values: existing.values };
    }

    cdaEnforceRate_(data.abuse, 'enrollment', 5);
    const reference = cdaReference_('CSDA');
    const now = new Date().toISOString();
    const row = [
      data.requestId,
      data.payloadHash,
      reference,
      now,
      'saved_pending_email',
      data.studentName,
      data.grade,
      data.mode,
      data.term,
      data.guardianName,
      data.guardianPhone,
      data.guardianEmail,
      data.notes || '',
      data.siblingName || '',
      data.siblingGrade || '',
      data.plan,
      data.planInstallments,
      data.quotedTotal,
      data.discounts && data.discounts.earlyBird === true,
      data.discounts && data.discounts.trial === true,
      data.discounts && data.discounts.sibling === true,
      data.discounts && data.discounts.friend === true,
      data.consentVersion,
      data.consentedAt,
      data.guardianAttestation === true,
      'pending',
      'pending',
      0,
      '',
      '',
      data.source
    ].map(cdaSheetCell_);
    sheet.appendRow(row);
    return { duplicate: false, row: sheet.getLastRow(), values: row };
  });

  if (saved.duplicate) return cdaEnrollmentResultFromRow_(saved.values, true);

  const reference = saved.values[columns.reference - 1];
  const delivery = cdaSendAndRecordEnrollment_(sheet, saved.row, data, reference, {
    parent: true,
    staff: true,
    attempts: 0
  });
  return {
    ok: true,
    stored: true,
    duplicate: false,
    requestId: data.requestId,
    reference: reference,
    parentEmailStatus: delivery.parent,
    staffEmailStatus: delivery.staff
  };
}

function cdaProcessNotify_(data) {
  cdaValidateNotify_(data);
  const spreadsheet = cdaSpreadsheet_();
  const sheet = cdaEnsureSheet_(spreadsheet, 'notifyme', CDA_NOTIFY_HEADERS, false);
  const columns = cdaHeaderMap_(CDA_NOTIFY_HEADERS);

  return cdaWithLock_(function () {
    const existing = cdaFindRequest_(sheet, data.requestId, CDA_NOTIFY_HEADERS);
    if (existing) {
      if (existing.values[columns.payload_hash - 1] !== data.payloadHash) {
        cdaThrow_('IDEMPOTENCY_CONFLICT');
      }
      return {
        ok: true,
        stored: true,
        duplicate: true,
        requestId: data.requestId,
        reference: existing.values[columns.reference - 1]
      };
    }

    cdaEnforceRate_(data.abuse, 'notify', 8);
    const reference = cdaReference_('NOTIFY');
    const row = [
      data.requestId,
      data.payloadHash,
      reference,
      new Date().toISOString(),
      'saved',
      data.guardianName,
      data.guardianPhone,
      data.guardianEmail,
      data.interest,
      data.consentVersion,
      data.consentedAt,
      data.source
    ].map(cdaSheetCell_);
    sheet.appendRow(row);
    return {
      ok: true,
      stored: true,
      duplicate: false,
      requestId: data.requestId,
      reference: reference
    };
  });
}

function cdaSendAndRecordEnrollment_(sheet, row, data, reference, options) {
  const props = PropertiesService.getScriptProperties();
  const staffEmail = String(props.getProperty('CDA_STAFF_EMAIL') || '').trim();
  const senderName = String(props.getProperty('CDA_SENDER_NAME') || 'Creative Digital Arts').trim();
  const policyUrl = String(props.getProperty('CDA_PRIVACY_POLICY_URL') || '').trim();
  const retentionDays = Number(props.getProperty('CDA_DATA_RETENTION_DAYS') || 0);
  if (
    !cdaEmail_(staffEmail) ||
    !cdaHttpsUrl_(policyUrl) ||
    !Number.isInteger(retentionDays) ||
    retentionDays < 1
  ) cdaThrow_('SERVER_CONFIG_ERROR');

  const currentAttempts = Number(options.attempts || 0);
  const attemptNumber = currentAttempts + 1;
  const attemptedAt = new Date().toISOString();
  let parent = options.parent ? 'sending' : String(options.parentStatus || 'sent');
  let staff = options.staff ? 'sending' : String(options.staffStatus || 'sent');
  const failures = [];

  // Reserve the selected deliveries before sending. If this state cannot be
  // persisted, do not send: an untracked send could be duplicated by a retry.
  try {
    cdaUpdateEnrollmentDelivery_(sheet, row, {
      status: 'saved_sending_email',
      parent: parent,
      staff: staff,
      attempts: attemptNumber,
      attemptedAt: attemptedAt,
      error: ''
    }, data.requestId);
  } catch (error) {
    console.error(JSON.stringify({ service: 'cda', requestId: data.requestId, code: 'STATUS_UPDATE_FAILED' }));
    return {
      parent: options.parent ? String(options.parentStatus || 'pending') : parent,
      staff: options.staff ? String(options.staffStatus || 'pending') : staff
    };
  }

  if (options.staff) {
    try {
      const staffMessage = cdaStaffMessage_(data, reference);
      MailApp.sendEmail({
        to: staffEmail,
        subject: staffMessage.subject,
        body: staffMessage.text,
        htmlBody: staffMessage.html,
        name: senderName,
        replyTo: data.guardianEmail
      });
      staff = 'sent';
    } catch (error) {
      staff = 'failed';
      failures.push('staff:failed');
    }
    cdaTryUpdateEnrollmentDelivery_(sheet, row, data.requestId, {
      status: 'saved_sending_email',
      parent: parent,
      staff: staff,
      attempts: attemptNumber,
      attemptedAt: attemptedAt,
      error: failures.join(';')
    });
  }

  if (options.parent) {
    try {
      const parentMessage = cdaParentMessage_(data, reference, policyUrl, retentionDays);
      MailApp.sendEmail({
        to: data.guardianEmail,
        subject: parentMessage.subject,
        body: parentMessage.text,
        htmlBody: parentMessage.html,
        name: senderName,
        replyTo: staffEmail
      });
      parent = 'sent';
    } catch (error) {
      parent = 'failed';
      failures.push('parent:failed');
    }
    cdaTryUpdateEnrollmentDelivery_(sheet, row, data.requestId, {
      status: 'saved_sending_email',
      parent: parent,
      staff: staff,
      attempts: attemptNumber,
      attemptedAt: attemptedAt,
      error: failures.join(';')
    });
  }

  const status = parent === 'sent' && staff === 'sent'
    ? 'saved_emails_sent'
    : parent === 'failed' && staff === 'failed'
      ? 'saved_email_failed'
      : ['pending', 'sending'].includes(parent) || ['pending', 'sending'].includes(staff)
        ? 'saved_email_pending'
        : 'saved_email_partial';

  cdaTryUpdateEnrollmentDelivery_(sheet, row, data.requestId, {
    status: status,
    parent: parent,
    staff: staff,
    attempts: attemptNumber,
    attemptedAt: attemptedAt,
    error: failures.join(';')
  });

  return { parent: parent, staff: staff };
}

function cdaTryUpdateEnrollmentDelivery_(sheet, row, requestId, state) {
  try {
    cdaUpdateEnrollmentDelivery_(sheet, row, state, requestId);
    return true;
  } catch (error) {
    console.error(JSON.stringify({ service: 'cda', requestId: requestId, code: 'STATUS_UPDATE_FAILED' }));
    return false;
  }
}

function cdaUpdateEnrollmentDelivery_(sheet, row, state, requestId) {
  const columns = cdaHeaderMap_(CDA_ENROLLMENT_HEADERS);
  cdaWithLock_(function () {
    let targetRow = row;
    if (requestId) {
      const currentId = String(sheet.getRange(targetRow, columns.request_id).getValues()[0][0] || '');
      if (currentId !== requestId) {
        const current = cdaFindRequest_(sheet, requestId, CDA_ENROLLMENT_HEADERS);
        if (!current) cdaThrow_('DELIVERY_ROW_NOT_FOUND');
        targetRow = current.row;
      }
    }
    sheet.getRange(targetRow, columns.status).setValue(state.status);
    sheet.getRange(targetRow, columns.parent_email_status).setValue(state.parent);
    sheet.getRange(targetRow, columns.staff_email_status).setValue(state.staff);
    sheet.getRange(targetRow, columns.email_attempts).setValue(state.attempts);
    sheet.getRange(targetRow, columns.last_email_attempt_at).setValue(state.attemptedAt);
    sheet.getRange(targetRow, columns.last_email_error).setValue(cdaSheetCell_(state.error));
  });
}

function cdaEnrollmentResultFromRow_(values, duplicate) {
  const map = cdaHeaderMap_(CDA_ENROLLMENT_HEADERS);
  return {
    ok: true,
    stored: true,
    duplicate: duplicate === true,
    requestId: values[map.request_id - 1],
    reference: values[map.reference - 1],
    parentEmailStatus: values[map.parent_email_status - 1] || 'unknown',
    staffEmailStatus: values[map.staff_email_status - 1] || 'unknown'
  };
}

function retryFailedCdaEmails() {
  const props = PropertiesService.getScriptProperties();
  if (
    !cdaTrue_(props.getProperty('CDA_SUBMISSIONS_ENABLED')) ||
    !cdaTrue_(props.getProperty('CDA_PRIVACY_APPROVED'))
  ) return;

  const spreadsheet = cdaSpreadsheet_();
  const sheet = cdaEnsureSheet_(spreadsheet, 'enrollments', CDA_ENROLLMENT_HEADERS, false);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const rows = sheet.getRange(2, 1, lastRow - 1, CDA_ENROLLMENT_HEADERS.length).getValues();
  const map = cdaHeaderMap_(CDA_ENROLLMENT_HEADERS);
  const now = Date.now();
  let handled = 0;

  rows.forEach(function (values, index) {
    if (handled >= 10) return;
    const parent = String(values[map.parent_email_status - 1] || '');
    const staff = String(values[map.staff_email_status - 1] || '');
    const attempts = Number(values[map.email_attempts - 1] || 0);
    const receivedAt = new Date(values[map.received_at - 1]).getTime();
    const attemptedAt = new Date(values[map.last_email_attempt_at - 1]).getTime();
    const activityAt = Number.isFinite(attemptedAt) ? attemptedAt : receivedAt;
    const stale = Number.isFinite(activityAt) && now - activityAt >= CDA_EMAIL_SENDING_STALE_MS;
    if (attempts >= CDA_MAX_EMAIL_ATTEMPTS) return;

    const retryable = function (status) {
      return status === 'failed' || (stale && (status === 'pending' || status === 'sending'));
    };
    const retryParent = retryable(parent);
    const retryStaff = retryable(staff);
    if (!retryParent && !retryStaff) return;

    const data = cdaEnrollmentDataFromRow_(values, map);
    cdaSendAndRecordEnrollment_(sheet, index + 2, data, values[map.reference - 1], {
      parent: retryParent,
      staff: retryStaff,
      parentStatus: parent,
      staffStatus: staff,
      attempts: attempts
    });
    handled += 1;
  });
}

function purgeExpiredCdaRecords() {
  const props = PropertiesService.getScriptProperties();
  // Collection switches must never block deletion: emergency shutdown or a
  // withdrawn approval stops new writes, but existing rows still need to age
  // out under the last configured positive retention period.
  const days = Number(props.getProperty('CDA_DATA_RETENTION_DAYS') || 0);
  if (!Number.isInteger(days) || days < 1) cdaThrow_('SERVER_CONFIG_ERROR');
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const spreadsheet = cdaSpreadsheet_();

  cdaWithLock_(function () {
    [
      ['enrollments', CDA_ENROLLMENT_HEADERS],
      ['notifyme', CDA_NOTIFY_HEADERS]
    ].forEach(function (definition) {
      const sheet = cdaEnsureSheet_(spreadsheet, definition[0], definition[1], false);
      const lastRow = sheet.getLastRow();
      if (lastRow < 2) return;
      const rows = sheet.getRange(2, 1, lastRow - 1, definition[1].length).getValues();
      const map = cdaHeaderMap_(definition[1]);
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        const time = new Date(rows[i][map.received_at - 1]).getTime();
        const status = map.status ? String(rows[i][map.status - 1] || '') : '';
        const attemptedAt = map.last_email_attempt_at
          ? new Date(rows[i][map.last_email_attempt_at - 1]).getTime()
          : NaN;
        const activelySending =
          status === 'saved_sending_email' &&
          Number.isFinite(attemptedAt) &&
          Date.now() - attemptedAt < CDA_EMAIL_SENDING_STALE_MS;
        if (!activelySending && Number.isFinite(time) && time < cutoff) sheet.deleteRow(i + 2);
      }
    });
  });
}

function cdaEnrollmentDataFromRow_(values, map) {
  return {
    requestId: values[map.request_id - 1],
    payloadHash: values[map.payload_hash - 1],
    studentName: values[map.student_name - 1],
    grade: values[map.grade - 1],
    mode: values[map.learning_mode - 1],
    term: values[map.program_term - 1],
    guardianName: values[map.guardian_name - 1],
    guardianPhone: values[map.guardian_phone - 1],
    guardianEmail: values[map.guardian_email - 1],
    notes: values[map.notes - 1],
    siblingName: values[map.sibling_name - 1],
    siblingGrade: values[map.sibling_grade - 1],
    plan: values[map.payment_plan - 1],
    planInstallments: values[map.plan_installments - 1],
    quotedTotal: values[map.quoted_total_php - 1],
    discounts: {
      earlyBird: values[map.early_bird - 1] === true,
      trial: values[map.trial - 1] === true,
      sibling: values[map.sibling_discount - 1] === true,
      friend: values[map.friend_offer - 1] === true
    }
  };
}

function cdaStaffMessage_(data, reference) {
  const subject = 'New Creative Digital Arts enrollment request · ' + reference;
  const rows = [
    ['Reference', reference],
    ['Student', data.studentName],
    ['Grade', data.grade],
    ['Mode', data.mode],
    ['Program / term', data.term],
    ['Parent / guardian', data.guardianName],
    ['Contact number', data.guardianPhone],
    ['Contact email', data.guardianEmail],
    ['Second child', data.siblingName ? data.siblingName + (data.siblingGrade ? ' · ' + data.siblingGrade : '') : '—'],
    ['Payment-plan preference', data.plan + ' · ' + data.planInstallments + ' payment(s)'],
    ['Website quote', 'PHP ' + Number(data.quotedTotal).toLocaleString('en-PH') + ' — verify before confirming'],
    ['Notes', data.notes || '—']
  ];
  const htmlRows = rows.map(function (row) {
    return '<tr><th align="left" style="padding:7px;border-bottom:1px solid #ddd">' + cdaHtml_(row[0]) +
      '</th><td style="padding:7px;border-bottom:1px solid #ddd">' + cdaHtml_(row[1]) + '</td></tr>';
  }).join('');
  const text = ['NEW ENROLLMENT REQUEST', 'This request is saved in the separate Creative Digital Arts Sheet.',
    'It does not reserve or confirm a seat.', ''].concat(rows.map(function (row) { return row[0] + ': ' + row[1]; })).join('\n');
  const html = '<div style="font-family:Arial,sans-serif;color:#221a3a;line-height:1.55">' +
    '<p style="color:#a54055;font-weight:700">NEW ENROLLMENT REQUEST</p>' +
    '<h1 style="font-size:22px">Staff review is required</h1>' +
    '<p>This request is saved in the separate Creative Digital Arts Sheet. It does <strong>not</strong> reserve or confirm a seat.</p>' +
    '<table style="border-collapse:collapse;width:100%">' + htmlRows + '</table>' +
    '<p>Contact the guardian to verify availability, pricing and next steps.</p></div>';
  return { subject: subject, text: text, html: html };
}

function cdaParentMessage_(data, reference, policyUrl, retentionDays) {
  const firstName = String(data.studentName || '').split(/\s+/)[0] || 'there';
  const subject = 'We received your Creative Digital Arts request · ' + reference;
  const text = [
    'REQUEST RECEIVED',
    '',
    'Hello ' + data.guardianName + ',',
    '',
    'The CSDA team received the Creative Digital Arts enrollment request for ' + data.studentName + '.',
    'This is a request for staff review. It does not reserve or confirm a seat.',
    '',
    'Reference: ' + reference,
    'Grade: ' + data.grade,
    'Mode: ' + data.mode,
    'Program / term: ' + data.term,
    '',
    'What happens next:',
    '1. A registrar reviews availability and the submitted details.',
    '2. The CSDA team contacts you using the phone number or email you provided.',
    '3. Do not send payment until the CSDA team confirms availability and the exact amount.',
    '',
    'The submitted data is retained for up to ' + retentionDays + ' days under the approved privacy notice:',
    policyUrl
  ].join('\n');
  const html = '<div style="font-family:Arial,sans-serif;color:#221a3a;line-height:1.6">' +
    '<p style="color:#a54055;font-weight:700">REQUEST RECEIVED</p>' +
    '<h1 style="font-size:22px">Thanks, ' + cdaHtml_(firstName) + '. Your request was saved.</h1>' +
    '<p>The CSDA team received the Creative Digital Arts enrollment request for <strong>' + cdaHtml_(data.studentName) + '</strong>.</p>' +
    '<p style="padding:12px;background:#fff4e8;border-left:4px solid #d98324"><strong>This does not reserve or confirm a seat.</strong> A registrar must review availability and contact you.</p>' +
    '<p><strong>Reference:</strong> ' + cdaHtml_(reference) + '<br>' +
    '<strong>Grade:</strong> ' + cdaHtml_(data.grade) + '<br>' +
    '<strong>Mode:</strong> ' + cdaHtml_(data.mode) + '<br>' +
    '<strong>Program / term:</strong> ' + cdaHtml_(data.term) + '</p>' +
    '<h2 style="font-size:17px">What happens next</h2><ol>' +
    '<li>A registrar reviews availability and the submitted details.</li>' +
    '<li>The CSDA team contacts you using the phone number or email you provided.</li>' +
    '<li>Do not send payment until the CSDA team confirms availability and the exact amount.</li>' +
    '</ol><p style="font-size:12px;color:#666">Submitted data is retained for up to ' + cdaHtml_(retentionDays) +
    ' days. <a href="' + cdaHtml_(policyUrl) + '">Read the approved privacy notice</a>.</p></div>';
  return { subject: subject, text: text, html: html };
}

function cdaValidateEnrollment_(data) {
  if (!data || !cdaUuid_(data.requestId)) cdaThrow_('INVALID_REQUEST');
  if (!/^[a-f0-9]{64}$/.test(String(data.payloadHash || ''))) cdaThrow_('INVALID_REQUEST');
  if (cdaText_(data.studentName, 100).length < 2) cdaThrow_('INVALID_REQUEST');
  if (!['Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10'].includes(data.grade)) cdaThrow_('INVALID_REQUEST');
  if (!['Online', 'Face to Face'].includes(data.mode)) cdaThrow_('INVALID_REQUEST');
  if (data.term !== 'Term 1: Graphic Design') cdaThrow_('INVALID_REQUEST');
  if (data.guardianAttestation !== true) cdaThrow_('INVALID_CONSENT');
  if (cdaText_(data.guardianName, 100).length < 2) cdaThrow_('INVALID_REQUEST');
  if (!cdaPhone_(data.guardianPhone) || !cdaEmail_(data.guardianEmail)) cdaThrow_('INVALID_REQUEST');
  if (!Number.isFinite(Number(data.quotedTotal)) || Number(data.quotedTotal) <= 0) cdaThrow_('INVALID_REQUEST');
  if (data.discounts && data.discounts.sibling === true) {
    if (cdaText_(data.siblingName, 100).length < 2) cdaThrow_('INVALID_REQUEST');
    if (!/^Grade (?:[4-9]|10)$/.test(String(data.siblingGrade || ''))) cdaThrow_('INVALID_REQUEST');
  }
  cdaValidateAbuse_(data.abuse);
}

function cdaValidateNotify_(data) {
  if (!data || !cdaUuid_(data.requestId)) cdaThrow_('INVALID_REQUEST');
  if (!/^[a-f0-9]{64}$/.test(String(data.payloadHash || ''))) cdaThrow_('INVALID_REQUEST');
  if (cdaText_(data.guardianName, 100).length < 2) cdaThrow_('INVALID_REQUEST');
  if (!cdaPhone_(data.guardianPhone) || !cdaEmail_(data.guardianEmail)) cdaThrow_('INVALID_REQUEST');
  if (!CDA_VALID_INTERESTS.includes(data.interest)) cdaThrow_('INVALID_REQUEST');
  cdaValidateAbuse_(data.abuse);
}

function cdaValidateAbuse_(abuse) {
  if (!abuse || !/^[a-f0-9]{32}$/.test(String(abuse.networkKey || ''))) cdaThrow_('INVALID_REQUEST');
  if (!/^[a-f0-9]{32}$/.test(String(abuse.contactKey || ''))) cdaThrow_('INVALID_REQUEST');
}

function cdaEnforceRate_(abuse, action, limit) {
  const properties = PropertiesService.getScriptProperties();
  const bucket = Math.floor(Date.now() / CDA_RATE_WINDOW_MS);
  [
    ['network', abuse.networkKey],
    ['contact', abuse.contactKey]
  ].forEach(function (entry) {
    const key = 'cda_rl:' + action + ':' + bucket + ':' + entry[0] + ':' + entry[1];
    const count = Number(properties.getProperty(key) || 0);
    if (count >= limit) cdaThrow_('RATE_LIMITED');
    properties.setProperty(key, String(count + 1));
  });

  const lastCleanup = Number(properties.getProperty('cda_rl_cleanup') || 0);
  if (Date.now() - lastCleanup > 60 * 60 * 1000) {
    const all = properties.getProperties();
    Object.keys(all).forEach(function (key) {
      if (key.indexOf('cda_rl:') !== 0) return;
      const parts = key.split(':');
      if (Number(parts[2]) < bucket - 6) properties.deleteProperty(key);
    });
    properties.setProperty('cda_rl_cleanup', String(Date.now()));
  }
}

function cdaSpreadsheet_() {
  const id = String(PropertiesService.getScriptProperties().getProperty('CDA_SPREADSHEET_ID') || '').trim();
  if (!id) cdaThrow_('SERVER_CONFIG_ERROR');
  try {
    return SpreadsheetApp.openById(id);
  } catch (error) {
    cdaThrow_('SHEET_NOT_FOUND');
  }
}

function cdaEnsureSheet_(spreadsheet, name, headers, create) {
  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet && create) sheet = spreadsheet.insertSheet(name);
  if (!sheet) cdaThrow_('SHEET_NOT_FOUND');

  if (sheet.getLastRow() === 0) {
    if (!create) cdaThrow_('SCHEMA_MISMATCH');
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return sheet;
  }

  const current = sheet.getRange(1, 1, 1, headers.length).getValues()[0].map(String);
  if (
    sheet.getLastColumn() !== headers.length ||
    current.join('\u001f') !== headers.join('\u001f')
  ) cdaThrow_('SCHEMA_MISMATCH');
  return sheet;
}

function cdaFindRequest_(sheet, id, headers) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const cell = sheet.getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(id)
    .matchEntireCell(true)
    .findNext();
  if (!cell) return null;
  const row = cell.getRow();
  return { row: row, values: sheet.getRange(row, 1, 1, headers.length).getValues()[0] };
}

function cdaWithLock_(callback) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) cdaThrow_('BUSY');
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

function cdaHeaderMap_(headers) {
  const map = {};
  headers.forEach(function (name, index) { map[name] = index + 1; });
  return map;
}

function cdaSheetCell_(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean' || typeof value === 'number') return value;
  const text = String(value).slice(0, 1000);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function cdaReference_(prefix) {
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  const random = Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
  return prefix + '-' + stamp + '-' + random;
}

function cdaJson_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function cdaThrow_(code) {
  const error = new Error(code);
  error.code = code;
  throw error;
}

function cdaConstantTimeEqual_(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    difference |= (left.charCodeAt(i % Math.max(left.length, 1)) || 0) ^
      (right.charCodeAt(i % Math.max(right.length, 1)) || 0);
  }
  return difference === 0;
}

function cdaPad64_(value) {
  let output = String(value || '');
  while (output.length % 4) output += '=';
  return output;
}

function cdaTrue_(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').trim().toLowerCase());
}

function cdaSecret_(value) {
  const candidate = String(value || '').trim();
  const placeholder =
    /^(?:replace[-_ ]?with|change[-_ ]?me|changeme|placeholder)/i.test(candidate) ||
    /[<>]/.test(candidate);
  return candidate.length >= 32 && !placeholder;
}

function cdaUuid_(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''));
}

function cdaText_(value, max) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max);
}

function cdaEmail_(value) {
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(String(value || ''));
}

function cdaHttpsUrl_(value) {
  const text = String(value || '');
  const match = text.match(/^https:\/\/([A-Za-z0-9.-]+)(?::\d+)?(?:[/?#][^\s]*)?$/);
  if (!match) return false;
  const hostname = match[1].toLowerCase();
  return (
    hostname !== 'localhost' &&
    hostname !== '127.0.0.1' &&
    !/\.(?:invalid|test|example)$/i.test(hostname) &&
    !/^(?:[^.]+\.)*example\.(?:com|net|org)$/i.test(hostname)
  );
}

function cdaPhone_(value) {
  const phone = String(value || '');
  return /^[+()\d][\d\s()\-]{5,}$/.test(phone) && (phone.match(/\d/g) || []).length >= 7;
}

function cdaHtml_(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
