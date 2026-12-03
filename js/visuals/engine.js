// Character-grid renderer. Modes fill a grid of (brightness, glyph, tint);
// the engine paints it to the canvas and runs the frame loop.
export const RAMP = " .,:;~-+=*x%#$@";
export const RN = RAMP.length - 1;
export const RAINSET = "0123456789ABCDEF<>/\\[]{}=+*#";
export const G_BAR = RAMP.length;          // '|'
export const G_RAIN = RAMP.length + 1;     // first rain glyph
const GLYPHS = RAMP + '|' + RAINSET;
export const TINT = { neutral: 0, red: 1, green: 2 };

export const hash = (x, y, s) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
export const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

const LUT_N = 28;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function lut(stops) {
  const [a, b, c] = stops.map(hex);
  return Array.from({ length: LUT_N }, (_, i) => {
    const f = i / (LUT_N - 1), [p, q, g] = f < 0.6 ? [a, b, f / 0.6] : [b, c, (f - 0.6) / 0.4];
    return 'rgb(' + p.map((v, k) => Math.round(v + (q[k] - v) * g)).join(',') + ')';
  });
}
const LUTS = [lut(['#1d1f27', '#8d93a6', '#ffffff']), lut(['#3a0510', '#e0182d', '#ff9a96']), lut(['#0d2616', '#2c9a57', '#b4f2c6'])];
const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';

export function createEngine(canvas, modeList) {
  const c2d = canvas.getContext('2d');
  const modes = new Map(modeList.map(m => [m.name, m]));
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const g = { cols: 0, rows: 0, cw: 6, ch: 11, W: 0, H: 0, bright: new Float32Array(0), zbuf: new Float32Array(0), put: null };
  let glyph = new Uint8Array(0), tint = new Uint8Array(0);
  g.put = (i, b, gl, t) => { g.bright[i] = b; glyph[i] = gl; tint[i] = t; };
  const ctx = { energy: 1, levels: null, cover: null };
  let mode = modes.keys().next().value, t = reduced ? 9 : 0, target = 1, last = 0, running = false, raf = 0;

  function resize() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    if (!r.width || !r.height) return;
    g.W = r.width; g.H = r.height;
    canvas.width = Math.round(g.W * dpr); canvas.height = Math.round(g.H * dpr);
    c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.cw = Math.max(4.6, Math.min(6.2, g.W / 210)); g.ch = g.cw * 1.85;
    g.cols = Math.floor(g.W / g.cw); g.rows = Math.floor(g.H / g.ch);
    const n = g.cols * g.rows;
    g.bright = new Float32Array(n); g.zbuf = new Float32Array(n); glyph = new Uint8Array(n); tint = new Uint8Array(n);
  }
  function draw() {
    if (!g.cols) resize();
    if (!g.cols) return;
    g.bright.fill(0);
    const m = modes.get(mode);
    try { m.render(g, t, ctx); } catch (e) { console.error(e); }
    c2d.clearRect(0, 0, g.W, g.H);
    c2d.font = (g.cw / 0.6).toFixed(2) + 'px ' + FONT;
    c2d.textBaseline = 'top';
    const ox = (g.W - g.cols * g.cw) / 2, { cols, rows, cw, ch, bright } = g;
    for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {
      const b = bright[i]; if (!b) continue;
      c2d.fillStyle = LUTS[tint[i]][Math.min(LUT_N - 1, (b * LUT_N) | 0)];
      c2d.fillText(GLYPHS[glyph[i]], ox + x * cw, y * ch);
    }
  }
  function frame(now) {
    raf = 0;
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    ctx.energy += (target - ctx.energy) * Math.min(1, dt * 4);
    t += dt * (0.2 + 0.8 * ctx.energy);
    draw();
    if (!reduced) raf = requestAnimationFrame(frame);
  }
  function kick() { if (running && !raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { resize(); if (reduced && running) draw(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else kick(); });

  return {
    modes: () => [...modes.keys()],
    mode: () => mode,
    setMode(name) { if (modes.has(name)) { mode = name; if (!reduced) t = 0; if (reduced && running) draw(); } },
    setEnergy(v) { target = v; },
    setLevels(fn) { ctx.levels = fn; },
    async setCover(blob) {
      ctx.cover = null;
      if (!blob) return;
      try {
        const bmp = await createImageBitmap(blob), n = 72, off = document.createElement('canvas');
        off.width = off.height = n;
        off.getContext('2d').drawImage(bmp, 0, 0, n, n);
        ctx.cover = { n, data: off.getContext('2d').getImageData(0, 0, n, n).data };
      } catch { ctx.cover = null; }
    },
    start() { running = true; resize(); kick(); },
    stop() { running = false; cancelAnimationFrame(raf); raf = 0; },
    drawOnce: draw,
  };
}
