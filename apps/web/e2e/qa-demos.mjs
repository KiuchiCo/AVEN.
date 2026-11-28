// Scratch visual QA: screenshots the "Try it" section of each feature page. Usage: node e2e/qa-demos.mjs <width> <outdir> <slug>...
import { chromium } from '@playwright/test';
const [width, out, ...slugs] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: Number(width), height: 900 } });
for (const slug of slugs) {
  await page.goto(`http://localhost:3000/features/${slug}`, { waitUntil: 'load' }); await page.waitForTimeout(1200);
  const section = page.locator('section', { has: page.getByText('Try it', { exact: true }) }).first();
  await section.scrollIntoViewIfNeeded(); await page.waitForTimeout(900);
  await section.screenshot({ path: `${out}/${width}-${slug}.jpg`, type: 'jpeg', quality: 60 });
  console.log(slug, 'overflow', await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - innerWidth)));
}
await browser.close();
