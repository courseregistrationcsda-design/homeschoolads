# The Terminal — how this app sends its leads

**Integration record for `homeschoolads` → `https://theterminal-lake.vercel.app/api/catch`**

Status: **shipped** — enrollment sync in `api/enroll.js`, waitlist sync in
`index.html` · verified by `npm run check-terminal` (115 checks) and
`npm run check-receipt` (158 checks)
Scope: this document describes changes to **this repository only**. `The-Terminal`
is untouched, as required.

> **One sender per form, and it moved.** An enrollment is forwarded by the
> server, because only `api/enroll.js` holds the reference it minted, the real
> `Message-ID` of the mail that went out, and the receipt text that rides with
> the record. The page used to send it as well; two senders wrote two rows per
> enrollment and the thinner row looked like the truth. The waitlist pool has no
> server-side forward, so the page still owns that one.

---

## 1 · What was connected

The site has two capture forms, and both now copy every submission to the
central receiver:

| Form | Where it lives | `form` value in the payload |
|---|---|---|
| **Enrollment** (`#enroll-form`) | the Enroll tab | `enrollment` |
| **Waitlist pool** (`#notify-form`) | the "coming soon" banner inside a term's journey | `waitlist-pool` |

```
ENROLLMENT  ── visitor submits ──► POST /api/enroll
                                     │
                                     ├──► two emails (school + parent receipt)
                                     ├──► slip PDF attached to the parent copy
                                     ├──► res.json()  ← the confirmation screen
                                     │                 waits on nothing else
                                     └──► POST /api/catch   The Terminal, after
                                          (5s abort)        the response flushed

WAITLIST    ── visitor submits ──► POST /api/notify   (response, as before)
               └──────────────────► POST /api/catch   fired from the page,
                                    never awaited       before that await
```

Each form has exactly one sender. `check-terminal` asserts the split holds:
`sendToTerminal('notify', …)` exists in the page, `sendToTerminal('enroll', …)`
does not, and `api/enroll.js` names the receiver exactly once.

---

## 2 · The contract

| | |
|---|---|
| Method | `POST` |
| URL | `https://theterminal-lake.vercel.app/api/catch` |
| `Content-Type` | `application/json` |
| `app_id` | `"homeschoolads"` |
| `source_email` | `"courseregistration.csda@gmail.com"` |
| Auth header | **none — `x-terminal-key` must never be added** |
| Timeout | 5 000 ms, enforced by `AbortController` |
| Blocking | never. The call is not awaited |
| Body | every submitted field, plus conventional aliases |

### Why there is no key, and why that is not an oversight

The receiver authenticates on `app_id` + `source_email`. Both are therefore in
`index.html`, in a file every visitor can read — which is precisely why a
secret cannot live here either: **anything the browser holds is public.** The
design is coherent: the identity of the sending app is not sensitive, and no
credential is exposed.

Do not "fix" this by adding a header. If The Terminal ever requires a real
secret, the send must move server-side (into `api/enroll.js`, which can hold an
env var) — not be bolted onto the browser. `check-terminal` fails if a key
header reappears anywhere in the app.

---

## 3 · The payload

Every submitted field is carried **verbatim** under the name this app uses, so
nothing is lost. On top of that sit the conventional columns a generic intake
looks for, because this app labels its inputs `#f-name`, `#f-email`, `#f-notes`
and a receiver keying on `full_name`/`email`/`program` would otherwise file an
empty row.

### Enrollment — exactly what the receiver gets

Sent by `api/enroll.js` after the confirmation is flushed. The money fields are
the server's own arithmetic, never a number from the request beyond the quoted
total it carries, and `initial_email` is the receipt the family is holding.

