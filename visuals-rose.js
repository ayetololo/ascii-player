// A 3D rose: lit petals, a thorny green stem, leaves with veins, drifting petals.
// It swells slightly with the bass.
import { RN, G, TINT, hash, smooth } from './visuals-engine.js';

function rosePoint(x, th) {
  const phi = Math.PI / 2 * Math.exp(-th / (8 * Math.PI));
  let m = (3.6 * th) % (2 * Math.PI); if (m < 0) m += 2 * Math.PI;
  const q = 1.25 * (1 - m / Math.PI) ** 2 - 0.25, X = 1 - 0.5 * q * q;
  const sp = Math.sin(phi), cp = Math.cos(phi);
  const y = 1.95653 * x * x * (1.27689 * x - 1) ** 2 * sp, r = X * (x * sp + y * cp);
  return [r * Math.sin(th), r * Math.cos(th), X * (x * cp - y * sp)];
}
function build(S, cw) {
  const P = [], N = [], A = [], M = [], T = [], R = [];
  const add = (p, n, a, m, t, r) => { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); A.push(a); M.push(m); T.push(t); R.push(r); };
  const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const t0 = -2 * Math.PI, t1 = 15 * Math.PI;
  const nT = Math.min(5200, Math.ceil(53.4 * S / (cw * 0.85))), nX = Math.min(130, Math.ceil(1.25 * S / (cw * 0.9)));
  for (let j = 0; j <= nT; j++) {
    const th = t0 + (t1 - t0) * j / nT, rev = 1 - j / nT;
    for (let i = 1; i <= nX; i++) {
      const x = i / nX, p = rosePoint(x, th), a = rosePoint(Math.min(1, x + 1e-3), th), b = rosePoint(x, th + 1e-3);
      const u = [a[0] - p[0], a[1] - p[1], a[2] - p[2]], v = [b[0] - p[0], b[1] - p[1], b[2] - p[2]];
      // dark deep between the petals, a bright lip on every petal edge
      const rim = x > 0.93 ? 0.34 * (x - 0.93) / 0.07 : 0;
      add(p, norm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]), rim, 0.3 + 0.7 * Math.pow(x, 0.85), TINT.red, rev);
    }
  }
  const stemAt = s => [0.09 * Math.sin(s * 2.6), 0.05 * Math.sin(s * 1.7), 0.04 - s * 1.75];
  for (let i = 0; i <= 320; i++) {
    const s = i / 320, c = stemAt(s);
    for (let k = 0; k < 12; k++) {
      const ps = k / 12 * 6.283, n = [Math.cos(ps), Math.sin(ps), 0];
      add([c[0] + n[0] * 0.03, c[1] + n[1] * 0.03, c[2]], n, 0, 0.85, TINT.green, 0);
    }
  }
  for (const [s0, al] of [[0.2, 2.2], [0.5, 5.3], [0.82, 0.9]]) {            // thorns
    const c = stemAt(s0), d = [Math.cos(al), Math.sin(al)];
    for (let i = 0; i <= 14; i++) { const l = i / 14; add([c[0] + d[0] * (0.03 + l * 0.07), c[1] + d[1] * (0.03 + l * 0.07), c[2] + l * 0.035], [d[0], d[1], 0.4], 0.2 * l, 0.9, TINT.green, 0); }
  }
  for (const [s0, al, len] of [[0.36, 0.5, 0.66], [0.6, 3.5, 0.6], [0.78, 1.9, 0.48]]) {   // leaves
    const c = stemAt(s0), d = [Math.cos(al), Math.sin(al)], pp = [-d[1], d[0]];
    for (let i = 0; i <= 90; i++) for (let k = -18; k <= 18; k++) {
      const l = i / 90, w = k / 18, hw = 0.17 * Math.sin(Math.PI * Math.pow(l, 0.8)) * (1 + 0.07 * Math.sin(l * 46));
      const p = [c[0] + d[0] * l * len + pp[0] * w * hw, c[1] + d[1] * l * len + pp[1] * w * hw, c[2] + 0.3 * l - 0.38 * l * l + 0.07 * Math.abs(w)];
      const vein = Math.abs(w) < 0.06 || Math.abs(Math.sin(l * 17 - Math.abs(w) * 4.5)) < 0.1;
      add(p, norm([pp[0] * -w * 0.6 - d[0] * 0.2, pp[1] * -w * 0.6 - d[1] * 0.2, 1]), vein ? 0.28 : 0, 0.7, TINT.green, 0);
    }
  }
  return { S, cw, n: A.length, P: new Float32Array(P), N: new Float32Array(N), A: new Float32Array(A), M: new Float32Array(M), T: new Uint8Array(T), R: new Float32Array(R) };
}
const petals = Array.from({ length: 22 }, (_, i) => ({ x: hash(i, 1, 1), s: 0.018 + 0.03 * hash(i, 2, 1), o: hash(i, 3, 1), w: 1 + 2 * hash(i, 4, 1), g: "*o,'"[i % 4] }));
const dust = Array.from({ length: 46 }, (_, i) => ({ x: hash(i, 5, 2), y: hash(i, 6, 2), s: 0.004 + 0.01 * hash(i, 7, 2) }));
let mesh = null;

