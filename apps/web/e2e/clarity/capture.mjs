// Website clarity benchmark: captures the public website as evidence for a five-persona audit
// (docs/website-clarity-audit/BENCHMARK.md explains how and when to run it).
//
//   node e2e/clarity/capture.mjs <base-url> <out-dir> [--shots]
//
// For every public page in the sitemap it records the visible text, the heading outline, links and calls to action, sideways
// overflow at 1440 and 390 px and the axe WCAG 2.2 AA violations, into <out-dir>/pages.json. With --shots it also takes
// viewport screenshots of the main and feature pages at 1440, 1280, 768, 390 and 320 px into <out-dir>/shots/.
// It reads the site only; nothing is signed in and nothing is changed.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const [base = 'http://localhost:3000', out = 'clarity-out', flag] = process.argv.slice(2);
const shots = flag === '--shots';
const axePath = createRequire(import.meta.url).resolve('axe-core');
mkdirSync(`${out}/shots`, { recursive: true });

const sitemap = await (await fetch(`${base}/sitemap.xml`)).text();
const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname).filter((p) => !p.startsWith('/sign-'));
const main = paths.filter((p) => !p.startsWith('/help/') || p === '/help');
const widths = [1440, 1280, 768, 390, 320];

const browser = await chromium.launch({ channel: 'chrome' });
const results = [];
/** One page, read at 1440 and 390 px; retried when the page reloads underneath the reading (a dev server can do that). */
async function capture(path) {
  const record = { path };
  for (const width of [1440, 390]) {
    // Reduced motion: the site's scroll-driven reveals would otherwise be measured half-faded and reported as contrast failures.
    const page = await browser.newPage({ viewport: { width, height: width > 800 ? 900 : 844 }, bypassCSP: true, reducedMotion: 'reduce' });
    const response = await page.goto(base + path, { waitUntil: 'load' }).catch((error) => ({ status: () => `error ${error.message}` }));
    await page.waitForTimeout(900);
    if (width === 1440) {
      record.status = response.status();
      Object.assign(record, await page.evaluate(() => {
        const main = document.querySelector('main') ?? document.body;
        const visible = (el) => el.checkVisibility?.() ?? true;
        return {
          title: document.title,
          description: document.querySelector('meta[name="description"]')?.content ?? '',
          headings: [...main.querySelectorAll('h1, h2, h3')].filter(visible).map((h) => `${h.tagName}: ${h.textContent.trim().replace(/\s+/g, ' ')}`),
          ctas: [...main.querySelectorAll('a.site-btn, a[class*="btn"], button[class*="btn"]')].filter(visible).map((a) => `${a.textContent.trim().replace(/\s+/g, ' ')} -> ${a.getAttribute('href') ?? '(button)'}`),
          nav: [...document.querySelectorAll('header a, header button')].filter(visible).map((a) => a.textContent.trim().replace(/\s+/g, ' ')).filter(Boolean),
          words: (main.innerText.match(/\S+/g) ?? []).length,
          text: main.innerText.replace(/\n{3,}/g, '\n\n').trim(),
        };
      }));
      await page.addScriptTag({ path: axePath });
      record.axe = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })).violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, target: v.nodes[0]?.target.join(' ') })));
    }
    record[`overflow${width}`] = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.close();
  }
  return record;
}
for (const path of paths) {
  let record;
  for (let attempt = 1; !record; attempt += 1) {
    try { record = await capture(path); } catch (error) { if (attempt >= 3) record = { path, status: `failed: ${error.message.split('\n')[0]}`, axe: [], words: 0 }; }
  }
  results.push(record);
  process.stdout.write(`${record.status} ${path} words=${record.words} axe=${record.axe.length} overflow=${record.overflow1440}/${record.overflow390}\n`);
}

if (shots) {
  for (const path of main) {
    for (const width of widths) {
      if (path.startsWith('/features/') && ![1440, 390].includes(width)) continue;
      const page = await browser.newPage({ viewport: { width, height: width > 800 ? 900 : 844 } });
      await page.goto(base + path, { waitUntil: 'load' }).catch(() => null); await page.waitForTimeout(600);
      await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
      await page.waitForTimeout(500);
      const name = (path === '/' ? 'home' : path.slice(1).replace(/\//g, '_')) + `@${width}`;
      await page.screenshot({ path: `${out}/shots/${name}.jpg`, type: 'jpeg', quality: 70, fullPage: true }).catch((error) => console.log(`screenshot failed: ${name}: ${error.message.split('\n')[0]}`));
      await page.close();
    }
  }
}
await browser.close();
writeFileSync(`${out}/pages.json`, JSON.stringify({ base, captured: new Date().toISOString(), pages: results }, null, 1));
console.log(`${results.length} pages -> ${out}/pages.json${shots ? `, screenshots -> ${out}/shots` : ''}`);
