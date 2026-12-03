import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 760 } });
await p.goto('https://ayetololo.github.io/ascii-player/'); await p.waitForFunction(() => window.__app?.ready);
console.log('button visible on live site:', await p.locator('#installApp').isVisible(), '| text:', await p.textContent('#installApp'));
await p.screenshot({ path: process.argv[2] + '/live-top.png', clip: { x: 0, y: 0, width: 1200, height: 120 } });
await b.close();
