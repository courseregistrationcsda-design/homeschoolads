const { JSDOM } = require('jsdom');
(async () => {
  const dom = await JSDOM.fromURL('http://localhost:8131/?splash=0', {
    runScripts: 'dangerously', pretendToBeVisual: true, resources: 'usable'
  });
  await new Promise(r => setTimeout(r, 2500));
  const w = dom.window, doc = w.document;

  // Reach the enroll screen and mount the form.
  w.eval("show('enroll')");
  await new Promise(r => setTimeout(r, 300));
  const mounted = !!doc.getElementById('enroll-form');
  console.log('form mounted        :', mounted);

  if (mounted) {
    console.log('email fields        :', doc.querySelectorAll('#enroll-form input[type=email]').length);
    console.log('email label         :', doc.querySelector('label[for=f-email]')?.textContent);
    const help = doc.getElementById('f-email-help');
    console.log('helper text present :', !!help);
    console.log('save block present  :', !!doc.getElementById('save-block'));
    console.log('next block hidden   :', doc.getElementById('next-block')?.hidden);
  }

  // The save button's handler must exist and be callable without throwing.
  const saveBtn = doc.getElementById('save-shot');
  console.log('save button present :', !!saveBtn);

  // Simulate the success state to test revealNextStep.
  doc.getElementById('enroll-ref').textContent = 'Reference: CSDA-TEST-123';
  doc.getElementById('rc-student').textContent = 'Juan Dela Cruz';
  doc.getElementById('rc-total').textContent = 'PHP 3,600';
  w.eval('revealNextStep()');
  await new Promise(r => setTimeout(r, 100));
  const next = doc.getElementById('next-block');
  console.log('next revealed       :', !next.hidden);
  const mail = doc.getElementById('open-mail');
  console.log('mailto built        :', (mail?.getAttribute('href') || '').slice(0, 90));
  console.log('copy ref data       :', doc.getElementById('copy-ref')?.dataset.ref);

  dom.window.close();
})().catch(e => console.log('ERR', e.message));
