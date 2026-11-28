// Scratch visual QA: opens the Product menu, points at one item and screenshots it. Usage: node e2e/qa-menu.mjs <out.jpg>
import { chromium } from '@playwright/test';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:3000/', { waitUntil: 'load' }); await page.waitForTimeout(1500);
await page.getByRole('button', { name: 'Product' }).click();
await page.locator('#site-product-menu').getByRole('link', { name: 'Calendar' }).hover();
await page.waitForTimeout(900);
await page.screenshot({ path: process.argv[2], type: 'jpeg', quality: 70 });
await browser.close();
