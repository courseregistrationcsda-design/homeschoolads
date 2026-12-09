/* phasesim — the enrollment window, tested at every boundary.
   The rule: 7-day notice, late enrolment through the first 2 sessions,
   closed from session 3 until the term is over.

   Run it from the repo root with the app served on :8000:
     node tools/tests/phasesim.js
   Override the browser and deps with CHROME= and NODE_PATH= if yours differ. */
const puppeteer=require(process.env.PUPPETEER || 'puppeteer-core'); const wait=ms=>new Promise(r=>setTimeout(r,ms));
const BASE = process.env.BASE || 'http://localhost:8000';
const U = BASE + '/?splash=0';
let pass=0,fail=0; const chk=(n,c,got)=>{ c?pass++:(fail++,console.log('  FAIL',n,'got:',JSON.stringify(got))); };

(async()=>{
 const b=await puppeteer.launch({executablePath: process.env.CHROME || '/tmp/chromium',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage']});

 // 1. the phase table, straight from the app's own engine
 const p=await b.newPage(); await p.goto(U,{waitUntil:'networkidle0'}); await wait(600);
 const table=await p.evaluate(()=>{
   const at=(iso)=>new Date(iso).getTime();
   const cal=CALENDARS[0];
   const pts=[
     ['2026-11-30T23:59:59+08:00','upcoming',false],
     ['2026-12-01T00:00:00+08:00','open',true],
     ['2026-12-31T23:59:59+08:00','open',true],
     ['2027-01-01T00:00:00+08:00','notice',true],
     ['2027-01-14T23:59:59+08:00','notice',true],
     ['2027-01-15T00:00:00+08:00','late',true],
     ['2027-01-21T23:59:59+08:00','late',true],
     ['2027-01-22T00:00:00+08:00','late',true],
     ['2027-01-28T23:59:59+08:00','late',true],
     ['2027-01-29T00:00:00+08:00','closed',false],
     ['2027-03-05T00:00:00+08:00','closed',false]
   ];
   return pts.map(([iso,want,open])=>{
     const st=termStatus(cal,at(iso));
     return {iso, want, got:st.phase, wantOpen:open, gotOpen:st.open};
   });
 });
 for(const r of table){
   chk('phase @ '+r.iso.slice(0,10), r.got===r.want, r.got+' expected '+r.want);
   chk('open flag @ '+r.iso.slice(0,10), r.gotOpen===r.wantOpen, r.gotOpen);
 }
 await p.close();

 // 2. early bird boundaries
 const q=await b.newPage(); await q.goto(U,{waitUntil:'networkidle0'}); await wait(600);
 const eb=await q.evaluate(()=>{
   const at=(iso)=>new Date(iso).getTime();
   const s=(iso)=>earlyBirdState(1).active;
   return {
     nov30: (()=>{const e=earlyBirdFor(1);return at('2026-11-30T23:59:59+08:00')<e.start;})(),
     dec1:  earlyBirdFor(1).start === at('2026-12-01T00:00:00+08:00'),
     ends:  earlyBirdFor(1).end === at('2026-12-16T00:00:00+08:00'),
     t2ends:earlyBirdFor(2).end === at('2027-01-23T00:00:00+08:00'),
     t2open:earlyBirdFor(2).start === at('2027-01-08T00:00:00+08:00')
   };
 });
 chk('T1 EB starts Dec 1', eb.dec1, eb.dec1);
 chk('T1 EB ends at Dec 16 midnight', eb.ends, eb.ends);
 chk('T2 EB starts Jan 8', eb.t2open, eb.t2open);
 chk('T2 EB ends at Jan 23 midnight', eb.t2ends, eb.t2ends);
 await q.close();

 // 3. what the visitor actually sees, at four dates
 const shots=[
   ['2026-12-10T10:00:00+08:00','Open',true,'Dec 10: normal enrollment, EB live'],
   ['2027-01-03T10:00:00+08:00','Open',true,'Jan 3: notice window, T1 still open'],
   ['2027-01-19T10:00:00+08:00','Last call',true,'Jan 19: late, session 1 done'],
   ['2027-02-02T10:00:00+08:00','Closed',false,'Feb 2: closed after 2 sessions']
 ];
 for(const [when,wantBadge,wantOpen,label] of shots){
   const r=await b.newPage(); await r.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
   await r.evaluateOnNewDocument((t)=>{const f=new Date(t).getTime();const R=Date;
     class F extends R{constructor(...a){a.length?super(...a):super(f);}static now(){return f;}}window.Date=F;},when);
   const errs=[]; r.on('pageerror',e=>errs.push(e.message));
   await r.goto(U,{waitUntil:'networkidle0'}); await wait(1700);
   const v=await r.evaluate(()=>({
     badge:[...document.querySelectorAll('[data-badge]')][0].textContent.trim(),
     t1aria:document.querySelector('[data-term="1"].tsw__card').getAttribute('aria-label'),
     cta:document.getElementById('cta-label').textContent.trim(),
     poster:document.querySelector('[data-badge-big="1"]').textContent.trim(),
     posterLive:document.querySelector('[data-badge-big="1"]').classList.contains('live'),
     hint:(document.getElementById('panel-hint')||{}).textContent||'',
     foot:document.getElementById('count-foot-term').textContent.trim(),
     label:document.getElementById('count-label').textContent.replace(/\s+/g,' ').trim()
   }));
   chk(label+' badge', v.badge===wantBadge, v.badge);
   chk(label+' aria says enrolling', /enrolling|late enrolments/.test(v.t1aria)===wantOpen, v.t1aria);
   if(!wantOpen) chk(label+' aria says closed', /closed/.test(v.t1aria), v.t1aria);
   chk(label+' no page error', errs.length===0, errs);
   // The foot line and the countdown heading must name the same term.
   chk(label+' foot agrees with card', v.label.includes(v.foot), v.label+' / '+v.foot);
   // The CTA may never name a term that has stopped taking enrolments.
   if(!wantOpen) chk(label+' CTA drops closed term', !/Reserve a seat in Term 1/.test(v.cta), v.cta);
   else chk(label+' CTA sells Term 1', /Term 1/.test(v.cta), v.cta);
   // The poster ribbon is the biggest claim on the Terms screen.
   chk(label+' poster ribbon agrees', v.posterLive===wantOpen, v.poster);
   if(!wantOpen) chk(label+' poster says closed', /Closed/.test(v.poster), v.poster);
   // The hint under the table must never name a closed term.
   if(!wantOpen) chk(label+' hint drops Term 1', !/Term 1 is open/.test(v.hint), v.hint);
   await r.close();
 }
 // 4. no template-literal text may survive into static markup. Two Fees lines
 //    shipped the literal "${earlyBirdShort()}" to visitors because they are
 //    plain HTML, where interpolation never runs.
 {
   const r=await b.newPage(); await r.goto(U,{waitUntil:'networkidle0'}); await wait(800);
   const leaks=await r.evaluate(()=>{
     const body=document.body.innerHTML;
     // the script tag itself is full of ${...}; strip it before looking
     const clone=document.body.cloneNode(true);
     clone.querySelectorAll('script').forEach(n=>n.remove());
     const hits=[...clone.innerHTML.matchAll(/\$\{/g)].length;
     return {hits};
   });
   chk('no ${...} leaks into static HTML', leaks.hits===0, leaks.hits);
   await r.close();
 }

 // 5. the price follows the early-bird window, not the enrollment phase
 for(const [when,lbl,expectEB] of [
   ['2027-01-12T10:00:00+08:00','late, EB over',false],
   ['2027-01-03T10:00:00+08:00','notice, EB over',false],
   ['2026-12-10T10:00:00+08:00','early, EB live',true]]){
   const r=await b.newPage(); await r.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
   await r.evaluateOnNewDocument((t)=>{const f=new Date(t).getTime();const R=Date;
     class F extends R{constructor(...a){a.length?super(...a):super(f);}static now(){return f;}}window.Date=F;},when);
   await r.goto(U+'#enroll',{waitUntil:'networkidle0'}); await wait(1700);
   const v=await r.evaluate(()=>{
     const lede=document.getElementById('fees-lede');
     const flag=document.getElementById('promo-flag');
     return {
     feesLede:lede?lede.textContent.replace(/\s+/g,' ').trim():'',
     feesFlag:flag?flag.textContent.replace(/\s+/g,' ').trim():'',
     total:(document.getElementById('pay-total-value')||{}).textContent,
     title:(document.getElementById('pay-title')||{}).textContent
     };
   });
   chk('fees flag: no literal ${ '+lbl, !v.feesFlag.includes('${'), v.feesFlag);
   chk('fees flag matches window '+lbl, /until/.test(v.feesFlag)===expectEB, v.feesFlag);
   const eb=/early bird/i.test(v.title);
   chk('price: '+lbl, eb===expectEB, eb);
   chk('total matches: '+lbl, v.total.includes(expectEB?'3,600':'4,000'), v.total);
   await r.close();
 }

 await b.close();
 console.log('\n═══ '+pass+' passed, '+fail+' failed ═══');
 process.exit(fail?1:0);
})();
