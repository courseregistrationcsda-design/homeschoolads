'use strict';

/**
 * Reference numbers — one place, because a registrar reads them aloud.
 *
 * The prefix tells whoever opens the inbox what they are holding, before they
 * have opened it. That is the whole point: a `.jpg` of a bank slip arrives with
 * no subject line at all, and "is this an enrollment or a waitlist request?" is
 * the first question. It should be answerable from the reference alone.
 *
 *   CSDA-  an enrollment
 *   POOL-  a place in the pool for a term that has not opened yet
 *
 * CSDA- is kept for enrollment on purpose. It is already printed on references
 * handed to families, and changing a prefix somebody may read down a phone line
 * buys nothing. POOL- is new because the pool used to issue no reference at all,
 * so a waitlist request could only be identified by name and phone.
 */

const PREFIX = {
  enroll: 'CSDA',
  pool: 'POOL'
};

/**
 * <PREFIX>-<base36 time>-<4 random>
 *
 * Short enough to read over the phone, and the time component means two
 * references minted the same second still differ.
 */
function makeReference(kind) {
  const prefix = PREFIX[kind] || PREFIX.enroll;
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  const rand = Math.random().toString(36).toUpperCase().slice(2, 6);
  return `${prefix}-${stamp}-${rand}`;
}

/** What a reference is, for the registrar SOP and the reply templates. */
function describeReference(reference) {
  const prefix = String(reference || '').split('-')[0].toUpperCase();
  if (prefix === PREFIX.pool) return 'pool';
  if (prefix === PREFIX.enroll) return 'enrollment';
  return 'unknown';
}

/** The same digits, dialable, under the Philippine leading-zero rule. */
function toDial(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('0') ? '+63' + digits.slice(1) : '+' + digits;
}

module.exports = { PREFIX, makeReference, describeReference, toDial };
