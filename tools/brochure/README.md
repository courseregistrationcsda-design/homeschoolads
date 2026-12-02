# Brochure builder

`assets/CSDA-Creative-Digital-Arts-Brochure.html` is a ten-page A4 brochure:

| Page | Content |
|------|---------|
| 1 | Cover: CSDA logo, programme title, the four terms with dates, key facts, student-work band |
| 2 | About the programme, who it is for, the four terms at a glance |
| 3 | Term 1 — Graphic Design, all 8 sessions + every session date |
| 4 | Term 2 — Digital Illustration, all 8 sessions + every session date |
| 5 | Term 3 — Motion Graphics, all 8 sessions + every session date |
| 6 | Term 4 — Video Editing, all 8 sessions + every session date |
| 7 | Fees, early bird, and the three payment plans with their split bars |
| 8 | The four offers, the bonus class pass, and what a term actually totals |
| 9 | How to enrol, what to have ready, every Term 1 date, contact |
| 10 | Back cover: start with Term 1, fees, contact block, student-work band |
It is fully self-contained — the logo, the artwork and every asset are embedded
as `data:` URIs, so it opens from a USB stick with no internet.

## Rebuilding it after a price or date change

The brochure does not contain a single hand-typed price. Everything comes from
`data.json`, which is a dump of the live arrays in `index.html` (`PRICING`,
`CALENDARS`, `TERMS`, `OUTLINES`, `PLAN_SCHEDULE`).

1. Change the price or date in `index.html` as usual.
2. Start the repository's local server, then re-dump the data:

   ```bash
   npm run dev
   # in a second terminal
   node tools/brochure/dump.js
   ```

   The dump tool uses Chromium's built-in headless DOM output and has no
   Puppeteer dependency. Set `CHROME_PATH=/path/to/chrome` if Chromium is not
   in a standard location.

3. Rebuild:

   ```bash
   node tools/brochure/build.js
   ```

4. Open `assets/CSDA-Creative-Digital-Arts-Brochure.html` in Chrome and print:

   - **Destination:** Save as PDF
   - **Paper:** A4
   - **Margins:** None
   - **Background graphics:** on (it carries the cover rule, the dark bands and
     the plan bars — without it the brochure prints almost blank)

## Why HTML rather than a PDF in the repo

The brochure has to be edited by hand occasionally and reprinted by someone who
does not have design software. A single self-contained HTML file opens in any
browser, prints identically everywhere, and diffs sensibly in Git. Nothing about
it needs a build step to *view* — the build script only regenerates it from the
site's own numbers.

## Checking it

After rebuilding, open the self-contained HTML in Chromium and review all ten
A4 pages at print preview: no overflow, no empty lower third, all artwork
embedded and described, and every published price/date/plan consistent with
`data.json` and the page. Also confirm the brochure says it is not the official
registration form, payment follows staff confirmation, and every payment is
receipted. Historical `/tmp` brochure harnesses are not part of this repository
and must not be presented as a current automated release gate.
