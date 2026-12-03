// Mirrored spectrum. Uses real audio levels when available, otherwise a simulation.
import { RN, G_BAR, TINT } from './visuals-engine.js';
export default {
  name: 'signal',
  render(g, t, ctx) {
    const { cols, rows, put } = g, e = ctx.energy;
    const mid = Math.floor(rows * 0.52), beat = Math.pow(Math.max(0, Math.sin(t * 6.2)), 6);
    const lv = ctx.levels ? ctx.levels() : null, bars = Math.ceil(cols / 2);
    for (let x = 0, k = 0; x < cols; x += 2, k++) {
      let val;
      if (lv && lv.length) {
        const c = Math.abs(k - bars / 2) / (bars / 2);            // bass in the middle, treble outside
        val = 0.03 + 0.95 * lv[Math.min(lv.length - 1, Math.floor(c * lv.length * 0.8))];
      } else {
        const p = (x / cols - 0.5) * 2.1, env = Math.exp(-p * p);
        const w = Math.abs(Math.sin(x * 0.31 + t * 2.1) * Math.sin(x * 0.09 - t * 1.3)) * 0.7 + Math.abs(Math.cos(x * 0.04 + t * 0.7)) * 0.3;
        val = env * (0.03 + e * (0.18 + 0.65 * w + 0.17 * beat));
      }
      const hgt = val * rows * 0.46;
      for (let d = 0; d <= hgt; d++) {
        const f = hgt < 1 ? 1 : d / hgt, tip = d + 2 > hgt, b = tip ? 1 : 0.2 + 0.6 * f * f;
        const gl = tip ? G_BAR : Math.max(2, Math.round(b * RN)), tn = tip ? TINT.red : TINT.neutral;
        if (mid - d >= 0) put((mid - d) * cols + x, b, gl, tn);
        if (mid + d < rows) put((mid + d) * cols + x, b * 0.4, gl, tn);
      }
    }
  },
};