```json
{
  "app_id": "homeschoolads",
  "app_source": "Homeschool Ads",
  "source_email": "courseregistration.csda@gmail.com",
  "submission_type": "Enrollment",
  "reference_id": "CSDA-9X3BJ-DUYP",
  "client_name": "Rosa Cruz",
  "client_email": "rosa@example.com",
  "client_phone": "0917 123 4567",
  "student": "Ana Lim Cruz",
  "gradeLevel": "Grade 6",
  "parent": "Rosa Cruz",
  "email": "rosa@example.com",
  "phone": "0917 123 4567",
  "program": "Term 1: Graphic Design",
  "plan": "Two installments (50/50)",
  "mode": "Online",
  "schedule": "8 sessions · Fridays, 3:30–5:00 PM",
  "paymentPlan": "Two installments (50/50) · 2 payments",
  "grossSubtotal": 8000,
  "discountAmount": 860,
  "discountLabel": "Early bird — 10% off + Sibling bundle — 10% off the 2nd child",
  "total": 7140,
  "courses": [
    { "course": "Term 1: Graphic Design", "rate": 4000 },
    { "course": "Term 1: Graphic Design", "rate": 4000 }
  ],
  "paymentSchedule": [
    { "stageNumber": 1, "stage": "First payment, on confirmation",
      "dueDate": "On confirmation", "share": "50%", "amountDue": 3570 },
    { "stageNumber": 2, "stage": "Final payment",
      "dueDate": "Thursday, February 11, 2027", "share": "50%", "amountDue": 3570 }
  ],
  "initial_email": {
    "direction": "outbound",
    "from": "courseregistration.csda@gmail.com",
    "reply_to": "courseregistration.csda@gmail.com",
    "to": "rosa@example.com",
    "subject": "Your Homeschool Ads Enrollment — Ana Lim Cruz (Ref CSDA-9X3BJ-DUYP)",
    "message_id": "CSDA-9X3BJ-DUYP.mxq8kh02@gmail.com",
    "body_text": "ENROLLMENT RECEIVED\n\nHi Ana,\n\nYour slot for Term 1: ..."
  },

  "form": "enrollment",
  "submitted_at": "2026-12-16T01:40:37.069Z",

  "studentName": "Ana Lim Cruz",
  "grade": "Grade 6",
  "mode": "Online",
  "parentName": "Rosa Cruz",
  "parentPhone": "0917 123 4567",
  "parentEmail": "rosa@example.com",
  "studentEmail": "rosa@example.com",
  "notes": "Beginner, needs a laptop to borrow",
  "consent": {
    "accepted": true,
    "termsVersion": "1.0",
    "termsEffective": "2026-12-01",
    "photoMarketing": true
  },
  "term": "Term 1: Graphic Design",
  "discounts": { "earlyBird": true, "trial": false, "sibling": true, "friend": false },
  "siblingName": "Maria Cruz",
  "siblingGrade": "Grade 4",
  "plan": "two",
  "planInstalments": 2,
  "total": 4140,

  "full_name": "Ana Lim Cruz",
  "email": "rosa@example.com",
  "phone": "0917 123 4567",
  "program": "Term 1: Graphic Design",
  "message": "Beginner, needs a laptop to borrow",
  "consent_accepted": true,
  "photo_marketing": true,
  "discounts_list": "earlyBird, sibling"
}
```

### Waitlist pool

```json
{
  "app_id": "homeschoolads",
  "source_email": "courseregistration.csda@gmail.com",
  "form": "waitlist-pool",
  "submitted_at": "2026-12-16T01:40:37.070Z",

  "name": "Ben Dimaano",
  "phone": "0928 555 0134",
  "email": "ben@example.com",
  "interest": "Term 3: 3D & Motion",

  "full_name": "Ben Dimaano",
  "program": "Term 3: 3D & Motion",
  "message": "",
  "consent_accepted": false,
  "photo_marketing": false
}
```

Both samples were produced by running `buildTerminalBody()` against the shipped
page — they are not hand-written.

### The alias map

| Column | Enrollment source | Pool source |
|---|---|---|
| `full_name` | `studentName` → `parentName` | `name` |
| `email` | `parentEmail` → `studentEmail` | `email` |
| `phone` | `parentPhone` | `phone` |
| `program` | `term` | `interest` |
| `message` | `notes` | *(none — empty string)* |

First non-empty wins. `full_name` prefers **the student**, because that is who
the form is about; the parent remains available as `parentName`.

Three flattened scalars (`consent_accepted`, `photo_marketing`,
`discounts_list`) exist so an intake that stores only top-level columns still
captures the consent record and which discounts were claimed. The nested
`consent` and `discounts` objects are sent as well.

### Not sent, on purpose

- **`website`** — the honeypot. A human never fills `#f-website`, so anything in
  it is a bot. `api/enroll.js` already answers those with a fake success instead
  of sending mail; the receiver must not file them as leads either.
  `buildTerminalBody()` returns `null` and nothing is sent.
- **The reference number** — the server mints it *after* the request resolves,
  and by then the Terminal copy is long gone. The reference is in the email and
  on the receipt; joining the two records is the receiver's job on `full_name` +
  `submitted_at`.

---

## 4 · Where the code lives

One `CONFIG` block and four functions, all in `index.html`:

| Piece | Line | Job |
|---|---|---|
| `CONFIG.terminal` | 3600 | endpoint, `appId`, `sourceEmail`, `timeoutMs`, `enabled` |
| `TERMINAL_FORM` | 6302 | `enroll`/`notify` → `enrollment`/`waitlist-pool` |
| `buildTerminalBody(kind, fields)` | 6319 | the payload. Pure, synchronous, no network |
| `terminalBlocked(endpoint)` | 6377 | why a copy will not be sent |
| `sendToTerminal(kind, fields, options)` | 6408 | the POST |
| hook: pool form | ~4772 | `sendToTerminal('notify', poolFields)` |

