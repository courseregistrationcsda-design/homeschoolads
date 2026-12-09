# Audit — what makes this app legitimate

**Date:** 8 December 2026
**Audited:** the enrollment app at `csda-term2027.vercel.app`, and this
repository
**Status:** draft findings, with the blocking items listed first

---

## How to read this

**This repository is the deployed site.** The Vercel project `homeschoolads`
(`prj_d0UdBIjQQRwITije7KHqwLMNHQhJ`) is linked to the GitHub repository
`courseregistrationcsda-design/homeschoolads`, and `main` is its production
branch. A merge to `main` is a deploy; nothing has to be ported anywhere.

An earlier revision of this document claimed the opposite — that a second
codebase, `CSDATerm2027`, was the live site and that fixes here had to be ported
to it. That was wrong, and it was the most damaging error in the report, because
it made every completed fix look like a fix that had not shipped. `CSDATerm2027`
is a separate project; it is not what parents see.

Findings marked **✔ fixed** are committed on the working branch and deploy with
it. Findings marked **✘ live** are present in the code on `main` today — which is
`e21b142` until a pull request merges.

A note on why that mattered concretely: between `e3d6e62` and `92864fd`, four
consecutive deployments failed with `[JSON_PARSE] Error: expected value at line
1 column 1`, so the email and legal work sat finished but undeployed for exactly
the reason this section used to misdescribe. The cause was
`require('nodemailer/package.json')` inside `api/status.js`: a JSON read the
bundler resolves at build time, inlined as an empty string, and parsed into
`JSON.parse('')`. It is fixed in `92864fd`, and the deploy after it succeeded.

---

## 1. Blocking: the app is not yet legit, and here is exactly why

These are ordered by risk to a family, not by effort.

### 1.1 The enrollment form claims agreement to terms that do not exist ✘ live

`components/screens/enroll.tsx:587`, in the review step, immediately above the
submit button:

> "By submitting, you agree to the enrollment terms."

There are no enrollment terms. There is no `/terms` page, no `/privacy` page, no
`/refunds` page, and no link to any of them. The sentence is the entire legal
foundation of every enrollment and it points at nothing.

Three separate problems, and all three must be fixed:

1. **The documents must exist.** ✔ fixed here — see `legal/`.
2. **They must be linked from the point of agreement.** ✔ fixed here — the
   checkbox links all three, and the footer links them.
3. **Consent must be an act, not a default.** ✔ fixed here — a required,
   unticked checkbox, enforced again server-side in `api/enroll.js`, because a
   page is not the only thing that can post to the endpoint.

**Still to do on the deployed app:** port the checkbox, the links, and the
server-side check. Until then a parent agrees to nothing, and there is no record
that they did.

### 1.2 No privacy notice, for data about children ✘ live

The app collects a minor's full name, and a parent's name, email and phone
number, and stores them in a Gmail inbox. The Philippines' Data Privacy Act
(RA 10173) requires that a data subject be told what is collected, why, who
receives it, and how long it is kept — **before or at the point of collection**.

None of that is on the site. ✔ fixed here: `legal/PRIVACY-POLICY.md`, written
against what the code actually does (verified: no cookies, no analytics, no
payment data, no IP storage beyond in-memory rate limiting).

**Still to do:** name a Data Protection Officer if one is appointed, decide the
retention periods (the document marks them `[VERIFY]`), turn on two-factor
authentication on the registrar Gmail account, and port the page.

### 1.3 No refund policy document, though one is applied ✘ live

The rule is real and is stated in the FAQ and the receipt: **50% before the 3rd
session, nothing after**, promotions forfeited, test drive less ₱350. It is a
genuine rule. It is just not a document, and a rule applied from an FAQ answer is
much harder to defend than a policy a family accepted.

✔ fixed here: `legal/REFUND-AND-WITHDRAWAL-POLICY.md`, including the part
families find surprising — that forfeiting a promo and recomputing attended
sessions at the standard rate can leave less than half, or nothing.

**Double-check with the school:** the receipt in this repo states the standard
rate as **₱650 per session**. The refund document deliberately does not state a
figure, because rates change by term and a written figure becomes a promise. The
two must not contradict each other when the policy is finalized.

