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

### Q3. Is the countdown the loudest thing on Home? — **no longer**

On a phone the four cells are gone; the card reads **"Graphic Design · Starts
Jan 8, 2027"** with a one-line **"38 days to go"**. The counter is still in the
DOM and still ticks (the `cdown` suite asserts it), and the line is painted by
the same `tick()` from the same number, so the two can never disagree. The
saved ~200px is what put the CTA above the fold.

### Q4. Is there a refund policy? — **yes, now stated**

**Refunds are applicable only before the fourth meeting.** Once a term reaches
its fourth session the term fee is no longer refundable. It appears in four
places, because that is where the question gets asked:

| Where | Why there |
|---|---|
| Fees → "Refunds and cancellations" | the screen about money |
| Help → same section | the screen about how things work |
| The receipt | immediately after someone commits |
| The confirmation email | the record they keep |

Refund requests: call **0925 787 4791** and look for **Noelle Quitos** or
**Jofel Valencia**.

### Q5. Should the Fees screen open more than one accordion? — **one-line hints**

Closed sections can carry a headline fact. "Siblings, friends and referrals"
now reads **"Sibling bundle 10% off · friend PHP 500 + 650"** while shut, and
the refund section reads **"Only before the fourth meeting"**. A saving hidden
behind a tap nobody makes is a saving that does not exist.

### Q6. Should the school's number be on the page? — **yes**

The contact card leads with **0925 787 4791** (a `tel:` link), the two names to
ask for, and the email beneath. A business with no number looks temporary.

### Q7. What happens when a family taps an unopened term? — **the pool is at the top**

Every unopened term now opens with a banner: **"Not open yet — [course] starts
[date]. Leave the student's details and the registrar calls you when it
opens."** with an **"Add this student to the pool"** button that scrolls to the
form and focuses the name field. The syllabus is still below, for browsers.

### Q8. Should "Reserve a seat" open the walkthrough or the form? — **both**

The walkthrough stays for cold visitors. Its first page now carries
**"Already decided? Skip to the enrollment form"** right under the title, above
the fold, rather than after 1,500px of syllabus. Two taps saved for the ones
most likely to convert.

---

## Contact and identity

- **The logo is a link** to
  [facebook.com/CordilleraSchoolofDigitalArts](https://www.facebook.com/CordilleraSchoolofDigitalArts)
  (new tab, labelled for screen readers).
- **A Messenger button** beside it opens
  [m.me/CordilleraSchoolofDigitalArts](https://m.me/CordilleraSchoolofDigitalArts) —
  `m.me` opens a chat, `facebook.com` opens the Page, so both exist.
- **0925 787 4791** · Noelle Quitos or Jofel Valencia.

## What changed in this round

- **Refund policy** written into Fees, Help, the receipt and the parent email.
- **Phone number** (0925 787 4791) and the two registrar names on Help and the
  receipt, as `tel:` links.
- **Logo → Facebook Page**, plus a Messenger button in the app bar. The
  self-containment check was updated: hyperlinks are places a tap can go, not
  assets the page loads, so `src` remains strictly inline while `href` may
  leave.
- **Home**: the four-cell countdown became one line ("38 days to go"), which
  put "Reserve a seat" above the fold; the brochure became a quiet link.
- **Terms**: a four-row schedule table above the cards.
- **Fees**: one-line hints on closed accordions, including the refund policy.
- **Enrol**: the walkthrough offers "Skip to the enrollment form".
- **Unopened terms**: the pooling banner is at the top, with a jump to the form.