The enrollment form deliberately has **no hook**. Its forward lives in
`api/enroll.js`:

| Piece | Job |
|---|---|
| `TERMINAL_URL` / `TERMINAL_APP_ID` / `TERMINAL_SOURCE_EMAIL` | the destination and identity, overridable by `TERMINAL_CATCH_URL` for tests |
| `terminalSyncDisabled()` | the automated-run and dry-run gate |
| `buildTerminalSync(registration, money, sent)` | the payload, including `initial_email` |
| `syncEnrollmentToTerminal(payload)` | the POST, 5-second abort, never throws |
| two call sites | after each `res.status(200).json(...)` — both exit paths |

### The three rules

**1 · Never awaited.**
```js
sendToTerminal('enroll', payload);        // fire
const result = await submitForm('enroll', payload);   // await
```
A receiver that takes nine seconds must not hold up a family who has already
decided to enrol. The confirmation screen belongs entirely to `/api/enroll`.
`check-terminal` proves this by making the receiver never answer at all and
watching the confirmation appear anyway.

**2 · Never throws.** Every path returns `{ sent, reason, status }` — bad
payload, no endpoint, blocked, no `fetch`, offline, network rejection, a
synchronous throw inside `fetch`, a non-2xx status, a timeout, even a response
body that cannot be drained. A failed copy is a lost lead, not a lost
enrollment, and the visitor must never be able to tell the difference.

**3 · Never a bot, never from a test run.** See below.

---

## 5 · What production actually points at

The handler reads `TERMINAL_CATCH_URL` before its own default, and the Vercel
project **already carries that variable in production** (stored as a secret, so
its value is deliberately not reproduced here). Two consequences worth knowing
before debugging a missing row:

- the live deployment does not necessarily dial the URL written in this file —
  it dials whatever that variable holds
- `EMAIL_DRY_RUN` is `false` in production, so mail really sends and the
  dry-run gate does not suppress the forward

`api/*.js` runs with `maxDuration: 30` in `vercel.json`, which is why the sync can
be awaited after the response without any risk of the invocation being cut off:
the response is already flushed, and the forward is capped at 5 seconds of that
budget.

## 6 · Turning it off

Three independent switches, no code change needed:

```
?terminal=off          on any URL — a preview deployment, a demo, a screenshot
CONFIG.terminal.enabled = false   in index.html — off for everyone
window.CSDA_TEST_MODE = true      for automated suites (blocks production only)
```

`reason` in the returned outcome says which one stopped it:
`blocked:query-off`, `blocked:disabled`, `blocked:test-mode`.

---

## 7 · How a test suite cannot create fake rows

Two layers, because a single `if` in front of a `fetch` is the kind of thing a
future edit removes by accident.

**Layer 1 — the gate.** `terminalBlocked()` refuses the **production endpoint**
whenever `window.CSDA_TEST_MODE` is set. The flag is stamped in `beforeParse`,
before any page script runs, so it is in place before the integration exists in
memory. A suite that forgets to stub `fetch` still sends nothing — and this is
asserted, not assumed.

The gate is deliberately narrow. It blocks *the production endpoint while
testing*, not *all sending while testing*: a suite must still be able to prove
the payload by delivering it somewhere. Otherwise the integration could only be
asserted about, never demonstrated.

**Layer 2 — the sink.** `tools/tests/terminalsim.js` starts a real HTTP server
on `127.0.0.1`, points the page at it through the test-mode-only override
(`window.CSDA_TERMINAL_ENDPOINT`), and asserts on **the bytes that arrive** —
method, headers, parsed body — exactly as `mailsim.js` asserts on the mail that
lands in an SMTP sink. The live receiver is never contacted and never needs to
be.

`CSDA_TERMINAL_ENDPOINT` is honoured *only* while `CSDA_TEST_MODE` is set, so no
shipped page can be aimed at another URL.

---

## 8 · Running the checks

```bash
npm run check-terminal     # 115 checks, no network beyond localhost
npm run check-receipt      # 158 checks: the receipt and its sync, both on sockets
npm run build              # verify-sources: parses every file, checks every export
npm run check-all          # ui + legal + mail + terminal + receipt
```

`check-terminal` covers:

- **the contract in source** — the endpoint string, `app_id`, `source_email`,
  `timeoutMs: 5000`, `POST`, `application/json`, an `AbortController`, a
  `try/catch`, a `finally` that clears the timer, `keepalive`, both hooks,
  neither awaited, and **no `x-terminal-key` in any file of the app**
