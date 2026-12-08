# Guardian Consent and Enrollment Declaration

**Cordillera School of Digital Arts, Inc.**

**Effective: 1 December 2026**
**Version: 1.0**
Part of the [Terms and Conditions](TERMS-AND-CONDITIONS.md).

> **Status.** This is the wording that must be shown at the point of submission,
> with a checkbox a person must tick. It is not legal advice and needs a
> Philippine lawyer's review — see `AUDIT.md` §1.

---

## Why this document exists

The enrollment form says, immediately above the submit button:

> "By submitting, you agree to the enrollment terms."

That sentence is doing a great deal of legal work — it is the whole foundation of
the agreement — and until now it pointed at nothing. There was no enrollment
terms page, no privacy notice, and no checkbox. A parent could not have agreed to
a document they were never shown, and a passive "by submitting" line is weak even
when the document exists.

This document is the fix: the exact words a guardian must actively accept, and
the record that they did.

## The consent text

Shown above the submit button, with the two links live and a required checkbox.
**All four statements must be visible without scrolling inside the review step**,
not hidden behind a "read more".

---

### Checkbox (required, unticked by default)

> ☐ **I am the parent or legal guardian of this student, or the student is 18 or
> over and enrolling on their own behalf.**
>
> ☐ **I have read and accept the [Terms and Conditions](TERMS-AND-CONDITIONS.md)
> (v1.0, effective 1 December 2026), the
> [Refund and Withdrawal Policy](REFUND-AND-WITHDRAWAL-POLICY.md), and the
> [Privacy Notice](PRIVACY-POLICY.md), and I consent to CSDA processing this
> student's and my personal data as described there.**
>
> I understand that:
>
> - **submitting this form does not reserve a seat** — a registrar will call me to
>   confirm before I pay anything;
> - **CSDA will never ask me to deposit to a personal account**, and money goes
>   only to the corporate account named in the terms;
> - I may withdraw in writing, and the refund rule is **50% before the third
>   session and nothing after it**.

---

## The separate, optional consent for images

This must **not** be bundled with the checkbox above. Consent to enroll is not
consent to have a child's photograph used in marketing; treating them as one
choice is exactly the kind of bundled consent that fails a data-protection
review.

> ☐ **(Optional) CSDA may photograph or record classes for teaching purposes.**
>
> ☐ **(Optional) CSDA may use photographs or recordings that include my child in
> promotional material** — the website, Facebook page, and printed material. I
> understand I can withdraw this at any time by emailing
> horizonenrollments.csda@gmail.com, and that withdrawal does not affect the
> enrollment.

Both optional boxes start **unticked**, and leaving them unticked must not block
submission or change the price, the seat, or the service in any way.

## What must be recorded

For each enrollment, the server must store and put in the confirmation email:

| Recorded | Why |
|---|---|
| The version and effective date of the terms accepted | So the applicable version can be proved later |
| The time the consent was given, in Manila time | The moment of agreement |
| The email address the confirmation went to | Who gave the consent |
| Which optional image consents were ticked, if any | Distinguishes enrollment consent from marketing consent |

The confirmation email must restate, in one short paragraph, what was accepted
and point to this document. A family should be able to find, months later, the
exact terms they agreed to.

## What must never happen

- A pre-ticked box. Consent must be an act, not a default.
- A single box covering both the terms and marketing images.
- A "by submitting you agree" line **without** the linked documents. That is what
  shipped, and it is the defect this document exists to correct.
- A checkbox that is not enforced on the server. A client-side-only check is
  decoration: the endpoint must reject a submission that does not carry the
  consent flag, because the page is not the only thing that can call it.

## Verification

`tools/tests/legalcheck.js` asserts that the documents exist, that the page links
to them, and that the page does not claim agreement to a document that is not
linked. The remaining work — the checkbox itself and the server-side
enforcement — is tracked in `AUDIT.md` §3.

---

### Document control

| | |
|---|---|
| Version | 1.0 |
| Effective | 1 December 2026 |
| Owner | Cordillera School of Digital Arts, Inc. |
| Review due | 1 December 2027 |
