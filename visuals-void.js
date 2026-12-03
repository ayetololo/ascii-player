// A rotating ring, red where the light hits.
import { RN, TINT } from './visuals-engine.js';
export default {
  name: 'void',
  render(g, t) {
    const { cols, rows, cw, ch, zbuf, put } = g;
    zbuf.fill(0);
    const A = t * 0.5, B = t * 0.27, cA = Math.cos(A), sA = Math.sin(A), cB = Math.cos(B), sB = Math.sin(B);
    const K2 = 5, K1 = Math.min(cols * cw, rows * ch) * K2 / 8 * 0.72, dp = Math.max(0.006, 2.2 * cw / K1 / 3);
    for (let th = 0; th < 6.283; th += dp * 2.2) {
      const c1 = Math.cos(th), s1 = Math.sin(th);
      for (let ph = 0; ph < 6.283; ph += dp) {
        const cp = Math.cos(ph), sp = Math.sin(ph), cxx = 2 + c1;
        const x = cxx * (cB * cp + sA * sB * sp) - s1 * cA * sB, y = cxx * (sB * cp - sA * cB * sp) + s1 * cA * cB;
        const ooz = 1 / (K2 + cA * cxx * sp + s1 * sA);
        const xp = (cols / 2 + K1 * ooz * x / cw) | 0, yp = (rows / 2 - K1 * ooz * y / ch) | 0;
        if (xp < 0 || xp >= cols || yp < 0 || yp >= rows) continue;
        const i = yp * cols + xp;
        if (ooz > zbuf[i]) {
          zbuf[i] = ooz;
          const L = (cp * c1 * sB - cA * c1 * sp - sA * s1 + cB * (cA * s1 - c1 * sA * sp)) / 1.41;
          const b = L > 0 ? 0.14 + 0.86 * L : 0.09;
          put(i, b, Math.max(1, Math.round(b * RN)), L > 0.72 ? TINT.red : TINT.neutral);
        }
      }
    }
  },
};
