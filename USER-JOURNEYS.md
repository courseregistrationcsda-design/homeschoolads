# Ten impatient visitors

Every person below has **one question**, a phone in their hand, and no patience
for a tour. Each was simulated against the live page at 390 × 844 and scored on
a single test: *was the answer on screen before they had to scroll?*

The point is not that the page is broken. It is that a landing page has to
survive people who never see the second screen.

---

## What each visitor needed

| # | Visitor | The one question | Before | Now |
|---|---|---|---|---|
| 1 | **Decided parent** — saw the flyer, already sold | "Where do I sign?" | ❌ CTA at 822px, a full screen down | ✅ CTA at 571px, on the first screen |
| 2 | **Price shopper** — comparing three schools | "How much?" | ✅ PHP 4,000 at 183px opening the Fees tab | ✅ unchanged |
| 3 | **Schedule checker** — child has a Friday clash | "What day, what time, where?" | ⚠️ only Term 1 visible; the other three start at 461px | ⚠️ unchanged — see Q3 |
| 4 | **Sceptic** — has been burned by online courses | "Is this a real school?" | ⚠️ email at 514px, below the fold on Help | ⚠️ see Q6 |
| 5 | **Wrong-term visitor** — wants Term 2, which isn't open | "Can I do anything today?" | ❌ the way out was 1,855px down a modal | ✅ one link, now works |
| 6 | **Returning parent** — already has the details | "Where are the fields?" | ⚠️ first field at 461px | ⚠️ 377px — see Q1 |
| 7 | **Low-vision parent** — reads at 200% zoom | "Can I read and tap this?" | ❌ 7 targets under 44px | ✅ 5, all inside 44px rows |
| 8 | **No-phone visitor** — can't take a call | "Can I email instead?" | ✅ mailto on Help | ✅ unchanged |
| 9 | **Sharer** — forwarding to a spouse or printing | "Can I send this?" | ⚠️ brochure was a 2nd full-width button | ✅ now a quiet text link |
| 10 | **Distracted tapper** — taps fast, changes mind | "Can I always get out?" | ❌ tab bar covered by overlays; journey had no exit | ✅ always reachable |

Two of these were genuine dead ends, not just friction: **#5** and **#10**.
Both are now fixed.

---

## The questions, and what was decided

These were open questions. All eight are now decided and built.

### Q1. Price before or after the form? — **price stays first**

The payment card sits above the form. Moving it below would put the first field
~240px higher, but a checkout that asks for a name before it says the price
feels evasive, and the `panels` suite asserts block order. The card was
tightened instead (smaller padding on phones, and its note cut to one sentence:
"Nothing is charged on this page.").

### Q2. Terms as cards, or a list? — **both: table first, cards after**

A four-row schedule table now sits at the top of Terms, above the artwork
cards. It is rendered from `CALENDARS`, the same source the term popups and
the brochure use, so its dates cannot drift from theirs. Every term and its
dates are readable on one screen.

### Q3. Is the countdown the loudest thing on Home? — **yes, deliberately**

I had collapsed the counter to a single "37 days to go" line to buy back
vertical space. **Reversed on review:** the ticking cells are the point. A
parent who sees seconds falling is being told the deadline is real; a static
line is just information. The four cells are back on the phone at a slightly
smaller scale, the live text line stays in the DOM for screen readers, and the
CTA still clears the fold at 844 and 740px.

### Q4. Is there a refund or cancellation policy? — **yes, and it is now stated**

Confirmed with the school and written into four places: the Fees accordion,
Help, the saved-request receipt, and the printed brochure.

> **Refunds are applicable only before the 3rd session.** A refund covers 50%
> of the tuition paid. The remaining 50% covers the costs already committed for
> the term — trainers, materials and the classroom — which do not fall away
> when a seat empties. Any promotional discount is waived and the tuition is
> recomputed at the PHP 650 per-session rate before the 50% is applied. From
> the 3rd session onward, no refund is due.
>
> To request a refund, call **Noelle Quitos** on **0956 5977 279** or
> **Jofel Valencia** on **0925 787 4791**, message us on Messenger, or use the
> approved public contact email supplied by the live Vercel configuration.

The Fees heading carries the headline while shut: *"Before the 3rd session ·
50% back"*, so the shape of the policy is legible without opening anything.

The First-Session Test Drive is deliberately **not** mentioned in the refund
text: one source priced it at PHP 1,000 with a PHP 350 administrative slot fee,
and the page sells it at PHP 400 online / PHP 500 on site. Rather than publish a
contradiction, the trial's refund treatment is left unstated until the school
settles the price.

### Q5. Should the Fees screen open more than one accordion? — **one-line hints**

Closed sections can carry a headline fact. "Siblings, friends and referrals"
now reads **"Sibling bundle 10% off · friend PHP 500 + 650"** while shut, and
the refund section reads **"Before the 3rd session · 50% back"**. A saving
hidden behind a tap nobody makes is a saving that does not exist.

### Q6. Should the school's phone number be on the page? — **yes, one per registrar**

Help opens with a green contact card modelled on the school's own poster: a
tap-to-call row per registrar, an email pill, a Messenger pill, and the address.
Every text colour on it clears AA against the gradient (worst case 4.80:1).

**A registrar is a record with their own number**, not a name in a sentence:

| Registrar | Number | Dials as |
|---|---|---|
| Noelle Quitos | 0956 5977 279 | `+639565977279` |
| Jofel Valencia | 0925 787 4791 | `+639257874791` |

