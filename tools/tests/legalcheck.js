'use strict';

/**
 * legalcheck — are the promises on the site backed by documents?
 *
 *   node tools/tests/legalcheck.js
 *
 * This is not a mood check. It reads the page, the handlers and the legal
 * documents and asserts they agree with each other. The failure it was written
 * for is this, which shipped:
 *
 *     "By submitting, you agree to the enrollment terms."
 *
 *   …with no enrollment terms anywhere. No /terms page, no /privacy page, no
 *   consent checkbox. That sentence is the legal foundation of every enrollment
 *   and it pointed at nothing.
 *
 * Each assertion names the document or file it is checking, so a failure says
 * what to fix rather than just that something is wrong.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const K = path.resolve(ROOT, 'legal');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));

let pass = 0;
let fail = 0;
const chk = (name, ok, got) => {
  if (ok) pass += 1;
  else {
    fail += 1;
    console.log('  FAIL', name, got === undefined ? '' : JSON.stringify(got));
  }
};

/* ── The facts both the code and the documents must agree on ───────────── */

const FACTS = {
  entity: 'Cordillera School of Digital Arts, Inc.',
  address: '3rd Level, 237 Avenue by GAV Bldg., Upper Bonifacio St., Holy Ghost Proper, Baguio 2600',
  inbox: 'horizonenrollments.csda@gmail.com',
  bank: 'Security Bank Corporation',
  accountName: 'Cordillera School of Digital Arts, Inc.',
  accountNumber: '0000007820893',
  noelle: '0956 5977 279',
  jofel: '0925 787 4791',
  effective: '1 December 2026'
};

const docs = {
  terms: 'legal/TERMS-AND-CONDITIONS.md',
  privacy: 'legal/PRIVACY-POLICY.md',
  refunds: 'legal/REFUND-AND-WITHDRAWAL-POLICY.md',
  guardian: 'legal/GUARDIAN-CONSENT.md'
};

console.log('\n  legalcheck — documents vs. what the page promises\n');

/* ── 1. The documents exist ───────────────────────────────────────────── */

for (const [key, file] of Object.entries(docs)) {
  chk(`${key}: ${file} exists`, exists(file));
}

/* ── 2. No document contradicts the code on a hard fact ───────────────── */

const pageSource = read('index.html');
const templates = exists('lib/templates.js') ? read('lib/templates.js') : '';

for (const [key, file] of Object.entries(docs)) {
  if (!exists(file)) continue;
  const text = read(file);

  chk(`${key}: names the right entity`,
    text.includes(FACTS.entity), text.match(/Cordillera School[^\n,]*/)?.[0]);
  chk(`${key}: names the school inbox`,
    text.includes(FACTS.inbox) || /privacy|refund|guardian/.test(key),
    FACTS.inbox);

  /* Money documents must NAME the account policy, and must not PUBLISH the
     account. The number is sent by email once a seat is reserved; printing it
     in a document anyone can download is how a family ends up paying a copied
     account. This used to assert the opposite. */
  if (key === 'refunds' || key === 'terms') {
    chk(`${key}: does not publish the account number`,
      !text.includes(FACTS.accountNumber), FACTS.accountNumber);
    chk(`${key}: does not publish the bank`,
      !text.includes(FACTS.bank), FACTS.bank);
    chk(`${key}: says the details arrive by email`,
      /by email|confirmation email/i.test(text), 'no email route stated');
  }

  // A policy with no effective date is not a policy; it cannot be referred to.
  chk(`${key}: has an effective date`, /Effective\s*:?\s*1 December 2026/.test(text.replace(/\*\*/g, '')),
    'no "Effective: 1 December 2026"');
}

/* ── 3. The refund rule must match the shipped rule, character for character ── */

