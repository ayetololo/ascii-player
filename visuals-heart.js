// HEART: a solid, lit 3D heart (the implicit heart surface, ray-cast per character) that sways and beats
// "lub-dub" on every hard low hit, sending faint spectrum-shaped pulse rings outward. Rests calmly when silent.
import { RN, G, TINT, hash } from './visuals-engine.js';

const NB = 6, beatAt = new Float32Array(NB).fill(-99), beatAmp = new Float32Array(NB), ringOn = new Uint8Array(NB);
let bi = 0, clock = 0, lastT = 0, lastKick = 0, lastRing = -99;

// negative inside the heart: (x² + 9/4·y² + z² − 1)³ − x²z³ − 9/80·y²z³   (x across, y deep, z up)
const inside = (x, y, z) => { const a = x * x + 2.25 * y * y + z * z - 1; return a * a * a - (x * x + 0.1125 * y * y) * z * z * z; };
const bump = (x, at, w) => Math.exp(-((x - at) / w) * ((x - at) / w));

// the front silhouette: how far the outline is from the centre in each direction (0 = straight up), found once
const EDGE = new Float32Array(361);
for (let k = 0; k <= 360; k++) {
  const th = k / 360 * 6.2832, s = Math.sin(th), c = Math.cos(th);
  let lo = 0.2, hi = 1.8;
  for (let n = 0; n < 18; n++) { const m = (lo + hi) / 2; if (inside(m * s, 0, m * c) < 0) lo = m; else hi = m; }
  EDGE[k] = lo;
}