### 1.4 The acceptance criteria for an enrollment cannot be proved after the fact

Nothing records *which version* of the terms a family accepted, or when. ✔ fixed
here: the submission now carries `consent: { accepted, termsVersion,
termsEffective, photoMarketing }`, the server rejects a submission without it,
and the record is kept with the enrollment.

**Still to do:** restate what was accepted in the confirmation email, so a family
can find the terms months later.

### 1.5 Registration details are absent or unverified

- The account is named **"Cordillera School of Digital Arts, Inc."** — an
  incorporated entity. **`[VERIFY]`** Confirm the SEC registration number and
  that the entity is in good standing.
- **`[VERIFY]`** Confirm whether a **DTI** or local government permit applies,
  and whether any educational authority (DepEd / CHED / TESDA) regulates what
  may be called a "school" or "class".
- **`[VERIFY]`** Confirm the **TIN** and whether CSDA is VAT-registered — the
  terms and refund documents both need the tax treatment stated.
- **`[VERIFY]`** Confirm the **official receipt** policy. A school taking
  ₱21,480 per head should be issuing BIR-registered receipts; if it is not, that
  is a compliance problem larger than this website.
- **`[VERIFY]`** The site lists **DTI** and **SSF** as partners. Confirm those are
  accurate and that naming them is permitted.

None of this can be answered from the code. It is the part of "make the app
legit" that no amount of engineering can finish.

---

## 2. Pool participants: automatic updates and alerts — **they do not exist**

You asked whether automatic updates and alerts are sent to pool participants.
The answer is no, and the page promises otherwise. This was tested, not assumed.

### 2.1 What was simulated

`tools/tests/poolsim.js` posts a real pool submission through the real handler
to a real SMTP server and inspects what arrives:

```
messages sent on pool join: 1 (school 1, parent 0)
```

One email, to the school. Nothing to the family. And:

- **No scheduler.** `vercel.json` declares no `crons`; there is no scheduled job
  anywhere in either codebase. Nothing can fire "the term is open".
- **No durable store.** No database, no KV, no Redis. The pool exists only as
  emails in an inbox, so even a cron would have nothing to enumerate.

### 2.2 What the page promises

The pool success message tells a parent:

> "You're in the pool! We'll call and email you when Term 1 opens."

and in the deployed app, the pool route returns `{ ok: true, message: "Added to
the pool" }` with no email to the family at all. The promise is a person at the
school remembering to check an inbox — which is fine as a workaround, and is
definitely not "automatic updates and alerts".

### 2.3 What it would take to make it true

In order of increasing effort:

| Step | What it needs |
|---|---|
| **A. Confirmation to the family on join** | Send a second email from `api/notify` / `app/api/pool`. This is the same dual-send the enrollment already does; roughly a morning's work. **Do this first — it is the promise being broken right now.** |
| **B. A durable pool** | Vercel KV or Postgres, one row per pooled student: name, phone, email, term, reference, joined-at, notified-at. |
| **C. A scheduled job** | A Vercel cron (`0 * * * *`) that reads the pool, checks each term's `enrollmentFrom`, and sends "the term you joined for is open" once per term per family.  |
| **D. Idempotency** | `notified-at` set before sending, so a cron that runs twice does not alert a family twice. |
| **E. An unsubscribe** | A pool family who never enrolled should be able to leave. One click, honouring the `List-Unsubscribe` header the app already sends. |

**Honest recommendation:** A now, B–E before the Term 2 window opens on
18 April 2027. Between now and then, the pool is a list of names in an inbox,
and it only works because a person reads it. Say that out loud on the page rather
than promising automation — "a registrar will call you" is a promise the school
can keep; "we'll email you automatically" is not, today.

### 2.4 A second pool defect, smaller but real

Re-submitting mints a **second pool entry with a new reference** and no
deduplication by email or phone. A family who submits twice looks like two
students to a registrar. `poolsim.js` demonstrates this. Dedupe on email +
student name at step B above.

---

## 3. What this repository now contains

All of this is verified by `tools/tests/legalcheck.js` (56 assertions) —
a document that contradicts the app fails the build.

