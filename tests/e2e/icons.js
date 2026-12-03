// Renders the app icons from the rose renderer. Run once: node tests/e2e/icons.js
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from './serve.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const server = await serve(root), browser = await chromium.launch();
for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['apple-touch-icon', 180]]) {
  const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: size / 512 });
  await page.goto(server.url + 'tests/e2e/icon.html');
  await page.waitForFunction(() => window.done);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(root, 'icons', name + '.png') });
  await page.close();
}
await browser.close(); server.close();
