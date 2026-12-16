'use strict';

const { PROGRAM, COLORS, escapeHtml, wrapHtml, detailRow, clean } = require('./email');

/* ── Reply routing ───────────────────────────────────────────────────────
   Every family reply — the deposit slip, a question, a cancellation — is
   expected at one address, and it is the address this app is registered to
   The Terminal under. Overridable by env so the school can move the inbox
   without a code change. */
const REPLY_TO_EMAIL = process.env.REPLY_TO_EMAIL || 'courseregistration.csda@gmail.com';

/**
 * The primary brand colour, read from the app's own palette rather than typed
 * in again here. `COLORS.ink` is the same token the site paints its
 * `.btn-primary` with (`--ink` in index.html) and the header band of every
 * email this file builds, so the pill matches the button the parent clicked.
 *
 * Change `--ink` / COLORS.ink and the button changes with it.
 */
const BRAND_PRIMARY = COLORS.ink;

/**
 * Pick the readable ink for a background: white on dark or saturated brand
 * colours, near-black on light or pastel ones. Computed with the WCAG 2.1
 * relative-luminance formula rather than eyeballed, so swapping the brand
 * token to a lighter colour cannot quietly produce white-on-white.
 *
 * At COLORS.ink (#221a3a) this returns #ffffff at a 16.45:1 ratio.
 */
function readableInk(background) {
  const hex = String(background || '').replace('#', '');
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return '#ffffff';
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  const channel = (start) => parseInt(full.slice(start, start + 2), 16) / 255;
  const lin = [0, 2, 4]
    .map(channel)
    .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  const luminance = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];

  /* Contrast ratio is (lighter + 0.05) / (darker + 0.05), so each candidate ink
     is measured against the background it would sit on. #18181B is the app's
     near-black; a pastel brand colour therefore gets dark text rather than an
     unreadable white, and a saturated one gets white. */
  const WHITE_L = 1;
  const INK_L = 0.0093; // relative luminance of #18181B
  const onWhite = (WHITE_L + 0.05) / (luminance + 0.05);
  const onInk = (luminance + 0.05) / (INK_L + 0.05);
  return onWhite >= onInk ? '#ffffff' : '#18181b';
}

/**
 * Build the mailto: that the "Reply to CSDA" pill points at.
 *
 * The subject repeats the one the email arrived with, down to the reference,
 * so the reply lands on the same thread in the school's inbox instead of
 * starting a new conversation nobody can link to a seat. The body pre-types the
 * two things a registrar needs first, because a parent typing from a phone in a
 * shop will not retype a reference from the subject line into the message.
 */
function replyToMailto({ address, subject, body }) {
  return 'mailto:' + address
    + '?subject=' + encodeURIComponent(subject)
    + '&body=' + encodeURIComponent(body);
}

/**
 * The pill itself.
 *
 * Email-safe markup: a table so Outlook cannot collapse it, an inline-block
 * anchor with the sizing the design asks for, and no `width` attribute on the
 * anchor so it shrinks with the 600px wrapper on a phone instead of overflowing
 * and forcing a horizontal scroll. `min-height:44px` keeps it a real tap target
 * on a touchscreen, which is how most parents will open this.
 */
