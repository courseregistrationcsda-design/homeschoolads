/* contest — the contact and payment facts, on every surface that states them.

   A registrar is a number beside a name and their own tap-to-call link. Money
   only moves after a call. The bank account is byte-identical on the page, in
   both emails and in the brochure. Reference prefixes tell a registrar what
   they are holding before they open it.

   Run from the repo root with the app served on :8000:
     node tools/tests/contest.js
   Override with CHROME=, PUPPETEER=, BASE= and REPO= if yours differ. */

const puppeteer=require(process.env.PUPPETEER || 'puppeteer-core'); const fs=require('fs'); const path=require('path');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const ROOT=process.env.REPO || path.resolve(__dirname,'../..');
let pass=0,fail=0; const chk=(n,c,g)=>{c?pass++:(fail++,console.log('  FAIL',n,JSON.stringify(g)));};
const NOELLE='0956 5977 279', JOFEL='0925 787 4791';
const BANK='Security Bank Corporation', ACCT='0000007820893';
const ACCT_NAME='Cordillera School of Digital Arts, Inc.';

(async()=>{
 // 1. the page
 const b=await puppeteer.launch({executablePath: process.env.CHROME || '/tmp/chromium',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage(); await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto((process.env.BASE || 'http://localhost:8000') + '/?splash=0',{waitUntil:'networkidle0'}); await wait(1500);

 const cfg=await p.evaluate(()=>CONFIG.contacts.map(c=>({n:c.name,p:c.phone,d:c.dial})));
 chk('two registrars in CONFIG', cfg.length===2, cfg.length);
 chk('Noelle record', cfg[0].n==='Noelle Quitos'&&cfg[0].p===NOELLE, cfg[0]);
 chk('Jofel record', cfg[1].n==='Jofel Valencia'&&cfg[1].p===JOFEL, cfg[1]);
 chk('numbers differ', cfg[0].p!==cfg[1].p);
 // the display number and the tel: link must agree, under the +63 rule
 const dialOk=cfg.every(c=>{
   const digits=c.p.replace(/\D/g,'');
   return c.d==='+63'+digits.slice(1);
 });
 chk('display number and dial agree', dialOk, cfg);

 // 2. Help card: one tap target per registrar
 await p.evaluate(()=>show('help',{})); await wait(500);
 const lines=await p.evaluate(()=>[...document.querySelectorAll('.contact-card__line')].map(a=>({
   href:a.getAttribute('href'),
   num:a.querySelector('.contact-card__line-n').textContent.trim(),
   who:a.querySelector('.contact-card__line-who').textContent.trim(),
   aria:a.getAttribute('aria-label')
 })));
 chk('two call rows', lines.length===2, lines.length);
 chk('row 1 is Noelle', lines[0].num===NOELLE&&lines[0].who==='Noelle Quitos'&&lines[0].href==='tel:+639565977279', lines[0]);
 chk('row 2 is Jofel', lines[1].num===JOFEL&&lines[1].who==='Jofel Valencia'&&lines[1].href==='tel:+639257874791', lines[1]);
 chk('row aria names the person', /Noelle Quitos/.test(lines[0].aria)&&/Jofel/.test(lines[1].aria), lines.map(l=>l.aria));

 // 3. no surface in the page may pair one number with both names
 const pageBad=await p.evaluate(()=>{
   const t=document.body.textContent;
   return /look for Noelle Quitos or Jofel Valencia/.test(t) ||
          /Noelle Quitos or Jofel Valencia/.test(t);
 });
 chk('no "one number, two names" sentence', !pageBad);

 // 4. Fees: how-to-pay accordion
 await p.evaluate(()=>show('fees',{})); await wait(400);
 await p.click('[data-acc="howtopay"]'); await wait(500);
 const pay=await p.evaluate(()=>{
   const box=document.getElementById('acc-howtopay');
   const txt=box.textContent.replace(/\s+/g,' ');
   return {
     txt,
     steps:[...box.querySelectorAll('.pay-steps li')].map(li=>li.textContent.trim()),
     warnFirst:box.firstElementChild.classList.contains('pay-warn'),
     warn:box.querySelector('.pay-warn').textContent
   };
 });
 chk('five steps', pay.steps.length===5, pay.steps.length);
 chk('step 1 names both registrars and numbers',
     pay.steps[0].includes(NOELLE)&&pay.steps[0].includes(JOFEL)&&/Noelle/.test(pay.steps[0])&&/Jofel/.test(pay.steps[0]), pay.steps[0]);
 chk('call before deposit in Fees',
     pay.txt.indexOf('Call the registrar')>-1 && pay.txt.indexOf('Call the registrar')<pay.txt.indexOf('Only then deposit'));
 chk('warning is the first thing', pay.warnFirst);
 chk('anti-fraud promise', /never ask you to deposit to a personal account/.test(pay.warn), pay.warn);
 /* The account number is deliberately NOT on the public Fees tab any more: a
    page that prints a bank account is a page a scammer can copy, and a family
    cannot tell a copied number from the real one. It is in the confirmation
    email instead, with the family's own reference beside it. So the assertion
    is the reverse of what it used to be. */
 /* Nothing that identifies the account appears on this page: not the number,
    not the account name, not the bank. A public page that lists them is a page
    a scammer can copy, and a family cannot tell a copied number from the real
    one. The confirmation email carries all three. */
 chk('account number is not published in Fees', !pay.txt.includes(ACCT), ACCT);
 chk('account name is not published in Fees', !pay.txt.includes(ACCT_NAME), ACCT_NAME);
 chk('bank name is not published in Fees', !pay.txt.includes(BANK), BANK);
 chk('Fees says where the details come from',
     /confirmation email/.test(pay.txt), pay.txt.slice(0, 240));
 chk('Fees no longer points at an account "below"',
     !/account below/i.test(pay.txt));
 chk('no errors', errs.length===0, errs);
 await b.close();

 // 5. the emails, straight from the templates
 const T=require(path.join(ROOT,'lib/templates.js'));
 const reg={studentName:'Ana Cruz',grade:'Grade 5',mode:'Online',parentEmail:'p@example.com',
            parentName:'P',parentPhone:'09171234567',plan:'full',planInstalments:1,
            quotedTotal:3600,reference:'CSDA-ABC-1234'};
 const pair=T.studentConfirmation(reg); const mail=Array.isArray(pair)?pair[0]:pair;
 const h=mail.html, t=mail.text;

 chk('Reply-To is the school inbox', mail.replyTo==='horizonenrollments.csda@gmail.com', mail.replyTo);
 chk('Reply-To is NOT the parent', mail.replyTo!=='p@example.com', mail.replyTo);
 chk('email: both numbers', h.includes(NOELLE)&&h.includes(JOFEL));
 chk('email: both names', /Noelle Quitos/.test(h)&&/Jofel Valencia/.test(h));
 chk('email: bank name', h.includes(BANK));
 chk('email: account name', h.includes(ACCT_NAME));
 chk('email: account number', h.includes(ACCT));
 chk('email: call before deposit', h.indexOf('Call a registrar')<h.indexOf('Only then deposit'));
 chk('email: warning before bank', h.indexOf('Before you send money')<h.indexOf(BANK));
 chk('email: asks for a reply with the screenshot', /Reply to this email<\/strong> with that screenshot/.test(h));
 chk('plain text: five steps', /5\. Reply to this email/.test(t));
 chk('plain text: bank', t.includes(BANK)&&t.includes(ACCT));
 chk('plain text: both numbers', t.includes(NOELLE)&&t.includes(JOFEL));

 const school=T.schoolNotification(reg);
 chk('school copy replies to the parent', school.replyTo==='p@example.com', school.replyTo);

 const pool=T.waitlistNotification({reference:'POOL-K4M2-9XQZ',name:'Ana',phone:'09171234567',
   email:'p@example.com',interest:'Term 2: Digital Illustration',submittedAt:'today'});
 chk('pool: reference in subject', /POOL-K4M2-9XQZ/.test(pool.subject), pool.subject);
 chk('pool: reference in text', /POOL-K4M2-9XQZ/.test(pool.text));
 chk('pool: reference in html', /POOL-K4M2-9XQZ/.test(pool.html));

 // 6. references
 const R=require(path.join(ROOT,'lib/references.js'));
 const e=R.makeReference('enroll'), pl=R.makeReference('pool');
 chk('enrollment reference keeps CSDA-', /^CSDA-[A-Z0-9]{5}-[A-Z0-9]{4}$/.test(e), e);
 chk('pool reference uses POOL-', /^POOL-[A-Z0-9]{5}-[A-Z0-9]{4}$/.test(pl), pl);
 chk('describeReference reads the prefix', R.describeReference(e)==='enrollment'&&R.describeReference(pl)==='pool',
     [R.describeReference(e),R.describeReference(pl)]);
 chk('toDial applies the leading-zero rule', R.toDial(NOELLE)==='+639565977279', R.toDial(NOELLE));

 // 7. the brochure carries the same facts and no stale pairing
 const bro=fs.readFileSync(path.join(ROOT,'assets/CSDA-Creative-Digital-Arts-Brochure.html'),'utf8');
 chk('brochure: both numbers', bro.includes(NOELLE)&&bro.includes(JOFEL));
 chk('brochure: bank', bro.includes(BANK)&&bro.includes(ACCT));
 chk('brochure: no stale pairing', !/Noelle Quitos or Jofel Valencia/.test(bro));

 console.log('\n═══ '+pass+' passed, '+fail+' failed ═══');
 process.exit(fail?1:0);
})();
