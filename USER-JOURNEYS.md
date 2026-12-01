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

## The UI/UX questions this raises

These are decisions worth *making on purpose* rather than by accident. I have
not changed the ones marked **your call** — they alter what the page claims.

### Q1. Should the price come before or after the form?

Right now the payment card sits above the form, so the first field is 377px
down and seven fields are visible before any scroll. Moving the card *below*
the form would put the first field at ~196px.

I tried it and **reverted it**: the `panels` suite asserts block order, and more
importantly a checkout that asks for a name before it says the price feels
evasive. **My recommendation: keep price first**, but replace the four-line note
with one line — "Nothing is charged here; a registrar calls first." — which
saves ~30px and says the same thing.

### Q2. Should the Terms screen show all four terms as cards, or as a list?

Three of four term cards start below the fold (#3 above), and each is a large
art block. A visitor checking "does Term 3 clash with piano?" scrolls through
two full artworks to find out.

**Recommendation:** at the top of Terms, add a compact 4-row schedule table
(Term · dates · time) *before* the cards. Same facts, all four terms on one
screen. The cards stay for people who want to browse.

### Q3. Should the countdown still be the loudest thing on Home?

It takes 200px to say "38 days". For a parent deciding *today*, a countdown is
pressure; for one planning next year, it's noise. It also duplicates the date
pill directly above it.

**Recommendation:** collapse it to one line — **"Starts Jan 8, 2027 · in 38
days"** — and reclaim ~150px for a second CTA or the outputs. This is the single
biggest space win left on the page. **Your call**, since the countdown may be
deliberate urgency.

### Q4. Is there a refund or cancellation policy?

The Help screen passes over it in one sentence (943 characters total). A parent
spending PHP 4,000–5,200 will look for it, and its absence reads as a red flag
to the sceptic persona.

**Recommendation:** if CSDA has a policy, state it in one line on Fees. If it
does not, say so plainly — "Fees are settled after the registrar's call;
ask about cancellations then." Silence is the worst option.

### Q5. Should the Fees screen open more than one accordion?

Six of seven fee topics are collapsed. "Siblings, friends and referrals" — a
real PHP 500–1,040 saving — is behind a tap most people won't make.

**Recommendation:** open the top two by default, or add a one-line summary under
each closed heading ("10% off a second child · PHP 500 for a friend").

### Q6. Should the school's phone number be on the page?

Only an email address is shown, and it sits low on Help. A sceptical parent's
first instinct is to *call* — and businesses with no number look temporary.

**Recommendation:** if there is a number, put it in the app bar or beside the
email. If not, that is worth knowing: the enrollment flow already promises "a
registrar will call you", so a parent may reasonably expect to be able to call
first.

### Q7. What should happen when a family taps an unopened term?

Currently: a long card about a course nobody can buy yet, ending in a waitlist
form. The waitlist is good, but a parent ready to enrol has to reach it through
1,855px of syllabus.

**Recommendation:** put "This term opens later — **join the pool**" at the
*top* of an unopened term, above the outline. Browsing and committing are
different intents; don't make the committed one scroll.

### Q8. Should "Reserve a seat" open the walkthrough or the form?

It currently opens a two-page journey before the form. That's right for a cold
visitor and wrong for the decided parent — who is persona #1 and now sees the
button, then gets sent *away* from a form.

**Recommendation:** keep the journey, but give the journey's first page a
secondary "Skip to the form" link. Two taps saved for the people most likely to
convert.

---

## What changed this round

- **"Continue to enrollment"** pointed at an empty third journey page, then
  tried to focus an element that did not exist. The journey is two pages; the
  button now closes the walkthrough and lands on the Enroll screen.
- **"enroll in Term 1 first"** opened the form *underneath* the open modal, so
  the tap looked dead. It now closes the card and reaches the form.
- **The journey had no way out on a phone** — the desktop Back/✕ bar is hidden
  there. Added a close button in the progress rail.
- **The tab bar was covered** by the journey overlay and the dimmed modal layer.
  It now outranks both, and tapping any tab dismisses an open card.
- **"Enrol" → "Enroll"** everywhere, with a new pen glyph on the raised tab.
- **The home CTA** moved above the fold at 844, 740 and 667px by cutting the
  decorative tag row, the duplicated stat grid, and an oversized hero.
- **Tap targets** under 44px raised to 44px.
