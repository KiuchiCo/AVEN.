// One-off: renders the website's social sharing card to public/site/og.png (1200 × 630). Run: node e2e/make-og.mjs
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const out = new URL('../public/site/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<!doctype html><html><head>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;600&family=Inter:wght@400;500&display=block">
<style>
  body { margin: 0; width: 1200px; height: 630px; background: #F8F6F1; color: #2B2A27; font-family: Inter, sans-serif; display: flex; flex-direction: column; justify-content: space-between; padding: 72px 88px; box-sizing: border-box; }
  .mark { font-family: 'Playfair Display', serif; font-weight: 600; font-size: 40px; color: #111111; }
  h1 { font-family: 'Playfair Display', serif; font-weight: 500; font-size: 96px; line-height: 1.02; letter-spacing: -0.02em; margin: 0; color: #111111; }
  p { font-size: 26px; color: #66655E; margin: 0; }
  .rule { width: 64px; height: 2px; background: #A48766; margin-bottom: 28px; }
</style></head><body>
<div class="mark">AVEN.</div>
<div><div class="rule"></div><h1>Your entire world,<br>organised.</h1></div>
<p>Tasks, projects, documents, calendar, files and AI in one workspace.</p>
</body></html>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: `${out}og.png` });
await browser.close();
