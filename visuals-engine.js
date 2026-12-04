// Character-grid renderer. Modes fill a grid of (brightness, glyph, tint);
// the engine paints it from a pre-drawn sheet of glyphs and runs the frame loop.
export const RAMP = " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
export const RN = RAMP.length - 1;
export const RAINSET = "0123456789ABCDEF<>/\\[]{}=+*#";
const GLYPHS = RAMP + RAINSET;
export const G_RAIN = RAMP.length;                 // first rain glyph
export const G = ch => GLYPHS.indexOf(ch);        // glyph index for a character
export const TINT = { neutral: 0, red: 1, green: 2 };

export const hash = (x, y, s) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
export const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

const LUT_N = 24;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function lut(stops) {
  const [a, b, c] = stops.map(hex);
  return Array.from({ length: LUT_N }, (_, i) => {
    const f = i / (LUT_N - 1), [p, q, g] = f < 0.6 ? [a, b, f / 0.6] : [b, c, (f - 0.6) / 0.4];
    return 'rgb(' + p.map((v, k) => Math.round(v + (q[k] - v) * g)).join(',') + ')';
  });
}
const LUTS = [lut(['#1a1c24', '#8d93a6', '#ffffff']), lut(['#33040c', '#e0182d', '#ffb3ad']), lut(['#0b2314', '#2c9a57', '#b4f2c6'])];
const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';

