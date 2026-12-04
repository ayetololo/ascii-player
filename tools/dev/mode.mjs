// Renders one art mode by itself (no app around it), fed by the music-like pattern.
// node tools/dev/mode.mjs <mode> <outdir> [seconds,seconds,...] [idle]
import { createRequire } from 'node:module';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const [mode, out, times = '3,6,9', feed = 'music'] = process.argv.slice(2);
const { serve } = await import(root + '/tests/e2e/serve.js');
const { chromium } = createRequire(import.meta.url)('playwright');
const PAGE = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#040405;overflow:hidden}canvas{position:absolute;inset:0;width:100%;height:100%}</style><canvas id="cv"></canvas>
<script type="module">
import { createEngine } from './js/visuals/engine.js'; import { synthLevels } from './js/synth.js';
const q = new URLSearchParams(location.search), mod = (await import('./js/visuals/' + q.get('m') + '.js')).default;
const e = createEngine(document.getElementById('cv'), [mod]), lv = new Float32Array(24), t0 = performance.now();
if (q.get('feed') === 'idle') e.setEnergy(0.1); else e.setLevels(() => synthLevels('sp:demo-track', (performance.now() - t0) / 1000 + 62, lv));
e.start(); window.__e = e;
</script>`;
const s = await serve(root), b = await chromium.launch();
for (const [n, w, h, dpr] of [['ph', 390, 605, 3], ['pc', 1280, 656, 1]]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => { if (m.type() === 'error') console.log('console', m.text()); });
  await p.route('**/__mode.html*', r => r.fulfill({ status: 200, contentType: 'text/html', body: PAGE }));
  await p.goto(`${s.url}__mode.html?m=${mode}&feed=${feed}`); await p.waitForFunction(() => window.__e);
  let at = 0;
  for (const t of times.split(',').map(Number)) { await p.waitForTimeout((t - at) * 1000); at = t; await p.screenshot({ path: `${out}/${mode}-${n}-${feed === 'idle' ? 'idle-' : ''}${t}.png` }); }
  const ms = await p.evaluate(() => { const a = performance.now(); for (let i = 0; i < 40; i++) window.__e.drawOnce(); return (performance.now() - a) / 40; });
  console.log(n, 'draw ms per frame', ms.toFixed(1));
  await p.close();
}
await b.close(); s.close();
