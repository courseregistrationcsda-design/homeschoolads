'use strict';

/**
 * legalnav — does the legal path actually work when the page is loaded?
 *
 *   node tools/tests/legalnav.js        (needs jsdom: npm install --no-save jsdom)
 *
 * The structural checks in `legalcheck.js` prove the documents exist and are
 * linked. This proves the *page* puts them in front of a parent: load the real
 * index.html in a DOM, follow the footer link and the checkbox link, and confirm
 * the right screen is the visible one and the browser hash agrees.
 *
 * This is a substitute for a browser, not a replacement. jsdom does no layout, so
 * it cannot tell you a table overflows a 360px phone. It can tell you a link goes
 * nowhere, which is the failure that shipped.
 */

const fs = require('fs');
const path = require('path');

const ROOT = process.env.REPO || process.cwd();

let pass = 0;
let fail = 0;
const chk = (name, ok, got) => {
  if (ok) pass += 1;
  else {
    fail += 1;
    console.log('  FAIL', name, got === undefined ? '' : JSON.stringify(got));
  }
};

function loadDom() {
  let JSDOM;
  try {
    // eslint-disable-next-line global-require
    ({ JSDOM } = require('jsdom'));
  } catch (error) {
    console.log('\n  legalnav needs jsdom:  npm install --no-save jsdom\n');
    process.exit(2);
  }

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  return new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://csda.test/?splash=0',
    // The page reads the visitor's clock. Pin it so a phase-dependent screen
    // does not make this test fail in six months' time.
    beforeParse(window) {
      window.matchMedia = window.matchMedia || (() => ({
        matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}
      }));
      window.HTMLElement.prototype.scrollIntoView = function () {};
    }
  });
}

function visibleScreen(dom) {
  const shown = [...dom.window.document.querySelectorAll('.screen[data-screen]')]
    .filter((el) => !el.hidden);
  return shown.map((el) => el.dataset.screen);
}