export function createEngine(canvas, modeList) {
  const c2d = canvas.getContext('2d');
  const modes = new Map(modeList.map(m => [m.name, m]));
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const g = { cols: 0, rows: 0, cw: 5, ch: 9, W: 0, H: 0, bright: new Float32Array(0), zbuf: new Float32Array(0), glyph: new Uint8Array(0), tint: new Uint8Array(0), put: null };
  g.put = (i, b, gl, t) => { g.bright[i] = b; g.glyph[i] = gl; g.tint[i] = t; };
  // What modes can read each frame: lv = loudness per pitch range (null when silent), bass = smoothed low end,
  // kick = 1 on a hard low hit then fading, loud = slow overall loudness, level(p) = loudness at p (0 low .. 1 high).
  const ctx = { energy: 1, lv: null, bass: 0, kick: 0, loud: 0, t: 0, cover: null, frame: 0, level: null };
  let bassWas = 0, bassAvg = 0;
  ctx.level = p => {
    const lv = ctx.lv;
    if (lv && lv.length) { const q = Math.max(0, Math.min(1, p)) * (lv.length - 1), i = Math.floor(q), j = Math.min(lv.length - 1, i + 1), w = q - i; return lv[i] * (1 - w) + lv[j] * w; }
    const x = p * 24, tt = ctx.t, beat = Math.pow(Math.max(0, Math.sin(tt * 6.2)), 6);       // nothing playing: a calm idle pattern
    const w = Math.abs(Math.sin(x * 0.61 + tt * 2.1) * Math.sin(x * 0.23 - tt * 1.3)) * 0.7 + Math.abs(Math.cos(x * 0.11 + tt * 0.7)) * 0.3;
    return Math.exp(-p * 1.6) * ctx.energy * (0.15 + 0.6 * w + 0.25 * beat);
  };
  let levels = null, mode = modes.keys().next().value, t = reduced ? 9 : 0, target = 1, last = 0, running = false, raf = 0;
  let atlas = null, cwp = 0, chp = 0, ox = 0, cost = 0, frameNo = 0;
  // Keeping it smooth on slower devices: frames are skipped, the characters never get bigger.
  // `light` (a setting) draws at most every second frame.
  let light = false;

  function buildAtlas() {
    atlas = document.createElement('canvas');
    atlas.width = GLYPHS.length * cwp; atlas.height = LUTS.length * LUT_N * chp;
    const a = atlas.getContext('2d');
    a.font = `${(cwp / 0.6).toFixed(2)}px ${FONT}`; a.textBaseline = 'middle'; a.textAlign = 'center';
    for (let tn = 0; tn < LUTS.length; tn++) for (let l = 0; l < LUT_N; l++) {
      a.fillStyle = LUTS[tn][l];
      const y = (tn * LUT_N + l) * chp;
      for (let k = 1; k < GLYPHS.length; k++) {
        a.save(); a.beginPath(); a.rect(k * cwp, y, cwp, chp); a.clip();
        a.fillText(GLYPHS[k], k * cwp + cwp / 2, y + chp / 2); a.restore();
      }
    }
  }
  function resize() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(globalThis.devicePixelRatio || 1, 3);
    if (!r.width || !r.height) return;
    g.W = r.width; g.H = r.height;
    canvas.width = Math.round(g.W * dpr); canvas.height = Math.round(g.H * dpr);
    const w = Math.max(5, Math.round(Math.max(3.2, Math.min(5, g.W / 240)) * dpr)), h = Math.round(w * 1.85);
    if (w !== cwp || h !== chp || !atlas) { cwp = w; chp = h; buildAtlas(); }
    g.cw = cwp / dpr; g.ch = chp / dpr;
    g.cols = Math.floor(canvas.width / cwp); g.rows = Math.floor(canvas.height / chp);
    ox = Math.floor((canvas.width - g.cols * cwp) / 2);
    const n = g.cols * g.rows;
    g.bright = new Float32Array(n); g.zbuf = new Float32Array(n); g.glyph = new Uint8Array(n); g.tint = new Uint8Array(n);
  }
  function draw() {
    if (!g.cols) resize();
    if (!g.cols) return;
    g.bright.fill(0);
    ctx.lv = levels ? levels() : null;
    let bass = 0, loud = 0;
    if (ctx.lv && ctx.lv.length) {
      const k = Math.max(1, Math.floor(ctx.lv.length * 0.15));
      for (let i = 0; i < k; i++) bass += ctx.lv[i];
      bass /= k;
      for (let i = 0; i < ctx.lv.length; i++) loud += ctx.lv[i];
      loud /= ctx.lv.length;
    }
    ctx.bass += (bass - ctx.bass) * 0.35;
    ctx.loud += (loud - ctx.loud) * 0.03;
    bassAvg += (bass - bassAvg) * 0.04;
    ctx.kick *= 0.86;
    if (bass - bassWas > 0.08 && bass > bassAvg + 0.12) ctx.kick = Math.max(ctx.kick, Math.min(1, 0.3 + (bass - bassAvg) * 1.7));
    bassWas = bass;
    ctx.t = t;
    try { modes.get(mode).render(g, t, ctx); } catch (e) { console.error(e); }
    c2d.setTransform(1, 0, 0, 1, 0, 0);
    c2d.clearRect(0, 0, canvas.width, canvas.height);
    const { cols, rows, bright, glyph, tint } = g;
    for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {
      const b = bright[i], gl = glyph[i];
      if (!b || !gl) continue;
      c2d.drawImage(atlas, gl * cwp, (tint[i] * LUT_N + Math.min(LUT_N - 1, (b * LUT_N) | 0)) * chp, cwp, chp, ox + x * cwp, y * chp, cwp, chp);
    }
  }
  function frame(now) {
    raf = 0;
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    ctx.energy += (target - ctx.energy) * Math.min(1, dt * 4);
    t += dt * (0.2 + 0.8 * ctx.energy);
    const every = cost > 22 ? 3 : cost > 9 || light ? 2 : 1;   // a heavy scene on a slow device: draw every 2nd or 3rd frame
    if (++frameNo % every === 0) {
      const a = performance.now(); draw(); cost += (performance.now() - a - cost) * 0.1;
    }
    if (!reduced) raf = requestAnimationFrame(frame);
  }
  function kick() { if (running && !raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { resize(); if (reduced && running) draw(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else kick(); });

  return {
    modes: () => [...modes.keys()],
    label: name => ((modes.get(name) || {}).label || name).toUpperCase(),
    mode: () => mode,
    setMode(name) { if (modes.has(name)) { mode = name; if (!reduced) t = 0; if (reduced && running) draw(); } },
    // 'full' or 'light' (half the frame rate: easier on battery and older devices; same characters)
    setDetail(kind) { light = kind === 'light'; },
    detail: () => ({ light, cols: g.cols }),
    setEnergy(v) { target = v; },
    setLevels(fn) { levels = fn; },
    // A real picture is shown in the middle (its side as a share of the smaller screen side): modes draw around it.
    setFrame(share) { ctx.frame = share || 0; },
    async setCover(blob) {
      ctx.cover = null;
      if (!blob) return false;
      try {
        const bmp = await createImageBitmap(blob), n = 160, off = document.createElement('canvas');
        off.width = off.height = n;
        off.getContext('2d').drawImage(bmp, 0, 0, n, n);
        const data = off.getContext('2d').getImageData(0, 0, n, n).data, hist = new Uint32Array(256);
        for (let k = 0; k < data.length; k += 4) hist[(0.3 * data[k] + 0.59 * data[k + 1] + 0.11 * data[k + 2]) | 0]++;
        // dark or flat pictures are stretched to the full range of characters: from the darkest 4% to the brightest 2%
        const at = share => { let sum = 0, i = 0; for (; i < 255 && sum + hist[i] < n * n * share; i++) sum += hist[i]; return i / 255; };
        const lo = at(0.04), hi = Math.max(lo + 0.2, at(0.98));
        ctx.cover = { n, data, lo, span: hi - lo };
      } catch { ctx.cover = null; }
      return !!ctx.cover;
    },
    start() { running = true; resize(); kick(); },
    stop() { running = false; cancelAnimationFrame(raf); raf = 0; },
    drawOnce: draw,
  };
}