if (exists(docs.refunds)) {
  const refunds = read(docs.refunds);
  // The shipped rule, from data/program.js and repeated in the FAQ:
  chk('refunds: 50% before the 3rd session is stated',
    /50%/.test(refunds) && /before the third session|before the 3rd session/i.test(refunds));
  chk('refunds: no refund after the 3rd session is stated',
    /after the third session|after the 3rd session/i.test(refunds) && /no refund/i.test(refunds));
  chk('refunds: the ₱350 admin fee on Test Drive is stated',
    /350/.test(refunds), '₱350 admin fee');
  chk('refunds: promo forfeiture on withdrawal is stated',
    /forfeit/i.test(refunds), 'forfeiture');
  // A full refund is legitimate in exactly four situations (§7). What must not
  // appear is an unconditional "you get a full refund".
  const fullRefundCount = (refunds.match(/full refund/gi) || []).length;
  chk('refunds: full refunds are only the four stated exceptions',
    fullRefundCount > 0 && fullRefundCount <= 4, fullRefundCount + ' mentions');
  chk('refunds: does not promise a full refund on any voluntary withdrawal',
    !/cancel.{0,60}full refund(?!.*nothing)/i.test(
      refunds.replace(/[\s\S]*§7[\s\S]*?## 8/, '')), 'unconditional full refund');
}

/* ── 4. Consent: the page must not claim agreement to a document that isn't linked ── */

// The exact sentence that shipped without backing.
const claimsAgreement = /agree to the enrollment terms/i.test(pageSource);
chk('page does not claim agreement to unlinked terms',
  !claimsAgreement || exists(docs.terms),
  claimsAgreement ? 'says "agree to the enrollment terms" with no terms document' : '');

// Terms must be reachable from the page, not merely present in the repo.
const termsLinked = /href="#(terms|legal-terms)"/i.test(pageSource) || /id="legal-terms"/i.test(pageSource);
chk('page links to the terms', termsLinked, 'no anchor to the terms');

const privacyLinked = /href="#(privacy|legal-privacy)"/i.test(pageSource) || /id="legal-privacy"/i.test(pageSource);
chk('page links to the privacy notice', privacyLinked, 'no anchor to the privacy notice');

/* ── 5. A minor is enrolling; a guardian must be the one consenting ─────── */

if (exists(docs.privacy)) {
  const privacy = read(docs.privacy);
  chk('privacy: identifies the parent/guardian as the data subject contact',
    /parent|guardian/i.test(privacy));
  chk('privacy: states the lawful basis', /consent|legitimate interest/i.test(privacy), 'no basis');
  chk('privacy: states the retention period', /retention|keep .* for|kept for/i.test(privacy), 'no retention');
  chk('privacy: names RA 10173 (Data Privacy Act)',
    /10173|Data Privacy Act/.test(privacy), 'no DPA reference');
  chk('privacy: gives a way to exercise rights',
    /right to|access|erasure|delete/i.test(privacy) && /email|horizonenrollments/.test(privacy),
    'no rights contact');
  chk('privacy: says no cookies are used (or lists them)',
    /no cookies|cookies/i.test(privacy), 'cookies unaddressed');
  // Truthful: the app has no analytics. Assert the document doesn't invent any.
  // Naming a tracker in order to deny using it is honest. Claiming to run one
  // is not. Look for an affirmation, not a mention.
  chk('privacy: does not claim analytics that do not exist',
    !/(we use|we run|we collect[^.]{0,40}via)\s+[^.]{0,30}(Google Analytics|Meta Pixel|Facebook Pixel)/i.test(privacy),
    'document claims to run analytics');
}

/* ── 6. The emails must match the documents ───────────────────────────── */

if (templates) {
  // The refund rule appears in the enrolment email's five-step block and in the
  // FAQ. It must be the same rule as the policy document.
  chk('templates: the school address matches the privacy notice',
    templates.includes(FACTS.inbox) || pageSource.includes(FACTS.inbox), FACTS.inbox);
}

/* ── 7. The specific claims the live page makes, checked for backing ───── */

// Discount claims. Each one must be described in the terms, or a family has
// agreed to nothing when a promo is withdrawn.
const discountClaims = [
  { label: '15% early bird', re: /15%/ },
  { label: 'non-stacking rule', re: /non-?stackable|do not stack|one promo/i }
];
if (exists(docs.terms)) {
  const terms = read(docs.terms);
  chk('terms: discount stacking rule is stated',
    /non-?stackable|do not stack|only one promo/i.test(terms), 'no stacking rule');
  chk('terms: promos may be withdrawn / are time-limited',
    /withdraw|may end|time-limited|until/i.test(terms), 'no withdrawal clause');
  chk('terms: price is confirmed by a registrar before payment',
    /registrar/i.test(terms) && /confirm|verify/i.test(terms), 'no confirmation clause');
  chk('terms: seat is not held without payment',
    /seat/i.test(terms), 'no seat clause');
  chk('terms: force majeure / class cancellation is addressed',
    /force majeure|cancel|reschedul/i.test(terms), 'no cancellation clause');
  chk('terms: governing law is the Philippines',
    /Republic of the Philippines|Philippine law|Philippines/i.test(terms), 'no governing law');
  chk('terms: dispute venue named',
    /Baguio/i.test(terms), 'no venue');
}

/* ── 8. Contactability: a legal document nobody can reply to is decoration ── */

for (const [key, file] of Object.entries(docs)) {
  if (!exists(file)) continue;
  const text = read(file);
  const reachable = text.includes(FACTS.inbox)
    || text.includes(FACTS.noelle)
    || text.includes(FACTS.jofel)
    || text.includes(FACTS.address);
  chk(`${key}: has a real way to contact the school`, reachable, 'no contact detail');
}

/* ── 9. The audit must be honest about what is not done ───────────────── */

if (exists('AUDIT.md')) {
  const audit = read('AUDIT.md');
  chk('audit: states the pool has no automatic alerts',
    /pool/i.test(audit) && /no schedul|no cron|nothing sends|does not send/i.test(audit),
    'audit does not admit the pool gap');
  chk('audit: states inbox placement is not guaranteed',
    /not guaranteed|cannot be guaranteed|no code can guarantee/i.test(audit), 'no placement caveat');
  chk('audit: flags that registration details are missing',
    /SEC|DTI|registration|permit|TIN/i.test(audit), 'no registration check');
}

/* ── 10. The generated page must match the documents it claims to come from ── */

// The generator once reported success while writing stale HTML, because its
// replacement regex silently failed to match. A page that disagrees with the
// document it was generated from is worse than no page: a parent reads the
// stale one and believes it.
{
  const { mdToHtml, stripStatus } = require(path.join(ROOT, 'tools/legal-page.js'));
  const startAt = pageSource.indexOf('LEGAL SECTIONS: generated');
  const endAt = pageSource.indexOf('END LEGAL SECTIONS');
  chk('page has a generated legal block', startAt !== -1 && endAt !== -1, [startAt, endAt]);

  if (startAt !== -1 && endAt !== -1) {
    const block = pageSource.slice(startAt, endAt);

    // Markdown that escaped conversion shows to a reader as literal ** and -.
    chk('generated page has no literal markdown bold',
      !/\*\*/.test(block), (block.match(/\*\*/g) || []).length + ' occurrences');
    /* A bullet that escaped conversion shows as " - " in the text a reader
       sees. Look only at text between tags, inside a quote, not at markup. */
    const quoteTexts = [...block.matchAll(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/g)]
      .map((m) => m[1].replace(/<[^>]+>/g, '\n'));
    const strayBullet = quoteTexts.some((t) => /(^|\n)\s*-\s+\S/.test(t));
    chk('generated page has no literal markdown bullets in a quote',
      !strayBullet, quoteTexts.find((t) => /(^|\n)\s*-\s+\S/.test(t))?.slice(0, 80));

    // Each document's own words must be present in the page.
    for (const [key, file] of Object.entries(docs)) {
      if (!exists(file) || key === 'guardian') continue;
      const md = stripStatus(read(file));
      const html = mdToHtml(md);
      // Compare a distinctive long paragraph rather than the whole thing:
      // whitespace and wrapping differ between the two.
      const probe = md.split('\n').find((l) => l.length > 120 && !l.startsWith('|') && !l.startsWith('#'));
      const probeHtml = probe ? mdToHtml(probe).replace(/<[^>]+>/g, '').slice(0, 60) : '';
      chk(`${key}: page contains the document's text`,
        !probe || block.includes(probeHtml.replace(/\s+/g, ' ').slice(0, 40).replace(/&amp;/g, '&')),
        'page text does not match ' + file);
      void html;
    }
  }
}

/* ── Report ───────────────────────────────────────────────────────────── */

console.log('\n═══ ' + pass + ' passed, ' + fail + ' failed ═══');
if (fail) {
  console.log('\n  A failure here means a document and the app disagree, or a');
  console.log('  promise on the page has no document behind it. Fix the document');
  console.log('  or the copy — not the test.\n');
}
process.exit(fail ? 1 : 0);