function replyPill({ label, href }) {
  const bg = BRAND_PRIMARY;
  const fg = readableInk(bg);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;">
       <tr><td align="center">
         <a href="${href}"
            style="display:inline-block;box-sizing:border-box;width:100%;max-width:340px;
                   min-height:44px;line-height:1.2;padding:13px 28px;
                   border-radius:9999px;background:${bg};color:${fg};
                   font-size:15px;font-weight:700;text-align:center;
                   text-decoration:none;mso-padding-alt:0;">${escapeHtml(label)}</a>
       </td></tr>
     </table>`;
}

/**
 * The money block: gross tuition, the promo that was applied, the net payable,
 * and every tranche with its due date.
 *
 * The figures arrive pre-computed from lib/slip.js — the same arrays the PDF
 * slip is rendered from — so the email, the attachment and the Terminal report
 * cannot tell three different stories about one enrollment.
 */
function moneyBlock(money) {
  if (!money || !money.total) return '';
  const rows = [];
  rows.push(feeRow('Gross tuition', money.gross));
  if (money.discount > 0) {
    rows.push(feeRow('Discount applied'
      + (money.discountLabel ? ' — ' + money.discountLabel : ''), -money.discount, true));
  }
  (money.lines || [])
    .filter((line) => line.kind === 'note')
    .forEach((line) => rows.push(feeNote(line.label)));
  rows.push(feeRow('Net total payable', money.total, false, true));

  const schedule = (money.schedule || []).map((stage) => `<tr>
        <td style="padding:9px 12px;border-bottom:1px solid ${COLORS.line};font-size:13.5px;color:${COLORS.ink};">
          <strong>${stage.index}.</strong> ${escapeHtml(stage.pct + '%')}
        </td>
        <td style="padding:9px 12px;border-bottom:1px solid ${COLORS.line};font-size:13.5px;color:${COLORS.body};">
          ${escapeHtml(stage.due)}
          ${stage.note ? '<span style="display:block;font-size:12px;color:' + COLORS.muted + ';">' + escapeHtml(stage.note) + '</span>' : ''}
        </td>
        <td align="right" style="padding:9px 12px;border-bottom:1px solid ${COLORS.line};font-size:13.5px;font-weight:700;color:${COLORS.ink};white-space:nowrap;">
          PHP ${Number(stage.amount).toLocaleString('en-PH')}
        </td>
      </tr>`).join('');

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"
         style="margin:0 0 20px;border-collapse:collapse;background:#f7f7f4;
                border:1px solid #e4e0d6;border-radius:10px;">
       <tr><td style="padding:16px 16px 4px;">
         <p style="margin:0 0 2px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;
                   color:${COLORS.muted};font-weight:800;">Enrollment receipt &mdash; what you owe</p>
         <p style="margin:0 0 14px;font-size:13px;line-height:1.55;color:${COLORS.muted};">
           Nothing is due until a registrar has called to confirm the seat. These are
           the amounts and dates that were agreed on the form.
         </p>
       </td></tr>
       <tr><td style="padding:0 16px 14px;">
         <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
                style="border-collapse:collapse;">
           ${rows.join('')}
         </table>
       </td></tr>
       ${schedule ? `<tr><td style="padding:0 16px 6px;">
         <p style="margin:0 0 8px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;
                   color:${COLORS.muted};font-weight:800;">Payment schedule</p>
         <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
                style="border-collapse:collapse;background:#ffffff;border:1px solid #e4e0d6;border-radius:8px;">
           <tr>
             <td style="padding:8px 12px;font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:${COLORS.muted};font-weight:800;">Stage</td>
             <td style="padding:8px 12px;font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:${COLORS.muted};font-weight:800;">Due</td>
             <td align="right" style="padding:8px 12px;font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:${COLORS.muted};font-weight:800;">Amount</td>
           </tr>
           ${schedule}
         </table>
       </td></tr>` : ''}
     </table>`;
}

/** One money row. Negatives are shown as a subtraction, in the discount colour. */
function feeRow(label, amount, isDiscount, isTotal) {
  const value = Number(amount) || 0;
  const shown = (value < 0 ? '\u2212 PHP ' : 'PHP ')
    + Math.abs(value).toLocaleString('en-PH');
  const colour = isDiscount ? '#8a5a00' : COLORS.ink;
  return `<tr>
    <td style="padding:${isTotal ? '11px' : '9px'} 0;border-bottom:1px solid ${COLORS.line};
               font-size:${isTotal ? '14.5px' : '13.5px'};color:${COLORS.muted};">${escapeHtml(label)}</td>
    <td align="right" style="padding:${isTotal ? '11px' : '9px'} 0;
               border-bottom:1px solid ${COLORS.line};font-size:${isTotal ? '16px' : '14px'};
               font-weight:${isTotal ? '800' : '700'};color:${colour};white-space:nowrap;">${shown}</td>
  </tr>`;
}

