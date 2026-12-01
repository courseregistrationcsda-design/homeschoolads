'use strict';

const { PROGRAM, COLORS, escapeHtml, wrapHtml, detailRow, clean } = require('./email');

/**
 * Email 1 — to the school (horizonenrollments.csda@gmail.com)
 * The operational record of an enrollment.
 */
function schoolNotification(registration) {
  const {
    reference,
    studentName,
    grade,
    mode,
    parentEmail,
    studentEmail,
    notes,
    discounts,
    siblingName,
    siblingGrade,
    quotedTotal,
    submittedAt,
    parentName,
    parentPhone,
    plan,
    planInstalments
  } = registration;

  const discountLines = [];
  if (discounts && discounts.trial) {
    discountLines.push('Trial day — one session (fee credited to term fees if they continue)');
  } else if (discounts && discounts.friend) {
    discountLines.push('Bring-a-Friend walk-in — PHP 500 homeschooler + PHP 650 friend, same day');
  } else {
    if (discounts && discounts.earlyBird) discountLines.push('Early bird — 10% off (applied)');
    if (discounts && discounts.sibling) {
      discountLines.push('Sibling bundle — 10% off the 2nd child\u2019s single-term fee (applied)'
        + (siblingName ? ' — two students: ' + studentName + ' at regular rate, ' + siblingName + ' at 10% off' : '')
        + ' — quoted total covers BOTH students');
    }
  }
  if (quotedTotal) discountLines.push('Quoted total: PHP ' + Number(quotedTotal).toLocaleString('en-PH'));

  const subject = `New Enrollment — ${clean(studentName, 80)} (${clean(grade, 20)}) · ${reference}`;

  const rows = [
    detailRow('Reference', reference),
    detailRow('Student name', studentName),
    detailRow('Grade level', grade),
    detailRow('Learning mode', mode),
    siblingName
      ? detailRow('2nd child (sibling rate)', `${siblingName}${siblingGrade ? ' \u00b7 ' + siblingGrade : ''}`)
      : null,
    detailRow('Parent / guardian', parentName || '\u2014'),
    detailRow('Parent contact number', parentPhone || '\u2014'),
    detailRow('Parent / guardian email', parentEmail),
    studentEmail ? detailRow('Student email', studentEmail) : null,
    detailRow('Program', PROGRAM.term),
    detailRow('Schedule', `${PROGRAM.sessions} · ${PROGRAM.schedule}`),
    detailRow('Start date', PROGRAM.startDate),
    detailRow('Submitted', submittedAt)
  ];

  if (plan) {
    const planLabel = {
      full: 'Full payment (one payment)',
      two: 'Option 2 — two installments (50/50)',
      three: 'Option 3 — three stages (50/30/20)'
    }[plan] || plan;
    rows.push(detailRow('Payment plan', planLabel
      + (plan !== 'full' ? ' \u2014 1st installment due on registrar confirmation, not a fixed date' : '')));
  }
  if (discountLines.length) rows.push(detailRow('Pricing', discountLines.join(' · ')));
  if (notes) rows.push(detailRow('Notes from parent', notes));
  const renderedRows = rows.filter(Boolean).join('');

  const html = wrapHtml(
    subject,
    `<p style="margin:0 0 6px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;
               color:${COLORS.greenDark};font-weight:800;">New enrollment</p>
     <h1 style="margin:0 0 14px;font-size:24px;line-height:1.2;color:${COLORS.ink};">
       ${escapeHtml(studentName)} has reserved a slot
     </h1>
     <p style="margin:0 0 18px;">
       A new registration came in through the Creative Digital Arts Program ad
       for <strong>${escapeHtml(PROGRAM.term)}</strong>. The student has already received a
       confirmation email at <strong>${escapeHtml(parentEmail)}</strong>.
     </p>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
            style="margin:0 0 20px;border-collapse:collapse;">
       ${renderedRows}
     </table>
     <p style="margin:0 0 8px;font-weight:700;color:${COLORS.ink};">Next step</p>
     <p style="margin:0 0 18px;">
       Reply to this thread or write to the parent at
       <a href="mailto:${escapeHtml(parentEmail)}" style="color:${COLORS.greenDark};">
         ${escapeHtml(parentEmail)}</a>
       to confirm the slot and send payment instructions. Enrollment is only final once
       payment is arranged over email.
     </p>
     <p style="margin:0;padding:14px 16px;background:#f0fdf4;border-left:4px solid ${COLORS.green};
               border-radius:8px;font-size:13px;color:${COLORS.body};">
       Keep this email as the registration record for <strong>${escapeHtml(reference)}</strong>.
     </p>`
  );

  const text = [
    `NEW ENROLLMENT — ${reference}`,
    ``,
    `Student:  ${studentName}`,
    `Grade:    ${grade}`,
    `Mode:     ${mode}`,
    `Parent:   ${parentEmail}`,
    studentEmail ? `Student:  ${studentEmail}` : null,
    `Program:  ${PROGRAM.term}`,
    `Schedule: ${PROGRAM.sessions} · ${PROGRAM.schedule}`,
    `Start:    ${PROGRAM.startDate}`,
    `Submitted: ${submittedAt}`,
    discountLines.length ? `Pricing:  ${discountLines.join(' | ')}` : null,
    notes ? `Notes:    ${notes}` : null,
    ``,
    `Next step: confirm the slot and send payment instructions to the parent by email.`,
    `Enrollment is final once payment is arranged over email.`
  ]
    .filter((line) => line !== null)
    .join('\n');

  return { to: 'school', subject, html, text, replyTo: parentEmail };
}

