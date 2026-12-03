// The current song's cover art as characters. Falls back to the rose without a cover.
import { RN, TINT } from './visuals-engine.js';
import { renderRose } from './visuals-rose.js';
export default {
  name: 'cover',
  render(g, t, ctx) {
    const cv = ctx.cover;
    if (!cv) return renderRose(g, t, ctx);
    const { cols, rows, cw, ch, W, H, put } = g;
    const side = Math.min(W, H) * 0.84, w = Math.floor(side / cw), h = Math.floor(side / ch);
    const x0 = ((cols - w) / 2) | 0, y0 = ((rows - h) / 2) | 0, { n, data } = cv, reveal = Math.min(1, t / 1.5);
    for (let y = 0; y < h; y++) {
      if (y / h > reveal) break;
      const shimmer = 0.9 + 0.1 * Math.sin(y * 0.45 - t * 1.8);
      for (let x = 0; x < w; x++) {
        const px = Math.min(n - 1, (x / w * n) | 0), py = Math.min(n - 1, (y / h * n) | 0), k = (py * n + px) * 4;
        const r = data[k], gg = data[k + 1], b = data[k + 2];
        const lum = (0.3 * r + 0.59 * gg + 0.11 * b) / 255 * shimmer;
        if (lum < 0.05) continue;
        const col = x0 + x, row = y0 + y;
        if (col < 0 || col >= cols || row < 0 || row >= rows) continue;
        put(row * cols + col, Math.min(1, lum), Math.max(1, Math.round(lum * RN)), r > gg * 1.35 && r > b * 1.35 ? TINT.red : TINT.neutral);
      }
    }
  },
};
