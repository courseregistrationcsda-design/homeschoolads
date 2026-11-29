#!/usr/bin/env node
/* Dumps the brochure's numbers straight out of the running page.
 *
 *   node tools/brochure/dump.js            (needs a server on http://127.0.0.1:8000)
 *
 * Uses the page's own PRICING / CALENDARS / TERMS / OUTLINES / PLAN_SCHEDULE, so
 * the brochure can never quote a price the site does not charge.
 */
const fs = require('fs');
const path = require('path');
const puppeteer = require(process.env.PUPPETEER || 'puppeteer-core');

const URL = process.env.BROCHURE_URL || 'http://127.0.0.1:8000/';

(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    headless: 'shell'
  });
  const page = await browser.newPage();
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 800));
  const data = await page.evaluate(() => ({
    pricing: PRICING,
    calendars: CALENDARS.map((c) => ({
      n: c.n, title: c.title, dates: c.dates, shifted: c.shifted || [], breakWeeks: c.breakWeeks
    })),
    terms: TERMS,
    outlines: OUTLINES,
    plans: PLAN_SCHEDULE
  }));
  await browser.close();
  const out = path.join(__dirname, 'data.json');
  fs.writeFileSync(out, JSON.stringify(data, null, 1) + '\n');
  console.log('wrote ' + path.relative(process.cwd(), out));
})().catch((e) => { console.error(e.message); process.exit(1); });
