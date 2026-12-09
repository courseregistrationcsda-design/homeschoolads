/* The brochure's page bodies. Content comes from the live page (see build.js), so
   the brochure cannot drift from the site. */
module.exports = (D, K) => {
  const P = D.pricing, T = D.terms, O = D.outlines;
  const C = D.contacts || [];
  /* Was '\u20B1' + amount. The peso sign is missing from both webfonts, so in
     print — where there is no second chance — it rendered as a tofu box.
     Spelling the currency out cannot fail. */
  const peso = (n) => 'PHP ' + Number(n).toLocaleString('en-PH');
  const eb = (n) => Math.round(n * (1 - P.earlyBird.pct / 100));
  const year = (n) => n * 4;
  const split = (t, plan) => plan.pct.map((p) => peso(Math.round(t * p / 100)));
  const ON = P.base.Online, F2F = P.base['Face to Face'];
  const onEB = eb(ON), f2fEB = eb(F2F);
  const twoOn = onEB + Math.round(onEB * 0.9), twoF2F = f2fEB + Math.round(f2fEB * 0.9);

  const cal = (k) => D.calendars.find((x) => x.n === k);
  const fmt = (iso, opts) => new Date(iso + 'T00:00:00Z')
    .toLocaleDateString('en-PH', Object.assign({ timeZone: 'UTC' }, opts));
  const long = (iso) => fmt(iso, { month: 'long', day: 'numeric', year: 'numeric' });
  const span = (k) => { const c = cal(k); return long(c.dates[0]) + ' \u2013 ' + long(c.dates[c.dates.length - 1]); };
  const spanShort = (k) => { const c = cal(k);
    return fmt(c.dates[0], { month: 'short', day: 'numeric' }) + ' \u2013 ' +
           fmt(c.dates[c.dates.length - 1], { month: 'short', day: 'numeric', year: 'numeric' }); };

  const head = (kicker, n) =>
    `<header class="ph"><span class="ph-k">${kicker}</span><span class="ph-n">${n}</span></header>`;

  const outline = (k) => O[k].sessions.map(([topic, work], i) =>
    `<li><b>${i + 1}</b><span><em>${topic}</em>${work}</span></li>`).join('');

  const terms = [1, 2, 3, 4].map((k) => ({
    k, title: T[k].title, tag: T[k].tag, out: O[k].output, desc: T[k].desc,
    dates: span(k), short: spanShort(k), cal: cal(k)
  }));

  /* ───────────────────────────── 1 · COVER ───────────────────────────── */
  const p1 = `
<section class="page cover">
  <div class="cover-rule"></div>
  <img class="cover-logo" src="${K.logo}" alt="Cordillera School of Digital Arts">
  <p class="cover-kicker">Homeschool Enrichment Programme</p>
  <h1 class="cover-title">Creative<br>Digital Arts<br><span>Program</span></h1>
  <p class="cover-sub">A full-year creative skills journey<br>for homeschoolers, creatives, hobbyists<br>and students \u2014 Grades 4\u201310</p>

  <div class="cover-terms">
    ${terms.map((t) => `<div><span>Term ${t.k}</span><b>${t.title}</b><i>${t.short}</i></div>`).join('')}
  </div>

  <div class="cover-strap">
    <div><b>8</b><span>sessions per term</span></div>
    <div><b>1.5</b><span>hours each</span></div>
    <div><b>Fri</b><span>3:30\u20135:00 PM</span></div>
    <div><b>2</b><span>ways to attend</span></div>
  </div>

  <p class="cover-note">
    ${K.term1Line} &middot; enrollment is by email &middot; TLE-ICT aligned &middot; online or onsite in Baguio
  </p>

  <div class="cover-strip">
    <img src="${K['band-1']}" alt="Student work: the SummIT coffee brand \u2014 logo, colour system, type, packaging.">
  </div>
</section>`;

  /* ─────────────────────── 2 · ABOUT + THE YEAR ──────────────────────── */
  const p2 = `
<section class="page">
  ${head('About the programme', 2)}
  <h2 class="h2">Four terms. One creative year.</h2>
  <p class="lede">The Creative Digital Arts Program is a year of four short, focused terms for homeschoolers
  \u2014 and it is open to the general public, so creatives, hobbyists and students are welcome too.
  Each term is eight Friday sessions of 1.5 hours, taught live, and each one ends with a finished piece of work
  the student can show \u2014 not a worksheet. Terms run in sequence, so a student can join for a single term to try
  it, or stay for the year and build a portfolio.</p>

  <div class="cols2">
    <div class="card">
      <h3>Who it is for</h3>
      <ul class="plain">
        <li>Homeschoolers in <b>Grades 4\u201310</b></li>
        <li><b>Creatives, hobbyists and students</b> from the general public</li>
        <li>Beginners welcome \u2014 no portfolio needed</li>
        <li>No software experience needed on day one</li>
      </ul>
    </div>
    <div class="card">
      <h3>How classes run</h3>
      <ul class="plain">
        <li><b>Fridays, 3:30\u20135:00 PM</b>, 1.5 hours</li>
        <li><b>Online</b> live via Discord, or <b>onsite</b></li>
        <li>Onsite students bring a laptop &amp; drawing tablet (some provided)</li>
        <li><b>TLE-ICT aligned</b> for homeschool records</li>
      </ul>
    </div>
  </div>

  <h3 class="sh">The four terms at a glance</h3>
  <table class="tbl glance">
    <thead><tr><th>Term</th><th>Course</th><th>Focus</th><th>Dates</th></tr></thead>
    <tbody>
      ${terms.map((t) => `
      <tr${t.k === 1 ? ' class="now"' : ''}>
        <td><b>${t.k}</b>${t.k === 1 ? '<i>now enrolling</i>' : '<i>&nbsp;</i>'}</td>
        <td><b>${t.title}</b><i>${t.out}</i></td>
        <td>${t.tag}</td>
        <td>${t.dates}</td>
      </tr>`).join('')}
    </tbody>
  </table>

  <figure class="wide">
    <img src="${K['band-1']}" alt="Student work spread: the SummIT coffee brand \u2014 logo, colour system, typefaces, packaging and campaign.">
    <figcaption>Graphic Design student work: one brand carried from logo and colour system through to packaging and a campaign poster.</figcaption>
  </figure>
</section>`;

  /* ────────────────── 3–5 · THE EIGHT SESSIONS, EACH TERM ────────────── */
  const HERO = { 1: 'art-1', 2: 'art-2', 3: 'art-3', 4: 'art-4' };
  const outlinePage = (k, pageNo) => `
<section class="page">
  ${head('Course outline &middot; Term ' + k + ' of 4', pageNo)}

  <div class="hero">
    <img src="${K[HERO[k]]}" alt="Student work from the CSDA studio.">
    <div class="hero-txt">
      <span class="hero-k">Term ${k}</span>
      <h2>${T[k].title}</h2>
      <span class="hero-tag">${T[k].tag}</span>
    </div>
  </div>

  <p class="lede hero-lede">${T[k].desc}</p>

  <div class="twocol">
    <div class="outline">
      <h3 class="ch">Eight sessions, week by week</h3>
      <ol class="ol">${outline(k)}</ol>
    </div>
    <aside class="side">
      <div class="kv">
        <div><span>Dates</span><b>${span(k)}</b></div>
        <div><span>When</span><b>Fridays, 3:30\u20135:00 PM</b></div>
        <div><span>Where</span><b>Online or onsite</b></div>
      </div>
      <div class="out">
        <span>Final output</span>
        <b>${O[k].output}</b>
      </div>
      <div class="cal">
        <span>All 8 session dates</span>
        <ul>${cal(k).dates.map((d, i) => `<li><b>${i + 1}</b><span>${long(d)}</span></li>`).join('')}</ul>
      </div>
      ${cal(k).shifted.length ? `<p class="fine">${cal(k).shifted.map((s) =>
        fmt(s.date, { month: 'long', day: 'numeric' }) + ' falls on ' + s.holiday +
        ' and is cancelled, so the remaining sessions move a week later.').join(' ')}</p>` : ''}
    </aside>
  </div>
</section>`;

  /* ───────────────────────────── 7 · FEES ────────────────────────────── */
  const planBar = (plan, base) => plan.pct.map((p) =>
    `<span style="flex:${p}" class="${p === plan.pct[0] ? 'first' : ''}">${p}%</span>`).join('');

  const feesPage = (n) => `
<section class="page">
  ${head('Fees', n)}
  <h2 class="h2">What it costs</h2>
  <p class="lede">Fees are <b>per term of 8 sessions</b>. Year figures assume all four terms at the same rate.
  Prices are in Philippine pesos.</p>

  <div class="fee-band">Early bird \u2014 <b>${P.earlyBird.pct}% off</b> if you enroll by ${K.deadlineFull}</div>
  <table class="tbl fees">
    <thead><tr><th></th><th>Online</th><th>Onsite</th></tr></thead>
    <tbody>
      <tr><td><b>Regular rate</b><i>per term \u00B7 8 sessions</i></td><td>${peso(ON)}</td><td>${peso(F2F)}</td></tr>
      <tr class="hi"><td><b>Early-bird rate</b><i>per term, enrolling by ${K.deadlineShort}</i></td><td>${peso(onEB)}</td><td>${peso(f2fEB)}</td></tr>
      <tr><td><b>Per session</b><i>regular rate \u00F7 8</i></td><td>${peso(ON / 8)}</td><td>${peso(F2F / 8)}</td></tr>
      <tr><td><b>Full year</b><i>4 terms, regular rate</i></td><td>${peso(year(ON))}</td><td>${peso(year(F2F))}</td></tr>
      <tr class="hi"><td><b>Full year, early bird</b><i>you save ${peso(year(ON) - year(onEB))} online \u00B7 ${peso(year(F2F) - year(f2fEB))} onsite</i></td><td>${peso(year(onEB))}</td><td>${peso(year(f2fEB))}</td></tr>
    </tbody>
  </table>

  <h3 class="sh">Payment plans \u2014 per term, at the early-bird price</h3>
  <div class="plans">
    ${D.plans.map((pl, i) => `
    <div class="plan${i === 2 ? ' chosen' : ''}">
      <span class="pname">${pl.name}</span>
      <b>${peso(onEB)}</b>
      <span class="pmeta">${pl.meta} \u00B7 online</span>
      <div class="bar">${planBar(pl)}</div>
      <p class="split">${pl.pct.map((pct) => `<span>${peso(Math.round(onEB * pct / 100))}</span>`).join('<i>+</i>')}</p>
      <span class="pmeta">Onsite ${peso(f2fEB)}: ${split(f2fEB, pl).join(' + ')}</span>
    </div>`).join('')}
  </div>
  <p class="fine">The first payment is due when a CSDA registrar has called and confirmed your seat \u2014 not on a fixed
  calendar date. Option 2\u2019s second payment is due before session 5; option 3\u2019s are due before sessions 6 and 8.
  Every payment is receipted.</p>

  <figure class="wide">
    <img src="${K['art-3']}" alt="Student work from the CSDA studio.">
  </figure>
</section>`;

  /* ───────────────────────────── 8 · OFFERS ──────────────────────────── */
  const promo = (label, headline, lines) => `
    <div class="promo">
      <span class="tag">${label}</span>
      <b>${headline}</b>
      ${lines.map((l) => `<p>${l}</p>`).join('')}
    </div>`;

  const offersPage = (n) => `
<section class="page">
  ${head('Offers', n)}
  <h2 class="h2">Ways to pay less</h2>
  <p class="lede">Four offers, all available for Term 1. Only the early bird runs to a clock \u2014 it
  closes on ${K.deadlineShort}, and a term booked before then keeps that price. The rest run for
  as long as the programme does.</p>

  <div class="promos">
    ${promo('Early bird', P.earlyBird.pct + '% off the term fee', [
      `Enroll by ${K.deadlineShort} and pay ${peso(onEB)} online or ${peso(f2fEB)} onsite, instead of ${peso(ON)} / ${peso(F2F)}.`,
      'Applies to your own child\u2019s term fee and stacks with the sibling bundle.'])}
    ${promo('Sibling bundle', P.sibling.pct + '% off the 2nd child', [
      `${P.sibling.note}. The first child pays the normal or early-bird rate.`,
      `Two children, online, with the early bird: ${peso(onEB)} + ${peso(Math.round(onEB * 0.9))} = <b>${peso(twoOn)}</b> for the term.`])}
    ${promo('Trial day', peso(P.trial.price.Online) + ' online / ' + peso(P.trial.price['Face to Face']) + ' onsite', [
      `One session to try the class before committing to a term. ${P.trial.note}.`,
      'Trial seats are confirmed by email, the same as term seats.'])}
    ${promo('Bring a friend', peso(P.friend.price.homeschooler) + ' + ' + peso(P.friend.price.friend), [
      `${P.friend.note} \u2014 a homeschooler at the trial rate and a non-homeschooler friend alongside them.`,
      'Both attend the same session, on the same day.'])}
  </div>

  <h3 class="sh">What a term actually totals</h3>
  <table class="tbl plans2">
    <thead><tr><th>Enrollment</th><th>Online</th><th>Onsite</th></tr></thead>
    <tbody>
      <tr><td>One child, regular rate</td><td>${peso(ON)}</td><td>${peso(F2F)}</td></tr>
      <tr class="hi"><td>One child, early bird</td><td>${peso(onEB)}</td><td>${peso(f2fEB)}</td></tr>
      <tr><td>Two siblings, early bird + bundle</td><td>${peso(twoOn)}</td><td>${peso(twoF2F)}</td></tr>
      <tr><td>Two siblings, regular rate + bundle</td><td>${peso(ON + Math.round(ON * 0.9))}</td><td>${peso(F2F + Math.round(F2F * 0.9))}</td></tr>
      <tr><td>Trial day, one session</td><td>${peso(P.trial.price.Online)}</td><td>${peso(P.trial.price['Face to Face'])}</td></tr>
    </tbody>
  </table>
  <p class="fine"><b>Plus a bonus:</b> a student who finishes all eight sessions gets a free class pass for selected
  CSDA workshops. A seat is held, not confirmed, until a registrar has verified the details and the first payment is
  receipted, and the trial fee is credited against the term fee if the family continues.</p>

  <figure class="wide">
    <img src="${K['art-4']}" alt="Student work: identity and apparel branding for a fictional streetwear label.">
    <figcaption>Student work: a full identity taken through to apparel, print and social.</figcaption>
  </figure>
</section>`;

  /* ───────────────────────────── 9 · ENROL ───────────────────────────── */
  const enrolPage = (n) => `
<section class="page">
  ${head('Enrollment', n)}
  <h2 class="h2">How to enroll in Term 1</h2>
  <p class="lede">Enrollment is by email. Nothing is paid online and no card details are ever collected on the
  programme page \u2014 the page records your intent to enroll, and a registrar takes it from there.</p>

  <ol class="steps">
    <li><b>Choose your plan.</b> Online or onsite, one child or siblings, and a payment plan \u2014 full, two instalments, or three stages at 50 / 30 / 20.</li>
    <li><b>Submit the enrollment form.</b> Open the programme page, choose <em>Enroll in Term 1</em>, and fill in the student and parent details. A parent or guardian contact number is required.</li>
    <li><b>A registrar calls you.</b> CSDA verifies the enrollment and the accuracy of your details by phone. Your seat is held, not confirmed, until this call happens.</li>
    <li><b>First payment on confirmation.</b> Once the registrar confirms your seat, the first payment falls due and CSDA emails the payment instructions and the official registration form.</li>
    <li><b>Receipt, then class link.</b> Every payment is receipted. Online students get the Discord class link by email by January 11, 2027 &mdash; before the first session on January 15.</li>
  </ol>

  <div class="cols2">
    <div class="card">
      <h3>What to have ready</h3>
      <ul class="plain">
        <li>Student\u2019s full name, grade and age</li>
        <li>Parent or guardian name and mobile number</li>
        <li>Email address for the confirmation</li>
        <li>Online or onsite preference, and your payment plan</li>
      </ul>
    </div>
    <div class="card">
      <h3>Good to know</h3>
      <ul class="plain">
        <li>This brochure is not the registration form \u2014 the official form is sent by email.</li>
        <li>Online classes are confirmed before they begin.</li>
        <li>Sessions that fall on a public holiday are cancelled, and the term shifts a week.</li>
        <li>Every term is followed by a one-week break.</li>
      </ul>
    </div>
  </div>

  <h3 class="sh">Term 1 &mdash; every session date</h3>
  <div class="dates8">
    ${cal(1).dates.map((d, i) => `
      <div><b>${i + 1}</b><span>${fmt(d, { weekday: 'short' })}</span><em>${long(d)}</em></div>`).join('')}
  </div>
  <p class="fine">All eight sessions are Fridays, 3:30\u20135:00 PM. A session that falls on a public holiday is
  cancelled and the remaining dates move a week later, keeping eight sessions.</p>

  <figure class="wide">
    <img src="${K['band-2']}" alt="Student work: the BADUKEN apparel brand and the CSDA identity system.">
    <figcaption>Every image in this brochure is student work from the CSDA studio.</figcaption>
  </figure>

  <div class="contact">
    <div>
      <span>Call a registrar</span>
      <b>${C[0].phone}</b>
      <i>${C[0].name}</i>
      <b style="margin-top:6px">${C[1].phone}</b>
      <i>${C[1].name}</i>
    </div>
    <div>
      <span>Enroll or ask a question</span>
      <b>horizonenrollments.csda@gmail.com</b>
    </div>
    <div>
      <span>Campus</span>
      <b>3rd Level, 237 Avenue by GAV Bldg., Upper Bonifacio St., Holy Ghost Proper, Baguio 2600</b>
    </div>
  </div>
</section>`;

  /* ───────────────────────────── 9 · BACK ────────────────────────────── */
  const p9 = `
<section class="page back">
  <div class="back-inner">
    <img class="back-logo" src="${K.logo}" alt="Cordillera School of Digital Arts">
    <h2>Start with Term 1.</h2>
    <p class="lede">Graphic Design runs ${span(1)}. Eight Fridays, one finished brand kit, and a seat that is
    confirmed by a real person on the phone.</p>

    <div class="back-fees">
      <div>
        <span>Online</span>
        <b>${peso(onEB)}</b>
        <i>early bird, was ${peso(ON)}</i>
      </div>
      <div>
        <span>Onsite</span>
        <b>${peso(f2fEB)}</b>
        <i>early bird, was ${peso(F2F)}</i>
      </div>
      <div>
        <span>Offers</span>
        <b>${P.earlyBird.pct}% / ${P.sibling.pct}%</b>
        <i>early bird + sibling bundle</i>
      </div>
    </div>

    <div class="back-cta">
      <span>Three ways to reach us</span>
      <ul>
        <li><b>Call</b> ${C[0].phone} &mdash; ${C[0].name}</li>
        <li><b>Call</b> ${C[1].phone} &mdash; ${C[1].name}</li>
        <li><b>Email</b> horizonenrollments.csda@gmail.com</li>
        <li><b>Visit</b> 3rd Level, 237 Avenue by GAV Bldg., Upper Bonifacio St., Holy Ghost Proper, Baguio 2600</li>
      </ul>
      <p class="back-refund"><b>Refunds</b> are applicable only before the 3rd session.
      A refund covers 50% of the tuition paid; the remaining 50% covers costs already
      committed for the term. Any promotional discount is waived and the tuition is
      recomputed at the PHP 650 per-session rate before the 50% is applied. From the
      3rd session onward, no refund is due.</p>
      <!-- The brochure is a public document, so it deliberately names no bank and
           no account number. Those arrive in the confirmation email, with the
           family's own reference beside them, once a seat is reserved. -->
      <p class="back-refund"><b>How to pay</b> — call a registrar and confirm the amount
      first. The account details then arrive in your confirmation email, together with
      your reference number; they are not printed here, because a bank account in a
      public document is one anyone can copy. Reply to that email with your deposit slip
      so the payment can be matched to the seat. CSDA will never ask you to deposit to a
      personal account.</p>
    </div>

    <figure class="shot tall">
      <img src="${K['band-2']}" alt="Student work: the BADUKEN apparel brand and the CSDA identity.">
    </figure>

    <p class="back-fine">Cordillera School of Digital Arts &middot; Creative Digital Arts Program &middot;
    fees in Philippine pesos &middot; early-bird offer ends ${K.deadlineFull} &middot; brochure prepared
    ${K.today}; confirm current fees at enrollment.</p>
  </div>
</section>`;

  return {
    p1, p2,
    o1: outlinePage(1, 3), o2: outlinePage(2, 4),
    o3: outlinePage(3, 5), o4: outlinePage(4, 6),
    p6: feesPage(7), p7: offersPage(8), p8: enrolPage(9), p9
  };
};
