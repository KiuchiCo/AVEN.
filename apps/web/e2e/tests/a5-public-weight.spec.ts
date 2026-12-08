import { expect, test } from '@playwright/test';
import { gzipSync } from 'node:zlib';

/**
 * Public pages must not carry the app's phrase dictionary. It is about 200 KB per language and every public page used to download the English one
 * through the footer's "Personalise" button. The dictionary now loads only when that dialog opens. This prints the JavaScript each page downloads
 * (gzip estimate of what the browser received) and fails if any script on a public page contains the dictionary.
 */
const pages = ['/', '/pricing', '/faq', '/help', '/help/permission-model', '/features/tasks', '/features/pulse', '/product'];

for (const path of pages) {
  test(`${path} downloads no phrase dictionary`, async ({ page }) => {
    const scripts: { url: string; bytes: number; gzip: number; dictionary: boolean }[] = [];
    page.on('response', async (response) => {
      if (!/\.js(\?|$)/.test(response.url()) || response.status() !== 200) return;
      const body = await response.body().catch(() => null); if (!body) return;
      const text = body.toString('utf8');
      scripts.push({ url: response.url().split('/').pop()!.slice(0, 40), bytes: body.length, gzip: gzipSync(body).length, dictionary: text.includes('"nf.heading"') || text.includes('nf.title') || text.includes('"exp.open"') });
    });
    await page.goto(path); await page.waitForLoadState('networkidle');
    const total = scripts.reduce((sum, item) => sum + item.gzip, 0);
    console.log(`${path}: ${scripts.length} scripts, ${(total / 1024).toFixed(0)} kB gzip; largest ${scripts.sort((a, b) => b.gzip - a.gzip).slice(0, 3).map((item) => `${item.url} ${(item.gzip / 1024).toFixed(0)} kB`).join(', ')}`);
    expect(scripts.filter((item) => item.dictionary).map((item) => item.url), `${path} downloaded the dictionary`).toEqual([]);
  });
}
