// Scratch visual QA: viewport screenshots while scrolling through website pages, as a visitor sees them.
// Usage: node e2e/qa-shots.mjs <width> <height> <outdir> <maxShots> <path>...
import { chromium } from '@playwright/test';
const [width, height, out, max, ...paths] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) }, deviceScaleFactor: 1 });
for (const path of paths) {
  await page.goto(`http://localhost:3000${path}`, { waitUntil: 'load' });
  await page.waitForTimeout(2400);
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - innerWidth));
  const name = path === '/' ? 'home' : path.slice(1).replace(/\//g, '_');
  let i = 0;
  for (let y = 0; y < total && i < Number(max); y += Number(height) - 60, i += 1) {
    await page.evaluate((top) => window.scrollTo(0, top), y); await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${width}-${name}-${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 60 });
  }
  console.log(path, 'height', total, 'overflow', overflow, 'shots', i);
}
await browser.close();