/**
 * Email 2 — to the student / parent
 * Warm confirmation, clear next steps, no payment links yet.
 */
function studentConfirmation(registration) {
  const {
    reference, studentName, grade, mode, parentEmail, studentEmail,
    discounts, siblingName, siblingGrade, quotedTotal,
    parentName, parentPhone, plan, planInstalments
  } = registration;
  const firstName = clean(studentName, 80).split(' ')[0] || 'there';
  const replyTo = studentEmail || parentEmail;

  const subject = `You're enrolled! ${PROGRAM.term} — ${PROGRAM.school}`;

  const html = wrapHtml(
    subject,
    `<p style="margin:0 0 6px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;
               color:${COLORS.greenDark};font-weight:800;">Enrollment received</p>
     <h1 style="margin:0 0 14px;font-size:24px;line-height:1.2;color:${COLORS.ink};">
       You're on the list, ${escapeHtml(firstName)}!
     </h1>
     <p style="margin:0 0 18px;">
       Your slot for the <strong>${escapeHtml(PROGRAM.term)}</strong> is reserved.
       Here is everything you need to know before classes begin.
     </p>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
            style="margin:0 0 20px;border-collapse:collapse;">
       ${detailRow('Student', studentName)}
       ${detailRow('Grade level', grade)}
       ${siblingName
         ? detailRow('2nd child', `${siblingName}${siblingGrade ? ' \u00b7 ' + siblingGrade : ''}`)
         : ''}
       ${detailRow('Learning mode', mode)}
       ${detailRow('Program', PROGRAM.term)}
       ${detailRow('Starts', PROGRAM.startDate)}
       ${detailRow('Schedule', `${PROGRAM.sessions} · ${PROGRAM.schedule}`)}
       ${studentEmail ? detailRow('Student email', studentEmail) : ''}
       ${detailRow('Reference', reference)}
     </table>
     ${siblingName
       ? `<p style="margin:0 0 18px;padding:12px 14px;border-radius:10px;background:#f4f8ee;
                  border:1px solid #dbe9c8;color:#3f7d12;font-size:14px;line-height:1.55;">
            <strong>Sibling bundle applied.</strong> Two students are enrolled:
            ${escapeHtml(studentName)} at the regular rate and ${escapeHtml(siblingName)} at
            10% off the single-term fee.${quotedTotal
              ? ' The total of <strong>PHP ' + Number(quotedTotal).toLocaleString('en-PH')
                + '</strong> covers both students for the term.' : ''}
            Both seats are held under one reference and billed together over email.
          </p>`
       : ''}
     ${plan && plan !== 'full'
       ? `<p style="margin:0 0 16px;padding:12px 14px;border-radius:10px;background:#f7f7f2;
                  border:1px solid #e4e2d8;color:#4b5563;font-size:14px;line-height:1.55;">
            <strong style="color:${COLORS.ink};">Payment plan:</strong>
            ${plan === 'two'
              ? 'two installments of 50% each'
              : 'three stages \u2014 50%, then 30%, then 20%'}. The first installment is due
            once a registrar has called and confirmed your seat \u2014 <strong>nothing is due
            before then</strong>. We will email the exact amounts and dates, and issue a
            receipt for every payment.
          </p>`
       : ''}
     <p style="margin:0 0 10px;font-weight:700;color:${COLORS.ink};">What happens next</p>
     <ol style="margin:0 0 20px;padding-left:20px;">
       <li style="margin-bottom:8px;">
         <strong>A registrar will call you</strong> — we will ring
         ${parentPhone ? escapeHtml(parentPhone) : 'the number you gave us'} to confirm the
         enrollment and check that your details are correct. This is a required step.
       </li>
       <li style="margin-bottom:8px;">
         <strong>Payment instructions</strong> — we will email the details to
         ${escapeHtml(parentEmail)} within 1–2 days. Your slot is held in the meantime.
         Every payment is receipted.
       </li>
       <li style="margin-bottom:8px;">
         <strong>Payment confirms your seat</strong> — enrollment is final once payment is
         arranged over email.
       </li>
       <li style="margin-bottom:8px;">
         <strong>Refunds</strong> — applicable only before the 3rd session. A refund
         covers 50% of the tuition paid; the remaining 50% covers costs already committed
         for the term. Any promotional discount is waived and the tuition is recomputed at
         the PHP 650 per-session rate before the 50% is applied. From the 3rd session
         onward, no refund is due. To ask about a refund or a cancellation, call
         <a href="tel:+639257874791" style="color:${COLORS.green};font-weight:700;">0925 787 4791</a>
         and look for <strong>Noelle Quitos</strong> or <strong>Jofel Valencia</strong>.
       </li>
       <li style="margin-bottom:8px;">
         <strong>Online classes are confirmed before they begin</strong> — your online seat
         is confirmed by email and the class link is sent before ${escapeHtml(PROGRAM.startDate)}.
       </li>
       <li style="margin-bottom:8px;">
         <strong>Class link &amp; materials</strong> — sent before ${escapeHtml(PROGRAM.startDate)},
         along with which software to install.
       </li>
     </ol>
     <p style="margin:0 0 18px;">
       Questions? Just reply to this email — it reaches our registrations inbox directly.
     </p>
     <p style="margin:0 0 4px;color:${COLORS.ink};font-weight:700;">
       See you in class,<br>${escapeHtml(PROGRAM.school)}
     </p>
     <p style="margin:12px 0 0;font-size:13px;color:${COLORS.muted};">
       Keep this email — your reference is <strong>${escapeHtml(reference)}</strong>.
     </p>`
  );

  const text = [
    `ENROLLMENT RECEIVED`,
    ``,
    `Hi ${firstName},`,
    ``,
    `Your slot for the ${PROGRAM.term} is reserved.`,
    ``,
    `Student:  ${studentName}`,
    `Grade:    ${grade}`,
    `Mode:     ${mode}`,
    studentEmail ? `Email:    ${studentEmail}` : null,
    `Starts:   ${PROGRAM.startDate}`,
    `Schedule: ${PROGRAM.sessions} · ${PROGRAM.schedule}`,
    `Reference:${reference}`,
    ``,
    `WHAT HAPPENS NEXT`,
    `1. Payment instructions — we will email ${parentEmail} within 1-2 days.`,
    `2. Payment confirms your seat — enrollment is final once payment is arranged over email.`,
    `3. Class link & materials — sent before ${PROGRAM.startDate}.`,
    ``,
    `Questions? Reply to this email.`,
    ``,
    PROGRAM.school,
    PROGRAM.address
  ].filter((line) => line !== null).join('\n');

  return { to: parentEmail, cc: studentEmail || undefined, subject, html, text, replyTo };
}

