// Falling code: white heads, red trails.
import { G_RAIN, RAINSET, TINT, hash } from './visuals-engine.js';
export default {
  name: 'rain',
  render(g, t, ctx) {
    const { cols, rows, put } = g, flick = Math.floor(t * 8), k = rows / 55, glow = 0.75 + 0.25 * ctx.bass;
    for (let x = 0; x < cols; x++) {
      if (hash(x, 7, 2) < 0.35) continue;
      const sp = (5 + 16 * hash(x, 1, 2)) * k, len = ((8 + hash(x, 3, 2) * 18) * k) | 0, head = (t * sp + hash(x, 2, 2) * 200) % (rows + len + 10);
      for (let d = 0; d < len; d++) {
        const y = (head - d) | 0; if (y < 0 || y >= rows) continue;
        const gl = G_RAIN + (hash(x, y, d < 2 ? flick : 5) * RAINSET.length | 0);
        put(y * cols + x, d ? glow * (1 - d / len) : 1, gl, d ? TINT.red : TINT.neutral);
      }
    }
  },
};
