// Mirrored spectrum: bass in the middle, treble at the edges, a reflection below.
// Red caps ride on the bars and fall slowly; hard hits throw sparks.
import { RN, G, TINT, hash } from './visuals-engine.js';

let n = 0, val = new Float32Array(0), cap = new Float32Array(0), capV = new Float32Array(0), lastT = Infinity;
const sparks = [];

function level(ctx, c, t) {                                  // c: 0 in the middle .. 1 at the edge
  const lv = ctx.lv;
  if (lv && lv.length) {
    const p = Math.min(lv.length - 1, c * lv.length * 0.85), i = Math.floor(p), j = Math.min(lv.length - 1, i + 1), w = p - i;
    return 0.02 + 0.96 * (lv[i] * (1 - w) + lv[j] * w);
  }
  const beat = Math.pow(Math.max(0, Math.sin(t * 6.2)), 6), x = c * 60;         // nothing playing: a calm idle pattern
  const w = Math.abs(Math.sin(x * 0.31 + t * 2.1) * Math.sin(x * 0.09 - t * 1.3)) * 0.7 + Math.abs(Math.cos(x * 0.04 + t * 0.7)) * 0.3;
  return Math.exp(-c * c * 4.4) * (0.03 + ctx.energy * (0.18 + 0.65 * w + 0.17 * beat));
}

export default {
  name: 'signal',
  render(g, t, ctx) {
    const { cols, rows, put } = g;
    const BW = cols > 150 ? 3 : 2, STEP = BW + 1, bars = Math.floor((cols + 1) / STEP), x0 = Math.floor((cols - (bars * STEP - 1)) / 2);
    if (bars !== n) { n = bars; val = new Float32Array(n); cap = new Float32Array(n); capV = new Float32Array(n); sparks.length = 0; }
    let dt = t - lastT; if (!(dt > 0) || dt > 0.1) dt = t < lastT ? 0 : 0.016;
    if (t < lastT) { val.fill(0); cap.fill(0); capV.fill(0); sparks.length = 0; }
    lastT = t;
    const mid = Math.floor(rows * 0.6), up = mid - Math.max(3, Math.floor(rows * 0.1)), half = (bars - 1) / 2 || 1;

    // faint scale lines behind the bars
    for (let q = 1; q <= 3; q++) {
      const y = mid - Math.round(up * q / 4);
      for (let x = (q & 1) * 2; x < cols; x += 4) put(y * cols + x, 0.1, G('.'), TINT.neutral);
    }
    for (let x = 0; x < cols; x++) put(mid * cols + x, 0.3, G('_'), TINT.neutral);

    for (let k = 0; k < bars; k++) {
      const c = Math.abs(k - half) / half, e = 1 / half;                        // neighbours blend a little, so it reads as one shape
      const target = Math.min(1, 0.5 * level(ctx, c, t) + 0.25 * level(ctx, Math.max(0, c - e), t) + 0.25 * level(ctx, Math.min(1, c + e), t));
      val[k] += (target - val[k]) * (target > val[k] ? 0.55 : 0.2);            // quick up, slower down
      const v = val[k], h = v * up, top = Math.floor(h), bx = x0 + k * STEP;
      if (v >= cap[k]) {
        if (v - cap[k] > 0.12 && v > 0.45 && sparks.length < 90) sparks.push({ x: bx + BW / 2, y: mid - h, vy: 7 + 9 * hash(k, t, 1), vx: (hash(k, t, 2) - 0.5) * 5, life: 1 });
        cap[k] = v; capV[k] = 0;
      } else { capV[k] += dt * 1.4; cap[k] = Math.max(v, cap[k] - capV[k] * dt); }
      const hot = v > 0.6;
      for (let d = 0; d <= top; d++) {
        const f = top ? d / top : 1, tip = d >= top - 1 && top > 3;
        const b = tip ? 1 : 0.22 + 0.62 * f * f, gl = Math.max(2, Math.round((tip ? 0.95 : 0.25 + 0.6 * f) * RN));
        const tn = tip || (hot && f > 0.72) ? TINT.red : TINT.neutral;
        for (let w = 0; w < BW; w++) {
          const x = bx + w; if (x < 0 || x >= cols) continue;
          const edge = BW > 2 && (w === 0 || w === BW - 1) ? 0.8 : 1;          // a touch of roundness on wide bars
          if (mid - d >= 0) put((mid - d) * cols + x, b * edge, gl, tn);
        }
      }
      // reflection: shorter, fading, shimmering
      const depth = Math.min(rows - 1 - mid, Math.floor(top * 0.6));
      for (let d = 1; d <= depth; d++) {
        const f = 1 - d / (depth + 1), ripple = 0.75 + 0.25 * Math.sin(d * 1.3 - t * 5 + k * 0.5), b = 0.34 * f * ripple;
        if (b < 0.05) continue;
        for (let w = 0; w < BW; w++) { const x = bx + w; if (x >= 0 && x < cols) put((mid + d) * cols + x, b, Math.max(2, Math.round(b * 1.6 * RN)), hot && d < 3 ? TINT.red : TINT.neutral); }
      }
      // the cap that rides on top
      const cy = mid - Math.floor(cap[k] * up) - 2;
      if (cy >= 0 && cap[k] > 0.04) for (let w = 0; w < BW; w++) { const x = bx + w; if (x >= 0 && x < cols) put(cy * cols + x, 0.95, G('='), TINT.red); }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.y -= s.vy * dt; s.x += s.vx * dt; s.vy *= 1 - 1.2 * dt; s.life -= dt * 1.3;
      const x = Math.round(s.x), y = Math.round(s.y);
      if (s.life <= 0 || y < 0 || x < 0 || x >= cols) { sparks.splice(i, 1); continue; }
      put(y * cols + x, 0.25 + 0.75 * s.life, G(s.life > 0.66 ? '*' : s.life > 0.33 ? '+' : '.'), s.life > 0.4 ? TINT.red : TINT.neutral);
    }
  },
};