export default {
  name: 'heart', label: 'HEART',
  render(g, t, ctx) {
    const { cols, rows, cw, ch, W, H, zbuf, put } = g;
    if (t < lastT) { beatAt.fill(-99); clock = 0; lastKick = 0; lastRing = -99; lastT = t; }   // the mode was reopened
    clock += (t - lastT) / (0.2 + 0.8 * ctx.energy); lastT = t;         // real seconds, also while paused
    zbuf.fill(0);

    // beats: a low hit starts one, as strong as the hit; with no hits around, a soft resting heartbeat.
    // Not every beat sends a ring, so the waves stay apart.
    const since = clock - beatAt[(bi + NB - 1) % NB];
    let hit = 0;
    if (ctx.kick > lastKick + 0.02 && since > 0.22) hit = ctx.kick;
    else if (since > (ctx.lv ? 1.7 : 1.2)) hit = ctx.lv ? 0.3 : 0.42;
    lastKick = ctx.kick;
    if (hit) {
      beatAt[bi] = clock; beatAmp[bi] = hit; ringOn[bi] = clock - lastRing > 0.45 ? 1 : 0;
      if (ringOn[bi]) lastRing = clock;
      bi = (bi + 1) % NB;
    }
    let pulse = 0, glow = 0;
    for (let k = 0; k < NB; k++) {
      const d = clock - beatAt[k], amp = 0.03 + 0.09 * beatAmp[k] * beatAmp[k] * beatAmp[k];   // modest, unless it really hits
      if (d > 0.7) continue;
      // lub-dub: a quick squeeze, the big swell, then a smaller second one
      pulse += amp * (bump(d, 0.13, 0.055) + 0.5 * bump(d, 0.31, 0.07) - 0.5 * bump(d, 0.04, 0.035));
      glow += amp * bump(d, 0.13, 0.1);
    }
    pulse = Math.max(-0.06, Math.min(0.15, pulse));

    const S0 = Math.min(W * 0.71 / 2.3, H * 0.61 / 2.25), S = S0 * (1 + 0.03 * ctx.bass + pulse);
    const cx = cols * cw / 2, cy = H * 0.53 + 0.12 * S0;

    // the view: a slow sway about the vertical axis, seen from slightly above
    const a = 0.5 * Math.sin(t * 0.45), b = 0.16 + 0.05 * Math.sin(t * 0.31);
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const Rx = ca, Ry = sa, Ux = -sa * sb, Uy = ca * sb, Uz = cb, Fx = -sa * cb, Fy = ca * cb, Fz = -sb;
    // key light from the upper left in front, and the half-way vector for the shine (both in heart space)
    const Lx = -0.32 * Rx + 0.48 * Ux - 0.82 * Fx, Ly = -0.32 * Ry + 0.48 * Uy - 0.82 * Fy, Lz = 0.48 * Uz - 0.82 * Fz;
    const hl = Math.hypot(Lx - Fx, Ly - Fy, Lz - Fz), Hx = (Lx - Fx) / hl, Hy = (Ly - Fy) / hl, Hz = (Lz - Fz) / hl;
    const Bx = 0.76 * Rx - 0.1 * Ux + 0.64 * Fx, By = 0.76 * Ry - 0.1 * Uy + 0.64 * Fy, Bz = -0.1 * Uz + 0.64 * Fz;   // back light, low right
    const x0 = Math.max(0, Math.floor((cx - 1.2 * S) / cw)), x1 = Math.min(cols - 1, Math.ceil((cx + 1.2 * S) / cw));
    const y0 = Math.max(0, Math.floor((cy - 1.36 * S) / ch)), y1 = Math.min(rows - 1, Math.ceil((cy + 1.1 * S) / ch));
    for (let y = y0; y <= y1; y++) {
      const v = (cy - (y + 0.5) * ch) / S;
      for (let x = x0; x <= x1; x++) {
        const u = ((x + 0.5) * cw - cx) / S, ox = u * Rx + v * Ux, oy = u * Ry + v * Uy, oz = v * Uz;
        let d = -1.26, f = 1;                                               // walk the sight line until it enters the heart
        for (; d < 1.26; d += 0.06) { f = inside(ox + d * Fx, oy + d * Fy, oz + d * Fz); if (f < 0) break; }
        if (f >= 0) continue;
        let lo = d - 0.06;                                                  // then close in on the exact surface point
        for (let n = 0; n < 6; n++) { const m = (lo + d) / 2; if (inside(ox + m * Fx, oy + m * Fy, oz + m * Fz) < 0) d = m; else lo = m; }
        // the normal, from the same surface written as  x² + 9/4·y² + z² − 1 = z·∛(x² + 9/80·y²)  (smooth where z = 0)
        const px = ox + d * Fx, py = oy + d * Fy, pz = oz + d * Fz, c = Math.cbrt(px * px + 0.1125 * py * py + 1e-5), k = pz / (3 * c * c);
        let nx = 2 * px * (1 - k), ny = py * (4.5 - 0.225 * k), nz = 2 * pz - c;
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const facing = Math.max(0, -(nx * Fx + ny * Fy + nz * Fz)), wrap = 0.5 + 0.5 * (nx * Lx + ny * Ly + nz * Lz);
        let sheen = Math.max(0, nx * Hx + ny * Hy + nz * Hz); sheen *= sheen; sheen *= sheen; sheen *= sheen;
        const shine = sheen * sheen * sheen * sheen * sheen;                // a soft gloss (power 8) and a tight hot spot (power 40)
        const rim = Math.max(0, nx * Bx + ny * By + nz * Bz) * (1 - facing);
        // the valley between the lobes stays dim, and so does whatever is further away
        const mid = Math.max(0, 1 - 3.4 * Math.abs(px)), shade = (1 - 0.42 * mid * mid * Math.max(0, Math.min(1, 3 * pz - 1.6))) * (1 - 0.16 * Math.max(0, d + 0.7));
        const lit = (0.15 + 0.55 * wrap * wrap * (0.55 + 0.45 * facing) + 0.26 * rim + 0.12 * sheen) * (1 + 1.8 * glow) * shade + 0.34 * shine;
        const br = lit < 0.6 ? lit : 1 - 0.4 * Math.exp((0.6 - lit) / 0.4), i = y * cols + x;   // highlights roll off: never a flat white patch
        zbuf[i] = 2 - d;
        put(i, br, Math.max(1, Math.round(Math.pow(br, 0.8) * RN)), TINT.red);
      }
    }

    // pulse rings: each beat sends a dotted heart-shaped wave outward that rounds off as it goes;
    // it bulges where the music is loud (bass at the bottom tip, treble up in the cleft)
    for (let k = 0; k < NB; k++) {
      const d = clock - beatAt[k];
      const r = 0.95 + 0.85 * d;                                            // it appears a little way off the surface, never hugging it
      if (!ringOn[k] || d > 1.7 || r < 1.1) continue;
      const fade = (0.25 + 0.75 * beatAmp[k]) * Math.min(1, (r - 1.1) / 0.25) * (1 - d / 1.7), round = 0.7 * Math.min(1, (r - 0.9) / 1.6);
      const N = Math.ceil(r * S0 * 6.6 / (2 * cw));
      for (let j = 0; j < N; j++) {
        const q = j / N, l = ctx.level(Math.abs(2 * q - 1)), e = EDGE[Math.round(q * 360)];
        const rad = r * S0 * (e + (1.08 - e) * round) * (1 + 0.14 * l), th = q * 6.2832;
        const x = Math.floor((cx + rad * Math.sin(th)) / cw), y = Math.floor((cy - 0.17 * S0 * round - rad * Math.cos(th)) / ch), i = y * cols + x;
        if (x < 0 || x >= cols || y < 0 || y >= rows || zbuf[i]) continue;
        put(i, Math.min(0.75, 0.12 + 0.85 * fade * (0.5 + l)), G('.'), TINT.neutral);
      }
    }

    // a few tiny hearts drifting up
    for (let k = 0; k < 6; k++) {
      const f = (hash(k, 1, 7) + t * (0.012 + 0.02 * hash(k, 2, 7))) % 1, y = Math.floor(rows * (1.02 - f));
      const x = Math.floor(cols * (0.06 + 0.86 * hash(k, 3, 7)) + Math.sin(t * 0.5 + k * 1.7) * 3), i = y * cols + x;
      if (x < 1 || x >= cols - 2 || y < 0 || y >= rows || zbuf[i - 1] || zbuf[i] || zbuf[i + 1] || zbuf[i + 2]) continue;
      const br = 0.2 + 0.4 * Math.sin(Math.PI * f);
      put(i, br, G('<'), TINT.red); put(i + 1, br, G('3'), TINT.red);
    }
  },
};