| File | What it is |
|---|---|
| `legal/TERMS-AND-CONDITIONS.md` | The enrollment agreement. Seat is not reserved until a registrar confirms; payment order; discount rules; cancellation; liability; governing law (Philippines, Baguio venue) |
| `legal/PRIVACY-POLICY.md` | What is collected, lawful basis under RA 10173, recipients (Gmail, Vercel — and nobody else), retention, rights and response times, children's data, "no cookies" |
| `legal/REFUND-AND-WITHDRAWAL-POLICY.md` | The shipped rule, restated; what a promotional discount does to a refund; the withdrawal procedure and clock; refund timing |
| `legal/GUARDIAN-CONSENT.md` | The exact checkbox wording, the separate image-marketing opt-in, and what must be recorded |
| `AUDIT.md` | This document |
| `tools/legal-page.js` | Generates the three page sections from the markdown, so the page and the document cannot diverge |
| `tools/tests/legalcheck.js` | 56 assertions that the documents exist, match the app's facts, and are reachable from the page |
| `tools/tests/poolsim.js` | Proves what the pool does and does not send |

### What was changed in the page

- A **required, unticked consent checkbox** above the submit button, linking all
  three documents, plus a **separate optional** image-marketing opt-in.
- **Three real screens** (`#legal-terms`, `#legal-refunds`, `#legal-privacy`),
  generated from the markdown, reachable from the footer and by URL.
- **Server-side enforcement**: `api/enroll.js` refuses a submission with no
  consent, whatever the page did.
- The consent record travels with the enrollment.

---

## 4. UI/UX findings

I do not have the 50-persona report — it is not in either repository and not in
this workspace. Rather than invent 50 fictional reactions and call them
findings, these are observations grounded in the code and the live page, each
with a location. If the report exists somewhere, share it and this section gets
replaced with a real re-run.

### 4.1 Verified good

- **The countdown is correct.** The live page showed "33 d 16 h 57 m" on 8 Dec
  2026; `2027-01-11` minus that moment is 33.16 days. No drift.
- **Numbers are server-recomputed.** `app/api/enroll/route.ts` rebuilds the quote
  from the plan rather than trusting the client's total — so a tampered price
  cannot be submitted. This is the right pattern and is rarer than it should be.
- **Dual send on enrollment works.** `Promise.all` with separate per-copy `sent`
  flags, surfaced to the caller.
- **Honeypot, per-IP rate limit, field-level validation** on both form routes.

### 4.2 Findings, highest impact first

**F1 — The agreement is invisible, then demanded.** *(severity: high, legal)*
The review step states an agreement with no link and no checkbox. Fixed in this
repo (§3); must be ported. A parent cannot review what they are agreeing to.

**F2 — The pool promises automation the system does not have.** *(high, trust)*
"We'll call and email you when Term 1 opens" — with no email and no scheduler
(§2). Either send the confirmation (§2.3 A) or change the words to what is true:
"a registrar will call the number you gave us." A broken promise in the success
state is worse than a smaller promise, because the family has already committed.

**F3 — A half-delivered enrollment looks like a total failure to the parent.**
*(high, trust)*
`sendEnrollmentEmails` returns two flags, but on failure the route throws and the
parent sees an error even when the registrar's copy *did* arrive — so a family
may re-submit, creating a duplicate. This repo fixed the equivalent bug
(`schoolSent` is reported separately, and the page tells the parent the registrar
has it). Port it.

**F4 — Nothing tells a family what happens next, on the page.** *(medium)*
The five-step payment order — call, confirm, then pay, screenshot, reply — is in
the email and the FAQ. The success screen should show it, because the email may
land in Spam (§5) and the page is the one thing the family definitely has.

**F5 — The step labels hide the cost of the last step.** *(medium)*
The wizard is `Student → Plan → Payment → Parent & review`. "Parent & review" is
where the commitment happens, but the price is recomputed silently at the end.
Show the total on every step (the live app does show a live quote — verify it is
visible on step 1 on a phone, where it is most likely to be below the fold).

**F6 — The pool form asks for a phone number without saying why.** *(medium)*
The number is required because a registrar will call. Say so under the field.
A required field with no stated purpose is the most common reason a form is
abandoned.