/** A discount that changes what is billed without changing the number here. */
function feeNote(label) {
  return `<tr>
    <td colspan="2" style="padding:7px 0;border-bottom:1px solid ${COLORS.line};font-size:12.5px;
                           color:${COLORS.muted};">${escapeHtml('\u2022 ' + label)}</td>
  </tr>`;
}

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
function studentConfirmation(registration, money) {
  const {
    reference, studentName, grade, mode, parentEmail, studentEmail,
    discounts, siblingName, siblingGrade, quotedTotal,
    parentName, parentPhone, plan, planInstalments
  } = registration;
  const firstName = clean(studentName, 80).split(' ')[0] || 'there';
  /* Reply-To is the registrations address this app is filed under, not the
     parent's own. The step 4 instruction in this very email asks the parent to
     reply with a screenshot of the deposit; with Reply-To set to their own
     address that reply goes to themselves and the payment evidence never
     reaches the school. */
  const replyTo = REPLY_TO_EMAIL;

  /* The subject, in the format that survives Gmail's Primary tab: no leading
     bracketed tag, the words a parent recognises first, and the student's name
     where a scanner looks. The reference still rides at the end in
     parentheses — a registrar searching the inbox greps for that string — but
     it no longer opens the line, which is what pushes mail into Updates.
     The same string is reused by the pill's mailto: so a reply is threaded to
     the message it answers, and by the Terminal payload's initial_email. */
  const subject = `Your Homeschool Ads Enrollment — ${clean(studentName, 80)} (Ref ${reference})`;

  const replyHref = replyToMailto({
    address: REPLY_TO_EMAIL,
    subject,
    body: 'Hello CSDA Registrar Team,\n\nRegarding my enrollment (Reference: ' + reference + '):\n'
  });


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
       ${detailRow('Parent / guardian', parentName || '\u2014')}
       ${detailRow('Contact number', parentPhone || '\u2014')}
       ${detailRow('Contact email', parentEmail)}
       ${studentEmail ? detailRow('Student email', studentEmail) : ''}
       ${detailRow('Reference', reference)}
     </table>
     ${moneyBlock(money)}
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
     <p style="margin:0 0 10px;">
       Your slot is held. The order matters: <strong>call a registrar</strong>
       (${escapeHtml(PROGRAM.registrars[0].name)} on
       <a href="tel:${PROGRAM.registrars[0].dial}" style="color:${COLORS.green};font-weight:700;">${PROGRAM.registrars[0].phone}</a>,
       or ${escapeHtml(PROGRAM.registrars[1].name)} on
       <a href="tel:${PROGRAM.registrars[1].dial}" style="color:${COLORS.green};font-weight:700;">${PROGRAM.registrars[1].phone}</a>)
       to confirm the student, the term and the exact amount; <strong>then</strong>
       pay; <strong>then</strong> reply with the deposit slip. Each step is spelled
       out under <strong>How to pay</strong> below.
     </p>
     <div style="margin:0 0 18px;padding:12px 14px;border-radius:10px;background:#fdf3e7;
                 border-left:3px solid #d98324;color:#6b4318;font-size:13px;line-height:1.5;">
       <strong>Before you send money.</strong> Do not send money before you have spoken to a
       registrar. A seat is not verified until that call happens, and CSDA will never ask you
       to deposit to a personal account.
     </div>
     <!-- The account number is only ever here.
          It is deliberately not on the website: a public page that prints a bank
          account is a page a scammer can copy, and a family cannot tell a copied
          number from the real one. This email is the one place it appears, and it
          arrives only after a seat is reserved, addressed to the person who
          reserved it, with their own reference beside it. -->
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
            style="margin:0 0 20px;border-collapse:collapse;background:#f7f7f4;
                   border:1px solid #e4e0d6;border-radius:10px;">
       <tr><td style="padding:16px 16px 6px;">
         <p style="margin:0 0 2px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;
                   color:${COLORS.muted};font-weight:800;">How to pay, step by step</p>
         <p style="margin:0 0 14px;font-size:13px;line-height:1.55;color:${COLORS.muted};">
           These are the school's account details. They are sent here, and only
           here &mdash; you will never be asked to deposit to a personal account.
         </p>
         <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
                style="margin:0;border-collapse:collapse;">
           <tr>
             <td style="width:22px;vertical-align:top;padding:0 10px 10px 0;
                        font-size:13px;font-weight:800;color:${COLORS.green};">1.</td>
             <td style="vertical-align:top;padding:0 0 10px;font-size:14px;line-height:1.6;">
               <strong>Wait for the registrar's call.</strong>
               ${escapeHtml(PROGRAM.registrars[0].name)} or
               ${escapeHtml(PROGRAM.registrars[1].name)} will ring the number you
               left to confirm the student, the term and the exact amount. Nothing
               is due before that call &mdash; do not send money yet.
             </td>
           </tr>
           <tr>
             <td style="width:22px;vertical-align:top;padding:0 10px 10px 0;
                        font-size:13px;font-weight:800;color:${COLORS.green};">2.</td>
             <td style="vertical-align:top;padding:0 0 10px;font-size:14px;line-height:1.6;">
               <strong>Transfer the amount you agreed, to this account.</strong>
               <table role="presentation" cellpadding="0" cellspacing="0"
                      style="margin:8px 0 0;border-collapse:collapse;background:#fff;
                             border:1px solid #e4e0d6;border-radius:8px;width:100%;">
                 <tr><td style="padding:10px 12px;font-size:13px;line-height:1.7;color:${COLORS.ink};">
                   Bank: <strong>${escapeHtml(PROGRAM.payment.bank)}</strong><br>
                   Account name: <strong>${escapeHtml(PROGRAM.payment.accountName)}</strong><br>
                   Account number: <strong style="font-family:Menlo,Consolas,monospace;font-size:15px;letter-spacing:.08em;white-space:nowrap;">${escapeHtml(PROGRAM.payment.accountNumber)}</strong>
                 </td></tr>
               </table>
               <span style="display:block;margin-top:6px;font-size:12.5px;line-height:1.5;color:${COLORS.muted};">
                 Read the account number digit by digit against this email before
                 you confirm the transfer &mdash; 0000007820893, not 0000007820839.
               </span>
             </td>
           </tr>
           <tr>
             <td style="width:22px;vertical-align:top;padding:0 10px 10px 0;
                        font-size:13px;font-weight:800;color:${COLORS.green};">3.</td>
             <td style="vertical-align:top;padding:0 0 10px;font-size:14px;line-height:1.6;">
               <strong>Write this reference on the transfer.</strong>
               <span style="display:inline-block;margin-top:4px;padding:4px 9px;
                            background:#fff;border:1px solid #e4e0d6;border-radius:6px;
                            font-family:Menlo,Consolas,monospace;font-size:14px;
                            letter-spacing:.06em;">${escapeHtml(reference)}</span>
               <span style="display:block;margin-top:4px;font-size:12.5px;line-height:1.5;color:${COLORS.muted};">
                 Put it in the transfer's remarks field, and in the subject of the
                 email you send back. Without it a payment arrives with no way to
                 match it to a seat.
               </span>
             </td>
           </tr>
           <tr>
             <td style="width:22px;vertical-align:top;padding:0 10px 0 0;
                        font-size:13px;font-weight:800;color:${COLORS.green};">4.</td>
             <td style="vertical-align:top;padding:0;font-size:14px;line-height:1.6;">
               <strong>Reply to this email with a photo of the deposit slip.</strong>
               Reply, do not start a new email &mdash; the reply keeps your enrollment
               and the payment on the same thread. The school's acknowledgement of
               that reply is your receipt of having paid.
             </td>
           </tr>
         </table>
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
     <p style="margin:0 0 14px;">
       Questions? Just reply to this email &mdash; it reaches our registrations
       team directly, and your reference is already attached to it.
     </p>
     ${replyPill({ label: 'Reply to CSDA', href: replyHref })}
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
    `Parent:   ${parentName || '\u2014'}`,
    `Phone:    ${parentPhone || '\u2014'}`,
    `Email:    ${parentEmail}`,
    studentEmail && studentEmail !== parentEmail ? `Student email: ${studentEmail}` : null,
    `Term runs: ${PROGRAM.startDate} – ${PROGRAM.endDate}`,
    `Class links and Drive folders: by ${PROGRAM.materialsDate}`,
    `Schedule: ${PROGRAM.sessions} · ${PROGRAM.schedule}`,
    `Reference: ${reference}`,
    ``,
    // The receipt figures, mirrored from the same arrays the HTML block and the
    // PDF slip are built from, so the plain-text version never shows a
    // different amount to whoever ends up reading it on a terminal.
    money && money.total
      ? [``,
        `WHAT YOU OWE`,
        `Gross tuition:      PHP ${Number(money.gross).toLocaleString('en-PH')}`,
        money.discount > 0
          ? `Discount${money.discountLabel ? ' (' + money.discountLabel + ')' : ''}: -PHP ${Number(money.discount).toLocaleString('en-PH')}`
          : null,
        `Net total payable:  PHP ${Number(money.total).toLocaleString('en-PH')}`,
        ``,
        `PAYMENT SCHEDULE`,
        ...(money.schedule || []).map((stage) =>
          `  ${stage.index}. ${stage.pct}%  \u2014  ${stage.due}  \u2014  PHP ${Number(stage.amount).toLocaleString('en-PH')}`)
      ].filter((line) => line !== null).join('\n')
      : null,
    ``,
    `WHAT HAPPENS NEXT`,
    `Your slot is held. The order matters: call a registrar`,
    `(${PROGRAM.registrars[0].name} on ${PROGRAM.registrars[0].phone}, or`,
    `${PROGRAM.registrars[1].name} on ${PROGRAM.registrars[1].phone}) to confirm the`,
    `student, the term and the exact amount; then pay; then reply with the deposit`,
    `slip. Each step is spelled out under HOW TO PAY below.`,
    ``,
    `BEFORE YOU SEND MONEY: do not send money before you have spoken to a`,
    `registrar. A seat is not verified until that call happens, and CSDA will`,
    `never ask you to deposit to a personal account.`,
    ``,
    `HOW TO PAY, STEP BY STEP`,
    `These are the school's account details. They are sent here, and only here —`,
    `you will never be asked to deposit to a personal account.`,
    ``,
    `1. Wait for the registrar's call: ${PROGRAM.registrars[0].name} or`,
    `   ${PROGRAM.registrars[1].name} will ring to confirm the student, the term and`,
    `   the exact amount. Nothing is due before that call.`,
    `2. Transfer the agreed amount to:`,
    `      Bank:           ${PROGRAM.payment.bank}`,
    `      Account name:   ${PROGRAM.payment.accountName}`,
    `      Account number: ${PROGRAM.payment.accountNumber}`,
    `   Read the number digit by digit against this email before you confirm —`,
    `   0000007820893, not 0000007820839.`,
    `3. Write your reference on the transfer: ${reference}`,
    `   Put it in the remarks field, and in the subject of the email you send back.`,
    `4. Reply to THIS email with a photo of the deposit slip. Reply, do not start a`,
    `   new email — the reply keeps your enrollment and the payment on one thread,`,
    `   and the school's acknowledgement of that reply is your receipt.`,
    ``,
    `Questions? Reply to this email — it reaches the registrations team at`,
    `${REPLY_TO_EMAIL}, and your reference is already in the subject line.`,
    ``,
    `To reply from a device that makes replying awkward, open this link:`,
    replyHref,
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

module.exports = {
  schoolNotification, studentConfirmation, waitlistNotification,
  /* Exposed for tools/tests/receipt-sync.js: the reply address and the brand
     colour are promises about an inbox and a design system, and a promise
     nothing asserts against is not one worth keeping. */
  REPLY_TO_EMAIL, BRAND_PRIMARY, readableInk, replyToMailto
};