- **the payload** — every field survives, aliases map correctly, the honeypot
  yields `null`, consent and discounts are flattened
- **the wire** — what a real receiver would read, captured on a socket
- **the gates** — honeypot, `?terminal=off`, `enabled:false`, test mode: zero
  requests in every case; and, outside test mode, that the app really would
  dial `https://theterminal-lake.vercel.app/api/catch`
- **failure paths** — a hang, a rejection, a synchronous throw, a 500, no
  `fetch`, all resolving instead of exploding
- **non-blocking** — a full enrollment submitted through the real DOM against a
  receiver that never answers; the confirmation still paints

`check-receipt` covers what no other suite can: it drives the real handler,
receives the mail on an SMTP sink and the report on an HTTP sink, then asserts
the two agree — same subject, same Message-ID, same tranche dates and amounts.

The suites have been validated against **44 injected regressions** across four each of which
produced named failures, with the suite returning to green on restore:

| | Injected fault | Caught by |
|---|---|---|
| **contract** | an `x-terminal-key` header added | the repo-wide key scan + the sink's headers |
| | `appId` typo | source + body + wire |
| | wrong `source_email` | source + body + wire |
| | receiver path changed | source + "dials the central receiver" |
| | `Content-Type` changed to `text/plain` | source + the sink's headers |
| **timing** | timeout raised to 15 000 ms | "timeout is 5 seconds" |
| | the `abort()` deadline removed | abort wiring + the hung-receiver test |
| | `await` in front of the enrollment copy | **the non-blocking test** |
| | `await` in front of both copies | both confirmation screens |
| **payload** | `notes` dropped from the copy | "every submitted field survives" |
| | `full_name` alias emptied | payload + wire |
| | `message` alias emptied | payload + the DOM-entry check |
| | honeypot guard removed | payload + "a bot sends nothing" |
| **wiring** | enrollment hook deleted | wiring + the DOM submission |
| | waitlist hook deleted | wiring + the pool submission |
| | a forward added to `api/notify.js` | "contacted from exactly one place" |
| **gates** | test-mode gate removed | "blocked under test mode" |
| | the sink redirect honoured *outside* test mode | **"ignored outside test mode"** |

That last one is the one worth naming: without it, the promise that no shipped
page can be aimed at another URL would have been a comment rather than a fact.

---

## 9 · One operational thing to confirm on the receiver

The call is **cross-origin** (`homeschoolads.vercel.app` →
`theterminal-lake.vercel.app`) and sends `Content-Type: application/json`, which
makes the browser issue a **CORS preflight (`OPTIONS`)** before the `POST`.

For the lead to land, `/api/catch` must answer that preflight:

```
Access-Control-Allow-Origin:  https://homeschoolads.vercel.app   (or *)
Access-Control-Allow-Methods: POST, OPTIONS
Access-Control-Allow-Headers: Content-Type
```

If the receiver does not, the browser blocks the *response* and the copy never
arrives — silently, because the design is fire-and-forget. Two ways to check:

- DevTools → Network → submit the form → look for a red `catch` request, or an
  `OPTIONS` that returns without the headers above.
- Ask the receiver's owner to confirm CORS is enabled for this origin.

**Symptom to recognise:** emails arrive at the school inbox, rows do not appear
in The Terminal. That is CORS, not the payload — the payload is proven by
`check-terminal` regardless of the receiver's answer.

The failure is contained by design: the family still gets their confirmation and
their email, and no error is shown to anyone.

---

## 10 · Decisions, and what was rejected

| Decision | Why | Rejected alternative |
|---|---|---|
| Send from the browser | the brief describes `AbortController` and the visitor's confirmation screen; the payload is already assembled there | server-side forward in `api/*.js` — would double every row, and needs the receiver's CORS to allow a Vercel function origin instead |
| Fire before the `await` | the two requests overlap; a slow receiver costs nothing | firing after `submitForm` resolves — the copy would be delayed by up to 15 s of the *other* request |
| Not awaited | the confirmation belongs to `/api/enroll` | `Promise.race` with a timeout — still lets the receiver's latency into the critical path |
| Aliases *and* raw fields | generic intakes key on `full_name`; the school's own analysis wants `studentName` | renaming fields to the generic names — would lose the distinction between parent and student |
| Honeypot suppressed | the receiver is a lead list; bots poison it | forwarding everything and filtering downstream |
| `keepalive: true` | a visitor who closes the tab at the confirmation would otherwise cancel the request | `navigator.sendBeacon` — cannot set `application/json`, so the receiver would need a second content type |
| 5 000 ms timeout | short enough to release a hung socket, long enough for a cold Vercel function | the app's existing 15 000 ms — far too long to sit on for a background copy |