/**
 * Email 3 — to the school when someone joins a Coming Soon waitlist.
 */
function waitlistNotification({ name, phone, email, interest, submittedAt }) {
  const subject = `Pooled student — ${clean(name, 60) || 'name not given'} — ${clean(interest, 40)}`;

  const html = wrapHtml(
    subject,
    `<p style="margin:0 0 6px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;
               color:#b85c0e;font-weight:800;">Pooled student &mdash; term not open yet</p>
     <h1 style="margin:0 0 14px;font-size:23px;line-height:1.2;color:${COLORS.ink};">
       A student to call when this term opens
     </h1>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
            style="margin:0 0 18px;border-collapse:collapse;">
       ${detailRow('Student', name || '—')}
       ${detailRow('Contact number', phone || '—')}
       ${detailRow('Email', email)}
       ${detailRow('Interest', interest)}
       ${detailRow('Submitted', submittedAt)}
     </table>
     <p style="margin:0;">
       Call ${escapeHtml(phone || 'the number above')} and email
       ${escapeHtml(email)} when ${escapeHtml(interest)} opens for enrollment.
     </p>`
  );

  const text = [
    `POOLED STUDENT — TERM NOT OPEN YET`,
    ``,
    `Student:  ${name || '—'}`,
    `Phone:    ${phone || '—'}`,
    `Email:    ${email}`,
    `Interest: ${interest}`,
    `Submitted: ${submittedAt}`,
    ``,
    `Call and email them when ${interest} opens for enrollment.`
  ].join('\n');

  return { to: 'school', subject, html, text, replyTo: email };
}

module.exports = { schoolNotification, studentConfirmation, waitlistNotification };
