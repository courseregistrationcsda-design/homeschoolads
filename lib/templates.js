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
    detailRow('Term dates', PROGRAM.startDate + ' \u2013 ' + PROGRAM.endDate),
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
       Call the parent on <strong>${escapeHtml(parentPhone || 'the number below')}</strong> to
       confirm the slot, then send payment instructions. Enrollment is only final once
       payment is arranged over email.
     </p>
     <div style="margin:0 0 18px;padding:14px 16px;background:#fffbeb;border-left:4px solid #b45309;
                 border-radius:8px;font-size:13px;line-height:1.6;color:${COLORS.body};">
       <strong style="color:#8a5a00;">Enrollment slip attached.</strong>
       It carries the course, the fees, the discount applied, the total and the payment
       schedule — the same figures the family received, computed once.
     </div>
     <p style="margin:0 0 8px;font-weight:700;color:${COLORS.ink};">When the deposit slip arrives</p>
     <p style="margin:0 0 18px;">
       The family has been told to <strong>reply to their confirmation email</strong> with a
       photo of the deposit slip. When it reaches this inbox, reply to that thread with the
       photograph — the reply furnishes both sides, the family and this record, from a single
       message. Match the amount against <strong>${escapeHtml(reference)}</strong> before you
       acknowledge it.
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
    `Term runs: ${PROGRAM.startDate} \u2013 ${PROGRAM.endDate}`,
    `Submitted: ${submittedAt}`,
    discountLines.length ? `Pricing:  ${discountLines.join(' | ')}` : null,
    notes ? `Notes:    ${notes}` : null,
    ``,
    `Next step: call ${parentPhone || 'the parent'}, confirm the slot, send payment instructions.`,
    `Enrollment is final once payment is arranged over email.`,
    ``,
    `Enrollment slip attached — course, fees, discount, total and payment schedule.`,
    ``,
    `When the deposit slip arrives: the family replies to their confirmation email with a`,
    `photo. Reply to that thread with the photograph so both sides are furnished from one`,
    `message. Match the amount against ${reference} before acknowledging.`
  ]
    .filter((line) => line !== null)
    .join('\n');

  // reply here reaches the family
  return { to: 'school', subject, html, text, replyTo: parentEmail, reference };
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
  /* Reply-To points at the school, not back at the parent.
     The step 5 instruction in this very email asks the parent to reply with a
     screenshot of the deposit. With Reply-To set to the parent's own address
     that reply goes to the parent — the payment evidence never reaches the
     school, and the family thinks it did. */
  const replyTo = PROGRAM.email;

  /* The reference goes in the subject. It is the one string a registrar
     searches the inbox for, and a parent who calls about their seat with the
     subject line in front of them has it to hand. */
  const subject = `Enrolled · ${reference} · ${PROGRAM.term}`;

  const html = wrapHtml(
    subject,
    `<p style="margin:0 0 6px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;
               color:${COLORS.greenDark};font-weight:800;">Enrollment received</p>
     <h1 style="margin:0 0 14px;font-size:24px;line-height:1.2;color:${COLORS.ink};">
       You're on the list, ${escapeHtml(firstName)}!
     </h1>
     <p style="margin:0 0 18px;">
       Your slot for <strong>${escapeHtml(PROGRAM.term)}</strong> is reserved.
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
     <p style="margin:0 0 10px;">Your slot is held. These five steps, in this order:</p>
     <ol style="margin:0 0 16px;padding-left:20px;">
       <li style="margin-bottom:8px;">
         <strong>Call a registrar</strong> — ${PROGRAM.registrars[0].name} on
         <a href="tel:${PROGRAM.registrars[0].dial}" style="color:${COLORS.green};font-weight:700;">${PROGRAM.registrars[0].phone}</a>,
         or ${PROGRAM.registrars[1].name} on
         <a href="tel:${PROGRAM.registrars[1].dial}" style="color:${COLORS.green};font-weight:700;">${PROGRAM.registrars[1].phone}</a>.
       </li>
       <li style="margin-bottom:8px;">
         <strong>Confirm the student, the term and the exact amount</strong> with them.
       </li>
       <li style="margin-bottom:8px;">
         <strong>Only then deposit or transfer</strong> to the CSDA account below.
       </li>
       <li style="margin-bottom:8px;">
         <strong>Screenshot</strong> the deposit slip or the bank transfer receipt.
       </li>
       <li style="margin-bottom:8px;">
         <strong>Reply to this email</strong> with that screenshot attached, quoting your
         reference, so the payment can be matched to the seat.
       </li>
     </ol>
     <div style="margin:0 0 18px;padding:12px 14px;border-radius:10px;background:#fdf3e7;
                 border-left:3px solid #d98324;color:#6b4318;font-size:13px;line-height:1.5;">
       <strong>Before you send money.</strong> Do not send money before you have spoken to a
       registrar. A seat is not verified until that call happens, and CSDA will never ask you
       to deposit to a personal account.
     </div>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
            style="margin:0 0 20px;border-collapse:collapse;background:#f7f7f4;border-radius:10px;">
       <tr><td style="padding:12px 14px;">
         <p style="margin:0 0 4px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;
                   color:${COLORS.muted};font-weight:800;">Where the money goes</p>
         <p style="margin:0;font-size:14px;line-height:1.7;color:${COLORS.ink};">
           <strong>${escapeHtml(PROGRAM.payment.bank)}</strong><br>
           Account name: ${escapeHtml(PROGRAM.payment.accountName)}<br>
           Account number: <strong style="font-variant-numeric:tabular-nums;letter-spacing:.06em;">${escapeHtml(PROGRAM.payment.accountNumber)}</strong><br>
           Reference: <strong>${escapeHtml(reference)}</strong>
         </p>
       </td></tr>
     </table>
     <ol style="margin:0 0 20px;padding-left:20px;">
       <li style="margin-bottom:8px;">
         <strong>Refunds</strong> — applicable only before the 3rd session. A refund
         covers 50% of the tuition paid; the remaining 50% covers costs already committed
         for the term. Any promotional discount is waived and the tuition is recomputed at
         the PHP 650 per-session rate before the 50% is applied. From the 3rd session
         onward, no refund is due. To ask about a refund or a cancellation, call
         <a href="tel:${PROGRAM.registrars[0].dial}" style="color:${COLORS.green};font-weight:700;">${PROGRAM.registrars[0].phone}</a>
         (${PROGRAM.registrars[0].name}) or
         <a href="tel:${PROGRAM.registrars[1].dial}" style="color:${COLORS.green};font-weight:700;">${PROGRAM.registrars[1].phone}</a>
         (${PROGRAM.registrars[1].name}).
       </li>
       <li style="margin-bottom:8px;">
         <strong>Class links and Drive folders arrive by
         ${escapeHtml(PROGRAM.materialsDate)}</strong> — days before the first session on
         ${escapeHtml(PROGRAM.startDate)}, with the software to install. Nobody should be
         opening Discord for the first time at 3:30 on the day class starts.
       </li>
       <li style="margin-bottom:8px;">
         <strong>Your enrollment slip is attached.</strong> It restates the course, the fees,
         any discount, the total and the payment schedule exactly as quoted. Save it or
         print it — it is the document a registrar will match against.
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
    `Your slot for ${PROGRAM.term} is reserved.`,
    ``,
    `Student:  ${studentName}`,
    `Grade:    ${grade}`,
    `Mode:     ${mode}`,
    studentEmail ? `Email:    ${studentEmail}` : null,
    `Term runs: ${PROGRAM.startDate} – ${PROGRAM.endDate}`,
    `Class links and Drive folders: by ${PROGRAM.materialsDate}`,
    `Schedule: ${PROGRAM.sessions} · ${PROGRAM.schedule}`,
    `Reference: ${reference}`,
    ``,
    `WHAT HAPPENS NEXT — five steps, in this order`,
    `1. Call a registrar: ${PROGRAM.registrars[0].name} on ${PROGRAM.registrars[0].phone},`,
    `   or ${PROGRAM.registrars[1].name} on ${PROGRAM.registrars[1].phone}.`,
    `2. Confirm the student, the term and the exact amount with them.`,
    `3. Only then deposit or transfer.`,
    `4. Screenshot the deposit slip or the transfer receipt.`,
    `5. Reply to this email with that screenshot attached, quoting your reference.`,
    ``,
    `BEFORE YOU SEND MONEY: do not send money before you have spoken to a`,
    `registrar. A seat is not verified until that call happens, and CSDA will`,
    `never ask you to deposit to a personal account.`,
    ``,
    `WHERE THE MONEY GOES`,
    `Bank:           ${PROGRAM.payment.bank}`,
    `Account name:   ${PROGRAM.payment.accountName}`,
    `Account number: ${PROGRAM.payment.accountNumber}`,
    `Reference:      ${reference}`,
    ``,
    `Questions? Reply to this email — it reaches the registrations inbox.`,
    ``,
    PROGRAM.school,
    PROGRAM.address
  ].filter((line) => line !== null).join('\n');

  return {
    to: parentEmail,
    cc: studentEmail || undefined,
    subject,
    html,
    text,
    replyTo,
    reference
  };
}

/**
 * Email 3 — to the school when someone joins a Coming Soon waitlist.
 */
function waitlistNotification({ reference, name, phone, email, interest, submittedAt }) {
  // The reference goes in the subject, where a registrar scanning the inbox
  // sees it before opening anything.
  const subject = `[${reference || 'POOL'}] Pooled student — `
    + `${clean(name, 60) || 'name not given'} — ${clean(interest, 40)}`;

  const html = wrapHtml(
    subject,
    `<p style="margin:0 0 6px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;
               color:#b85c0e;font-weight:800;">Pooled student &mdash; term not open yet</p>
     <h1 style="margin:0 0 14px;font-size:23px;line-height:1.2;color:${COLORS.ink};">
       A student to call when this term opens
     </h1>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
            style="margin:0 0 18px;border-collapse:collapse;">
       ${detailRow('Reference', reference || '—')}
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
    `Reference: ${reference || '—'}`,
    `Student:  ${name || '—'}`,
    `Phone:    ${phone || '—'}`,
    `Email:    ${email}`,
    `Interest: ${interest}`,
    `Submitted: ${submittedAt}`,
    ``,
    `Call and email them when ${interest} opens for enrollment.`
  ].join('\n');

  return { to: 'school', subject, html, text, replyTo: email };  // reply reaches the parent
}

module.exports = { schoolNotification, studentConfirmation, waitlistNotification };
