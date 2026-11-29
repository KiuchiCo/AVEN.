/**
 * Page-load metrics in a real browser (Playwright's Chromium): TTFB, FCP, LCP, CLS, blocking time, JS and total bytes, requests.
 * Usage: node e2e/perf/page-metrics.mjs <baseUrl> <label> [path…]   (median of 3 cold loads per page)
 * Writes e2e/perf/pages-<label>.json. Measure a production build (`next build && next start`), never `next dev`, unless comparing the two.
 */
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [base = 'http://127.0.0.1:3300', label = 'run', ...given] = process.argv.slice(2);
const paths = given.length ? given : ['/', '/features/tasks', '/features/decisions', '/pricing', '/help', '/help/permission-model', '/faq'];
const browser = await chromium.launch({ channel: 'chrome' }); // the installed Chrome, as the e2e tests use
const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function once(path) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__m = { lcp: 0, cls: 0, tbt: 0 };
    new PerformanceObserver((list) => { for (const entry of list.getEntries()) window.__m.lcp = entry.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__m.cls += entry.value; }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((list) => { for (const entry of list.getEntries()) window.__m.tbt += Math.max(0, entry.duration - 50); }).observe({ type: 'longtask', buffered: true });
  });
  let bytes = 0; let js = 0; let requests = 0;
  page.on('response', async (response) => {
    requests += 1;
    const size = Number(response.headers()['content-length'] ?? 0) || (await response.body().catch(() => Buffer.alloc(0))).length;
    bytes += size; if (/\.js(\?|$)/.test(response.url())) js += size;
  });
  await page.goto(`${base}${path}`, { waitUntil: 'load' });
  await page.waitForTimeout(1500); // let LCP and late layout shifts settle
  const timing = await page.evaluate(() => { const nav = performance.getEntriesByType('navigation')[0]; const fcp = performance.getEntriesByName('first-contentful-paint')[0]; return { ttfb: nav.responseStart, domContentLoaded: nav.domContentLoadedEventEnd, load: nav.loadEventEnd, fcp: fcp?.startTime ?? 0, ...window.__m }; });
  await context.close();
  return { ...timing, bytes, js, requests };
}

const results = [];
for (const path of paths) {
  await once(path); // warm the server's own caches once, as a returning visitor's server would be
  const runs = [await once(path), await once(path), await once(path)];
  const pick = (key) => median(runs.map((run) => run[key]));
  const row = { path, ttfbMs: Math.round(pick('ttfb')), fcpMs: Math.round(pick('fcp')), lcpMs: Math.round(pick('lcp')), cls: Number(pick('cls').toFixed(3)), tbtMs: Math.round(pick('tbt')), loadMs: Math.round(pick('load')), jsKb: Math.round(pick('js') / 1024), totalKb: Math.round(pick('bytes') / 1024), requests: pick('requests') };
  results.push(row); console.log(JSON.stringify(row));
}
writeFileSync(new URL(`./pages-${label}.json`, import.meta.url), JSON.stringify({ label, base, results }, null, 1));
await browser.close();