The card used to give one number and two names — *"call 0925 787 4791 and look
for Noelle Quitos or Jofel Valencia"*. One number, two people. A parent who
wanted Noelle dialled it, Jofel answered, the parent asked for Noelle, heard
*"she is not here"*, and rang off, having done exactly what the page told them.
The name did more harm than good. Jofel keeps the number the school has always
published; Noelle's is new.

The rows are stacked, not side by side: side-by-side buttons put both numbers on
one line, and on a 360px phone that truncates one. Under 360px the card drops
the **names** and keeps both numbers — measured at 320, each number renders
148px of text into 148px of space, no truncation, no sideways scroll.

Both numbers now appear in the refund text on Fees and Help, on the receipt,
and in the brochure. Saved-request email delivery is owned by the isolated Apps
Script integration and routes replies through the privately configured CSDA inbox.

The app bar keeps the logo link to the Facebook Page and a Messenger button
beside it, so a parent can reach a person from any screen without opening Help.

### Q7. What happens when a family taps an unopened term? — **updates are explicit**

Every unopened term opens with a banner naming the start date and offering a
program-update request. The form collects only the parent/guardian name, phone,
email, privacy consent, and selected term interest. It does not collect a
child’s name and sends no immediate email. The syllabus remains below for
families who want the detail first.

### Q8. Should "Request enrollment" open the walkthrough or the form? — **both**

The walkthrough stays for cold visitors. Its first page now carries
**"Already decided? Skip to the enrollment form"** right under the title, above
the fold, rather than after 1,500px of syllabus. Two taps saved for the ones
most likely to convert.

### Q9. When does enrollment actually open and close? — **one computed window**

The school's rule, in their words: a term opens for late enrollment within the
next 2 sessions, a notice goes up 7 days before the start date, then enrollment
closes until the next round. The early bird runs for the first 15 days of
publication.

That is one rule, so it is one function. `enrollmentPhase()` returns one of five
phases, and every surface reads it:

| Phase | When | What a family sees |
|---|---|---|
| Upcoming | before publication | "Not open yet" + guardian program-update form |
| Open | from publication | Normal enrollment |
| Notice | 7 days before start | Banner: starts on X, late enrollment through 2 sessions |
| Late | after the start date | "Last call" badge, "join now and start at session N of 8" |
| Closed | from session 3 onward | Grey "Closed" badge, CTA offers next-term updates |

Three things this fixed that were quotes, not code:

- **The early bird had one hard-coded deadline** (`2026-12-28`) repeated on five
  surfaces. It could only ever describe Term 1. It now runs 15 days from each
  term's own publication date.
- **Every term badge said "Open" or "Soon" in static HTML.** A family reading
  the page on Jan 25 was still offered enrollment in a term that had closed five days
  earlier. Badges, `aria-label`s and the hero button are all painted from the
  phase now.
- **The Home countdown named Term 1 forever.** It leads with the current term
  until that term starts, then hands over to the next one — which is also when
  the next term's early bird opens.

Term 1 is published Dec 1, 2026, so: early bird Dec 1–15, notice Jan 1, late
enrollment Jan 8–21, closed from Jan 22. Term 2 publishes Jan 1 (the day Term 1's
notice appears), early bird Jan 1–15, first session Mar 12.

---

## Contact and identity

- **The logo is a link** to
  [facebook.com/CordilleraSchoolofDigitalArts](https://www.facebook.com/CordilleraSchoolofDigitalArts)
  (new tab, labelled for screen readers).
- **A Messenger button** beside it opens
  [m.me/CordilleraSchoolofDigitalArts](https://m.me/CordilleraSchoolofDigitalArts) —
  `m.me` opens a chat, `facebook.com` opens the Page, so both exist.
- **0956 5977 279** · Noelle Quitos · **0925 787 4791** · Jofel Valencia.

## What changed in this round

- **A number per registrar.** Noelle Quitos now has her own line, 0956 5977 279;
  Jofel Valencia keeps 0925 787 4791. Help shows a call row each, and the "look
  for X or Y" sentence is gone from every surface.
- **How to pay**, five steps in order on Fees, with the warning above the
  account. Payment is not requested until the CSDA team reviews and confirms enrollment.
- **Saved-request correspondence goes only to the guardian**, with CSDA staff
  notified separately after the row is durably stored.
- **Program updates issue a `NOTIFY-` reference** only after guardian contact and
  term interest are saved in the separate `notifyme` tab; no immediate email is sent.

- **Refund policy** written into Fees, Help, the saved-request receipt and the brochure.
- **Phone numbers**, one per registrar, as `tel:` links on Help and the receipt.
- **Logo → Facebook Page**, plus a Messenger button in the app bar. The
  self-containment check was updated: hyperlinks are places a tap can go, not
  assets the page loads, so `src` remains strictly inline while `href` may
  leave.
- **Home**: the four-cell countdown became one line ("38 days to go"), which
  put "Request enrollment" above the fold; the brochure became a quiet link.
- **Terms**: a four-row schedule table above the cards.
- **Fees**: one-line hints on closed accordions, including the refund policy.
- **Enrol**: the walkthrough offers "Skip to the enrollment form".
- **Unopened terms**: the guardian update banner is at the top, with a jump to the form.
- **The enrollment window** (§Q9): five phases computed from three constants, not
  from typed dates. The early bird, the badges, the hero button, the journey
  eyebrow and the brochure deadline all follow it.