**F7 — No way back from the legal pages except a link at the bottom.** *(low)*
Long documents need a sticky "back" or a visible breadcrumb. Fixed here with a
top-level back link, but a reader four screens into the terms has to scroll to
the end to leave.

**F8 — Table-heavy legal pages on a phone.** *(low)*
The refund and privacy documents are mostly tables. Handled here with a
horizontal scroll container that keeps column alignment rather than collapsing
into unreadable stacked cells — verify on a 360px screen before shipping.

**F9 — "Term 1 starts in 33d" with no start date next to it.** *(low)*
A countdown without the date it counts to is a puzzle. Put "11 January 2027"
beside it; it is the fact a parent is actually checking against a school
calendar.

**F10 — The email says "Reply to this email" for a payment screenshot.** *(low,
verify)*
Correct and deliberate — it keeps the receipt and the enrollment in one thread.
Confirm the registrar inbox is monitored, because a family that follows the
instruction and gets no acknowledgement assumes the payment was not received.

### 4.3 What to test before launch, in order

1. A parent on a phone, one hand, from a Facebook ad to a submitted enrollment.
2. The same, with a slow connection and one failed submit — does the reference
   survive?
3. A parent who reads the terms, and one who tries to submit without ticking —
   both must behave.
4. The pool join, then wait: does anything arrive? (Today: no. §2.)
5. A refund question that the FAQ answers *differently* from the policy — none
   should exist.

---

## 5. Email deliverability — still not guaranteed

Restating the earlier finding, because it bears on everything above: sending
through the school's Gmail means Google signs the message with its own SPF and
DKIM, which is the strongest thing available without a domain. It does **not**
guarantee the main inbox. A new account, a burst of identical sends, or one
parent marking Spam can move it. The app-side headers are done; the rest is
account warm-up and, eventually, a domain with SPF, DKIM and DMARC.

This is why F4 matters: the page must tell the family what to do next, because
the email is the least reliable channel in the system.

---

## 6. The order to do this in

| # | Task | Why now | Effort |
|---|---|---|---|
| 1 | Merge the consent + legal pages already committed here | They exist and pass 59/59; they only need the pull request merged | minutes |
| 2 | Send a confirmation to the family on pool join (§2.3 A) | The promise is broken today | half a day |
| 3 | Get the `[VERIFY]` items from CSDA (SEC/DTI/TIN/permit, retention, DPO, 2FA) | No document can be finalized without them | CSDA's time, not engineering's |
| 4 | Lawyer review of the four documents | They are drafts until reviewed | external |
| 5 | Durable pool + cron + idempotency (§2.3 B–E) | Before the Term 2 window, 18 Apr 2027 | a week |
| 6 | Fix F3–F6 on the page | Trust, and cheap to fix | a day |
| 7 | Re-run a persona study against the fixed flow | The old one is missing; a new one should test the new flow, not the old | a day |

---

## 7. What I could not verify

Stated plainly rather than glossed:

- **The 50-persona report.** Not found in this repository, `CSDATerm2027`, or the
  workspace. §4 is code-grounded observation, not a re-run.
- **Browser rendering of the new screens.** Headless Chrome could not be
  downloaded in this environment, so the legal pages were verified structurally
  (generated HTML is well-formed, links resolve, no literal markdown survives)
  and not visually. **Look at them on a phone before shipping.**
- **The deployed app's live email behaviour.** Sandboxed network cannot reach
  `smtp.gmail.com`; the SMTP path was proven locally against a real server, not
  against Gmail.
- **Whether the deployed app's copy of `api/enroll` is the one in its `main`.**
  The Vercel project's latest production deployment is from a branch commit; the
  files read here are from `main`.

---

## 8. Document control

| | |
|---|---|
| Audit date | 8 December 2026 |
| Repositories | `homeschoolads` — this repository, and the deployed one |
| Blocking items | 5 (§1), of which 3 need CSDA's own facts |
| Automated checks | `tools/tests/legalcheck.js` (56), `tools/tests/poolsim.js` (21), `tools/tests/mailsim.js` (56) |
| Next review | before the Term 2 window, 18 April 2027 |
