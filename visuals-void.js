// A rotating ring in a tunnel of stars, wearing the spectrum as a halo. Red where the light hits.
import { RN, G, TINT, hash } from './visuals-engine.js';
export default {
  name: 'void',
  render(g, t, ctx) {
    const { cols, rows, cw, ch, W, H, zbuf, put } = g;
    zbuf.fill(0);
    const cx = cols / 2, cy = rows / 2, lv = ctx.lv, far = Math.hypot(W, H) / 2;
    // stars streaming past
    for (let k = 0; k < 170; k++) {
      const a = hash(k, 1, 5) * 6.283, f = (hash(k, 2, 5) + t * (0.05 + 0.12 * hash(k, 3, 5))) % 1, r = f * f * far;
      const x = Math.round(cx + Math.cos(a) * r / cw), y = Math.round(cy + Math.sin(a) * r / ch);
      if (x < 0 || x >= cols || y < 0 || y >= rows) continue;
      put(y * cols + x, 0.12 + 0.6 * f, G(f > 0.75 ? '*' : f > 0.45 ? '+' : '.'), TINT.neutral);
      if (f > 0.6) {                                              // the fast ones leave a streak
        const x2 = Math.round(cx + Math.cos(a) * (r - 9) / cw), y2 = Math.round(cy + Math.sin(a) * (r - 9) / ch);
        if (x2 >= 0 && x2 < cols && y2 >= 0 && y2 < rows) put(y2 * cols + x2, 0.25 * f, G('.'), TINT.neutral);
      }
    }
    const K2 = 5, K1 = Math.min(W, H) * K2 / 8 * 0.86 * (1 + 0.07 * ctx.bass), dp = Math.max(0.006, 2.2 * cw / K1 / 3);
    // halo: the spectrum bent into a circle, mirrored left and right
    const R0 = K1 * 3 / K2 * 1.22, N = Math.floor(6.283 * R0 / cw * 0.55);
    for (let k = 0; k < N; k++) {
      const a = k / N * 6.283, m = Math.abs(Math.sin(a / 2 + t * 0.05));
      let v;
      if (lv && lv.length) v = lv[Math.min(lv.length - 1, Math.floor(m * lv.length * 0.9))];
      else v = ctx.energy * (0.12 + 0.3 * Math.abs(Math.sin(m * 9 + t * 1.6) * Math.sin(m * 4 - t)));
      const len = 3 + v * R0 * 0.38, ca = Math.sin(a), sa = -Math.cos(a);
      for (let d = 0; d < len; d += Math.min(cw, ch) * 0.9) {
        const x = Math.round(cx + ca * (R0 + d) / cw), y = Math.round(cy + sa * (R0 + d) / ch);
        if (x < 0 || x >= cols || y < 0 || y >= rows) continue;
        const b = 1 - d / len;
        put(y * cols + x, 0.2 + 0.7 * b * (0.4 + 0.6 * v), G(d < 3 ? ':' : b > 0.6 ? '|' : b > 0.3 ? '!' : '.'), v > 0.5 && b > 0.5 ? TINT.red : TINT.neutral);
      }
    }
    const A = t * 0.5, B = t * 0.27, cA = Math.cos(A), sA = Math.sin(A), cB = Math.cos(B), sB = Math.sin(B);
    for (let th = 0; th < 6.283; th += dp * 2.2) {
      const c1 = Math.cos(th), s1 = Math.sin(th);
      for (let ph = 0; ph < 6.283; ph += dp) {
        const cp = Math.cos(ph), sp = Math.sin(ph), cxx = 2 + c1;
        const x = cxx * (cB * cp + sA * sB * sp) - s1 * cA * sB, y = cxx * (sB * cp - sA * cB * sp) + s1 * cA * cB;
        const ooz = 1 / (K2 + cA * cxx * sp + s1 * sA);
        const xp = (cx + K1 * ooz * x / cw) | 0, yp = (cy - K1 * ooz * y / ch) | 0;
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
