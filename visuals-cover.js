// The current song's cover in the middle (as characters, or the real picture when the app shows that
// on top), with the sound glowing calmly out from its edges. Falls back to the rose without a cover.
import { RN, TINT } from './visuals-engine.js';
import { renderRose } from './visuals-rose.js';
export const COVER_SHARE = 0.7;                             // the cover's side as a share of the smaller screen side
const N = 48, glow = new Float32Array(N);
let lastT = Infinity;
export default {
  name: 'cover',
  render(g, t, ctx) {
    const cv = ctx.cover;
    if (!ctx.frame && !cv) return renderRose(g, t, ctx);
    const { cols, rows, cw, ch, W, H, put } = g;
    const half = Math.min(W, H) * (ctx.frame || COVER_SHARE) / 2, gap = Math.min(cw, ch) * 1.5, cx = cols / 2, cy = rows / 2;
    // the glow follows the sound slowly: quick to rise, slow to fall, so it breathes instead of flickering
    if (t < lastT) glow.fill(0);
    lastT = t;
    for (let k = 0; k < N; k++) { const v = ctx.level(k / (N - 1) * 0.85); glow[k] += (v - glow[k]) * (v > glow[k] ? 0.25 : 0.06); }
    const cap = half * 0.42 * (1 + 0.1 * ctx.kick);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const dx = (x + 0.5 - cx) * cw, dy = (y + 0.5 - cy) * ch, d = Math.max(Math.abs(dx), Math.abs(dy)) - half - gap;
      if (d < 0 || d > cap) continue;
      const q = Math.abs(Math.atan2(dx, -dy)) / Math.PI * (N - 1), i = Math.floor(q), v = glow[i] + (glow[Math.min(N - 1, i + 1)] - glow[i]) * (q - i);
      const len = cap * (0.1 + 0.9 * Math.pow(v, 1.5));
      if (d >= len) continue;
      const b = 1 - d / len;
      put(y * cols + x, (0.12 + 0.55 * b * b) * (0.55 + 0.45 * v), Math.max(1, Math.round((0.1 + 0.55 * b) * RN)), v > 0.75 && b > 0.55 ? TINT.red : TINT.neutral);
    }
    if (ctx.frame || !cv) return;                           // the real picture sits on top of the canvas
    const w = Math.floor(half * 2 / cw), h = Math.floor(half * 2 / ch);
    const x0 = ((cols - w) / 2) | 0, y0 = ((rows - h) / 2) | 0, { n, data, lo, span } = cv, reveal = Math.min(1, t / 1.5), lift = 0.95 + 0.05 * ctx.kick;
    for (let y = 0; y < h; y++) {
      if (y / h > reveal) break;
      const shimmer = (0.9 + 0.1 * Math.sin(y * 0.45 - t * 1.8)) * lift;
      for (let x = 0; x < w; x++) {
        const px = Math.min(n - 1, (x / w * n) | 0), py = Math.min(n - 1, (y / h * n) | 0), k = (py * n + px) * 4;
        const r = data[k], gg = data[k + 1], b = data[k + 2];
        const raw = ((0.3 * r + 0.59 * gg + 0.11 * b) / 255 - lo) / span;
        if (raw < 0.04) continue;
        const lum = Math.pow(Math.min(1, raw), 0.8) * shimmer;
        const col = x0 + x, row = y0 + y;
        if (col < 0 || col >= cols || row < 0 || row >= rows) continue;
        put(row * cols + col, Math.min(1, lum), Math.max(1, Math.round(lum * RN)), r > gg * 1.35 && r > b * 1.35 ? TINT.red : TINT.neutral);
      }
    }
  },
};