export function renderRose(g, t, ctx) {
  const { cols, rows, cw, ch, W, H, zbuf, bright, tint, put } = g;
  const S0 = Math.min(W / 2.3, H / 3.05);
  if (!mesh || mesh.S !== S0 || mesh.cw !== cw) mesh = build(S0, cw);
  zbuf.fill(0);
  const S = S0 * (1 + 0.035 * (ctx ? ctx.bass : 0));
  const { P, N, A, M, T, R, n } = mesh, rev = smooth(t / 3.5);
  const a = t * 0.28, ta = 0.4 + 0.06 * Math.sin(t * 0.37), ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(ta), st = Math.sin(ta);
  const Lx = -0.42, Ly = -0.75, Lz = 0.51, Fx = 0.62, Fy = -0.35, Fz = -0.7;     // key light, soft fill from below right
  const cx = cols / 2, cy = rows / 2 - 0.1 * S / ch, sx = S / cw, sy = S / ch;
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    if (R[i] > rev) continue;
    const x1 = P[j] * ca - P[j + 1] * sa, y1 = P[j] * sa + P[j + 1] * ca, z1 = P[j + 2];
    const col = (cx + x1 * sx) | 0, row = (cy - (z1 * ct + y1 * st) * sy) | 0;
    if (col < 0 || col >= cols || row < 0 || row >= rows) continue;
    const c = 10 - (y1 * ct - z1 * st), idx = row * cols + col;
    if (c <= zbuf[idx]) continue;
    zbuf[idx] = c;
    const nx = N[j] * ca - N[j + 1] * sa, ny = N[j] * sa + N[j + 1] * ca, nz = N[j + 2];
    const key = Math.abs(nx * Lx + ny * Ly + nz * Lz), fill = Math.abs(nx * Fx + ny * Fy + nz * Fz);
    const b = Math.min(1, (0.03 + 0.68 * key * Math.sqrt(key) + 0.16 * fill) * M[i] * (0.82 + 0.18 * Math.min(1, Math.max(0, c - 9.2))) + A[i]);
    put(idx, b, Math.max(1, Math.round(b * RN)), T[i]);
  }
  const tick = Math.floor(t * 3);                              // dew: a few highlights that wander over the bloom
  for (let k = 0; k < 14; k++) {
    const idx = (hash(k, tick, 3) * cols * rows) | 0;
    if (tint[idx] === TINT.red && bright[idx] > 0.45) put(idx, 1, G('*'), TINT.red);
  }
  for (const p of petals) {
    const yy = ((t * p.s + p.o) % 1) * rows | 0, xx = (p.x * cols + Math.sin(t * 0.6 * p.w + p.o * 9) * 7) | 0;
    if (xx >= 0 && xx < cols && yy >= 0 && yy < rows && !bright[yy * cols + xx]) put(yy * cols + xx, 0.5, G(p.g), TINT.red);
  }
  for (const d of dust) {
    const yy = ((d.y - t * d.s) % 1 + 1) % 1 * rows | 0, xx = (d.x * cols + Math.sin(t * 0.2 + d.y * 20) * 3) | 0;
    if (xx >= 0 && xx < cols && !bright[yy * cols + xx]) put(yy * cols + xx, 0.22, G('.'), TINT.neutral);
  }
}
export default { name: 'rose', render: renderRose };
