// Stacked ridgelines, like the famous pulsar plot: every line is the sound at one past moment,
// the newest in front, older ones gliding away behind it. A hard low hit leaves a red line that travels back.
import { G, TINT, hash, smooth } from './visuals-engine.js';

const K = 64, S = K + 1;                                      // samples along one line, plus one slot for its red mark
const MAXN = 34, R = MAXN + 2, STEP = 0.13, SLOPE = 1;        // lines at most, rows of history, seconds per line, steepest step per column
const FLAT = G('_'), UP = G('/'), DOWN = G('\\'), DOT = G('.');
const cur = new Float32Array(S), raw = new Float32Array(K + 2), hist = new Float32Array(R * S);
let ys = new Float32Array(0), hor = new Int16Array(0);        // one line's ridge at every column edge; the highest cell taken per column
let lastT = Infinity, pushT = 0, sinceRed = 99;

function listen(ctx, t) {                                     // the sound right now as one ridge: low notes near the middle, flat ends
  const gain = 0.5 + ctx.loud + 0.6 * ctx.kick, quiet = 0.25 + 0.75 * Math.min(1, ctx.energy), calm = ctx.lv ? 1 - quiet : 1;
  for (let k = 0; k < K; k++) {
    const u = k / (K - 1) * 2 - 0.96, c = Math.abs(u);        // a little off-centre and lopsided, like the real thing
    const p = Math.min(1, u < 0 ? Math.pow(c / 0.46, 1.1) : Math.pow(c / 0.7, 1.9)), env = smooth((0.68 - c) / 0.5);
    const v = Math.min(1, ctx.level(p) * (1 + p) / quiet);
    const lump = 0.55 + 0.45 * Math.sin(u * 27 + 1.7 * Math.sin(u * 9 + t * 1.3)) * Math.sin(u * 15 + 1 - t * 0.7);   // peaks that wander
    const swell = 0.5 + 0.5 * Math.sin(u * 16 + t * 1.3) * Math.sin(u * 6 - t * 0.8);                               // slow ripples when nothing plays
    raw[k + 1] = env * Math.max(0, Math.min(1, v * v * gain * lump + 0.3 * calm * swell * swell) - 0.03);         // v*v: only heavy moments stand tall
  }
  for (let k = 0; k < K; k++) {
    const h = 0.25 * raw[k] + 0.5 * raw[k + 1] + 0.25 * raw[k + 2];
    cur[k] += (h - cur[k]) * (h > cur[k] ? 0.6 : 0.25);       // quick up, slower down
  }
  cur[K] = Math.max(cur[K], ctx.kick);                        // the hardest hit since the last line was stored
}

export default {
  name: 'pulsar', label: 'PULSAR',
  render(g, t, ctx) {
    const { cols, rows, cw, W, H, put } = g;
    if (hor.length !== cols) { ys = new Float32Array(cols + 1); hor = new Int16Array(cols); }
    if (t < lastT) {                                          // the mode was (re)opened: start from a full page, not an empty one
      cur.fill(0); pushT = t; sinceRed = 99;
      for (let i = R - 1; i >= 0; i--) { listen(ctx, t - i * STEP); listen(ctx, t - i * STEP); hist.set(cur, i * S); hist[i * S + K] = 0; }
      cur[K] = 0;
    }
    lastT = t;
    listen(ctx, t);
    while (t - pushT >= STEP) {                               // store a line; everything older moves one place back
      hist.copyWithin(S, 0, (R - 1) * S); hist.set(cur);
      hist[K] = cur[K] > 0.8 && sinceRed > 8 ? 1 : 0;        // red only for the hard hits, and never two close together
      sinceRed = hist[K] ? 0 : sinceRed + 1; cur[K] = 0; pushT += STEP;
    }
    const frac = (t - pushT) / STEP, liveRed = cur[K] > 0.8 && sinceRed > 8;

    // layout: lines two rows apart, the stack centred, a plot that stays poster-shaped on a wide screen
    const N = Math.max(8, Math.min(MAXN, Math.floor(rows * 0.78 / 2))), sp = Math.max(2, Math.floor(rows * 0.74 / N)), span = sp * (N - 1);
    const cx = cols / 2, HW = Math.min(0.41 * W, 0.58 * H) / cw, yF = Math.min(rows - 3, Math.round((rows + span + sp * 5) / 2));
    const maxH = Math.max(2, Math.min(sp * 8, (yF - span - 1) / 0.66));
    hor.fill(rows);

    for (let i = 0; i < N; i++) {                             // front to back, so nearer ridges hide what lies behind them
      const a = i / (N - 1), s = 1 - 0.34 * a, hw = HW * s, base = yF - i * sp;                // far lines: narrower, lower, dimmer
      const jf = i - frac, j = Math.floor(jf), w = jf - j, oa = j * S, ob = (j + 1) * S;      // this line shows the sound i steps ago:
      const x0 = Math.max(0, Math.round(cx - hw)), x1 = cols - x0;                           // a blend of two stored lines, so it glides
      for (let x = x0; x <= x1; x++) {
        const kf = Math.max(0, Math.min(K - 1.001, ((x - cx) / hw + 1) * 0.5 * (K - 1))), k = kf | 0, wk = kf - k;
        const va = j < 0 ? cur[k] * (1 - wk) + cur[k + 1] * wk : hist[oa + k] * (1 - wk) + hist[oa + k + 1] * wk;
        const vb = hist[ob + k] * (1 - wk) + hist[ob + k + 1] * wk;
        ys[x] = base + 1 - Math.round((va * (1 - w) + vb * w) * maxH * s);
      }
      for (let x = x0 + 1; x <= x1; x++) if (ys[x] > ys[x - 1] + SLOPE) ys[x] = ys[x - 1] + SLOPE;   // no cliffs: a tall peak gets a wide foot
      for (let x = x1 - 1; x >= x0; x--) if (ys[x] > ys[x + 1] + SLOPE) ys[x] = ys[x + 1] + SLOPE;
      const red = j < 0 ? liveRed || hist[ob + K] * w > 0.5 : hist[oa + K] * (1 - w) + hist[ob + K] * w > 0.5;
      const tn = red ? TINT.red : TINT.neutral, b = red ? 0.74 - 0.14 * a + (i ? 0 : 0.26 * ctx.kick) : 1 - 0.66 * Math.pow(a, 0.8);
      for (let x = x0; x < x1; x++) {                         // level ground is '_', a step up or down is drawn with slashes
        const yl = ys[x], yr = ys[x + 1], flat = yl === yr, hi = Math.max(0, Math.min(yl, yr, rows)), top = hor[x];
        const y0 = flat ? hi - 1 : hi, y1 = Math.min(top, flat ? hi : Math.max(yl, yr)), gl = flat ? FLAT : yl > yr ? UP : DOWN;
        for (let y = Math.max(0, y0); y < y1; y++) put(y * cols + x, b, gl, tn);
        if (y0 < top) hor[x] = Math.max(0, y0);
      }
    }
    const tw = Math.floor(t * 1.5);                           // a few faint stars in the empty sky
    for (let k = 0, n = Math.round(cols * rows / 420); k < n; k++) {
      const x = (hash(k, 1, 7) * cols) | 0, y = (hash(k, 2, 7) * rows * 0.9) | 0;
      if (y < hor[x] - 2) put(y * cols + x, 0.2 + 0.3 * hash(k, tw, 3), DOT, TINT.neutral);
    }
  },
};