async function main() {
  const dom = loadDom();
  const { window } = dom;
  const doc = window.document;
  await new Promise((r) => setTimeout(r, 250));

  console.log('\n  legalnav — following the links a parent would follow\n');

  /* 1. Home is what loads by default. */
  chk('home is visible on load', visibleScreen(dom).includes('home'), visibleScreen(dom));

  /* 2. The footer links exist and point at real screens. */
  const footerLinks = [...doc.querySelectorAll('footer .legal-links a')];
  chk('footer has three policy links', footerLinks.length === 3, footerLinks.length);

  const targets = footerLinks.map((a) => a.getAttribute('href').replace('#', ''));
  chk('footer links to terms', targets.includes('legal-terms'), targets);
  chk('footer links to refunds', targets.includes('legal-refunds'), targets);
  chk('footer links to privacy', targets.includes('legal-privacy'), targets);

  for (const id of targets) {
    chk(`#${id} is a screen element`, Boolean(doc.getElementById(id)), id);
  }

  /* 3. Navigating to each one shows it, and only it. */
  for (const id of targets) {
    window.location.hash = '#' + id;
    window.dispatchEvent(new window.HashChangeEvent('hashchange'));
    await new Promise((r) => setTimeout(r, 40));

    const shown = visibleScreen(dom);
    chk(`#${id} becomes the visible screen`, shown.length === 1 && shown[0] === id, shown);

    const el = doc.getElementById(id);
    const title = el.querySelector('.screen-title');
    chk(`#${id} has a readable title`, Boolean(title && title.textContent.trim().length > 4),
      title && title.textContent);
  }

  /* 4. The consent checkbox lives in the enrollment form, which is mounted on
        demand rather than present in the HTML. Drive the real path: open the
        Enroll screen the way a visitor does. */
  window.location.hash = '#enroll';
  window.dispatchEvent(new window.HashChangeEvent('hashchange'));
  await new Promise((r) => setTimeout(r, 200));

  const box = doc.getElementById('enroll-screen-body');
  chk('the enroll screen mounts its form', Boolean(box && box.querySelector('form')), box && box.innerHTML.length);
  chk('enroll screen is the visible one', visibleScreen(dom).includes('enroll'), visibleScreen(dom));

  const consent = doc.getElementById('enroll-consent');
  chk('the consent checkbox exists', Boolean(consent));
  chk('the consent checkbox is required', consent && consent.required === true);
  chk('the consent checkbox starts unticked', consent && consent.checked === false);

  const optional = doc.getElementById('enroll-photo');
  chk('the image opt-in is separate', Boolean(optional) && optional !== consent);
  chk('the image opt-in is not required', optional && optional.required === false);
  chk('the image opt-in starts unticked', optional && optional.checked === false);

  const consentLinks = [...(consent.closest('.consent') || doc).querySelectorAll('a[href^="#legal-"]')]
    .map((a) => a.getAttribute('href'));
  chk('consent links to all three documents',
    ['#legal-terms', '#legal-privacy', '#legal-refunds'].every((h) => consentLinks.includes(h)),
    consentLinks);

  /* 5. Submitting without consent must be refused by the page before any
        network call. Proven by the error text appearing and no fetch firing. */
  let fetched = 0;
  let lastBody = null;
  window.fetch = (url, opts) => {
    fetched += 1;
    try { lastBody = JSON.parse(opts && opts.body); } catch (e) { lastBody = null; }
    return Promise.reject(new Error('network disabled in test'));
  };

  const form = doc.getElementById('enroll-form');
  chk('the enrollment form exists', Boolean(form), 'missing');

  if (form) {
    // Fill only what the page checks in the DOM; the consent gate must fire
    // before any of it matters.
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 120));

    const err = doc.getElementById('enroll-error');
    chk('submitting without consent shows an error', err && err.hidden === false,
      err && err.textContent);
    chk('the error mentions the terms or guardian',
      err && /guardian|consent|terms/i.test(err.textContent || ''), err && err.textContent);
    chk('no request was sent', fetched === 0, fetched);

    /* Fill the required fields, then tick consent. The point is to prove the
       gate is the thing that was blocking — not that an empty form posts. */
    const set = (id, value) => {
      const el = doc.getElementById(id);
      if (el) { el.value = value; el.dispatchEvent(new window.Event('input', { bubbles: true })); }
    };
    /* Fill every field the page requires, so the only thing under test is the
       consent gate. A submission stopped by a missing grade proves nothing
       about consent — which is what an earlier version of this test did. */
    set('f-name', 'Ana Cruz');
    set('f-grade', 'Grade 5');
    set('f-mode', 'Online');
    set('f-parent-name', 'P Cruz');
    set('f-phone', '09171234567');
    /* One email field: the form asks for the address the family reads, not a
       separate student and parent address. 'f-parent' no longer exists. */
    set('f-email', 'ana@example.com');

    const missing = ['f-name', 'f-grade', 'f-mode', 'f-parent-name', 'f-phone', 'f-email']
      .filter((id) => !doc.getElementById(id));
    chk('there is exactly one email field',
      doc.querySelectorAll('#enroll-form input[type=email]').length === 1,
      doc.querySelectorAll('#enroll-form input[type=email]').length);
    chk('the required fields exist', missing.length === 0, missing);

    consent.checked = true;
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 250));
    chk('with consent ticked the gate lets it through', fetched > 0, fetched);

    if (fetched > 0) {
      chk('the request carries the consent record', lastBody && lastBody.consent
        && lastBody.consent.accepted === true, lastBody && lastBody.consent);
      chk('the consent record names the terms version',
        lastBody && lastBody.consent && lastBody.consent.termsVersion === '1.0',
        lastBody && lastBody.consent);
      chk('the marketing opt-in is not sent as true when unticked',
        lastBody && lastBody.consent && lastBody.consent.photoMarketing === false,
        lastBody && lastBody.consent);
    }
  }

  console.log('\n═══ ' + pass + ' passed, ' + fail + ' failed ═══');
  if (fail) console.log('\n  These are link and gate failures. No layout was checked.\n');
  window.close();
  process.exit(fail ? 1 : 0);
}

main().catch((error) => {
  console.error('\n  legalnav crashed:', error && error.message);
  process.exit(1);
});
