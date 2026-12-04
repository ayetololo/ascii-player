// The music as a place: a striped red sun with a spectrum corona, and the last
// seconds of sound rising as mountains on both sides of a road that runs to it.
import { RN, G, TINT, hash, smooth } from './visuals-engine.js';

const B = 32, HIST = 72, STEP = 0.05, ZN = 0.9, ZF = 13, NZ = 76, ROAD = 0.3, GX = 0.3;
const SPEED = (ZF - ZN) / (HIST * STEP);                     // world units per second
const cur = new Float32Array(B);
const zs = Float32Array.from({ length: NZ }, (_, i) => ZN * Math.pow(ZF / ZN, i / (NZ - 1)));
const slab = new Float32Array(NZ * B), hPrev = new Float32Array(NZ), zline = new Uint8Array(NZ), beatAt = new Float32Array(NZ);
let hist = [], pushT = 0, lastT = Infinity, hitMax = 0, ringT = -9, ringP = 0;

function readBands(ctx, t) {
  const lv = ctx.lv;
  for (let i = 0; i < B; i++) {
    let v;
    if (lv && lv.length) v = lv[Math.min(lv.length - 1, Math.floor(i / B * lv.length * 0.92))];
    else {                                                   // nothing playing or not analysed yet: a calm idle pattern
      const beat = Math.pow(Math.max(0, Math.sin(t * 6.2)), 6);
      const w = Math.abs(Math.sin(i * 0.61 + t * 2.1) * Math.sin(i * 0.23 - t * 1.3)) * 0.7 + Math.abs(Math.cos(i * 0.11 + t * 0.7)) * 0.3;
      v = Math.exp(-i / B * 1.6) * ctx.energy * (0.15 + 0.6 * w + 0.25 * beat);
    }
    cur[i] += (v - cur[i]) * 0.5;
  }
}
const at = (arr, o, p) => { const i = Math.floor(p), j = Math.min(B - 1, i + 1), w = p - i; return arr[o + i] * (1 - w) + arr[o + j] * w; };

export default {
  name: 'horizon',
  render(g, t, ctx) {
    const { cols, rows, cw, ch, W, H, bright, glyph, tint, put } = g;
    if (t < lastT) { hist = []; pushT = t; cur.fill(0); ringT = -9; }  // the mode was (re)opened
    lastT = t;
    readBands(ctx, t);
    const kick = ctx.lv ? ctx.kick : 0;
    hitMax = Math.max(hitMax, kick);
    if (kick > 0.7 && t - ringT > 0.4) { ringT = t; ringP = kick; }             // a heavy hit: a ring bursts out of the sun
    while (t - pushT >= STEP) {
      const row = new Float32Array(B + 1);                   // the sound now, plus how hard the beat hit (last slot)
      row.set(cur); row[B] = hitMax; hitMax = 0;
      for (let i = 0; i < B; i++) row[i] = Math.min(1, row[i] * (1 + 0.35 * row[B]));                    // soften neighbouring bands so peaks read as hills
      for (let pass = 0; pass < 2; pass++) { let prev = row[0]; for (let i = 0; i < B; i++) { const c = row[i], nx = row[Math.min(B - 1, i + 1)]; row[i] = 0.25 * prev + 0.5 * c + 0.25 * nx; prev = c; } }
      hist.unshift(row); if (hist.length > HIST) hist.pop(); pushT += STEP;
    }
    const frac = Math.min(1, (t - pushT) / STEP), cx = cols / 2, y0 = Math.floor(rows * 0.5), F = rows - 1 - y0;
    const bass = (cur[0] + cur[1] + cur[2] + cur[3]) / 4, scroll = t * SPEED;

    // stars, and now and then a falling one
    const tw = Math.floor(t * 2);
    for (let k = 0; k < 110; k++) {
      const x = (hash(k, 1, 9) * cols) | 0, y = (hash(k, 2, 9) * (y0 - 2)) | 0;
      put(y * cols + x, Math.min(1, 0.16 + 0.42 * hash(k, tw, 4) + 0.55 * kick * hash(k, 5, 2)), G(k % 7 === 0 || kick * hash(k, 5, 2) > 0.5 ? '*' : k % 5 ? '.' : '+'), TINT.neutral);
    }
    const sN = Math.floor(t / 5), sT = (t / 5 - sN) * 4;
    if (sT < 1) {
      const sx = (0.15 + 0.7 * hash(sN, 3, 1)) * cols, sy0 = hash(sN, 4, 1) * y0 * 0.35;
      for (let k = 0; k < 9; k++) {
        const x = Math.round(sx + (sT * 30 - k) * 1.6), y = Math.round(sy0 + (sT * 30 - k) * 0.45);
        if (x >= 0 && x < cols && y >= 0 && y < y0 - 2) put(y * cols + x, (1 - k / 9) * (1 - sT * 0.5), G(k ? '-' : '*'), TINT.neutral);
      }
    }
    // sun: red, striped below its middle, with the spectrum as a corona
    const R = Math.min(W, H) * 0.19 * (1 + 0.16 * bass + 0.16 * kick), sy = y0 - (R * 0.5) / ch, reach = R * 3.2, ring = (t - ringT) * 2.2;
    const x0 = Math.max(0, Math.floor(cx - reach / cw)), x1 = Math.min(cols - 1, Math.ceil(cx + reach / cw));
    for (let y = Math.max(0, Math.floor(sy - reach / ch)); y < y0; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) * cw, dy = (y + 0.5 - sy) * ch, r = Math.hypot(dx, dy);
      if (r < R) {
        const k = dy / R;
        const b = Math.min(1, (0.42 + 0.58 * Math.sqrt(1 - (r / R) * (r / R))) * (1 - 0.3 * (k + 1) / 2) + 0.1 * bass + 0.3 * kick);
        put(y * cols + x, b, Math.max(1, Math.round(b * RN)), TINT.red);
      } else {
        const ang = Math.abs(Math.atan2(dx, -dy)) / Math.PI;                    // 0 at the top, mirrored left/right
        const lv = at(cur, 0, ang * (B - 1) * 0.85), len = lv * lv * R * (1.1 + 1.3 * kick) + lv * R * 0.25;   // rays leap out on loud moments
        if (r - R < len) { const b = 1 - (r - R) / len; put(y * cols + x, 0.25 + 0.7 * b, Math.max(1, Math.round((0.2 + 0.6 * b) * RN)), b > 0.6 ? TINT.red : TINT.neutral); }
        else if (ring < 1 && Math.abs(r / R - 1 - ring * 2.1) < 0.09) put(y * cols + x, (1 - ring) * ringP * 0.8, G(ring < 0.4 ? '*' : ring < 0.7 ? '+' : '.'), TINT.red);
      }
    }
    for (let x = 0; x < cols; x++) put(y0 * cols + x, 0.22, G('_'), TINT.neutral);   // horizon

    // the sound at every depth: newest far away, rolling toward the viewer
    for (let i = 0; i < NZ; i++) {
      const jf = (ZF - zs[i]) / SPEED / STEP - frac, o = i * B;
      const j = Math.floor(jf), w = jf - j, a = j < 0 ? cur : hist[j], b = hist[j + 1];
      for (let k = 0; k < B; k++) slab[o + k] = (a ? a[k] : 0) * (1 - w) + (b ? b[k] : 0) * w;
      beatAt[i] = (a && a.length > B ? a[B] : j < 0 ? kick : 0) * (1 - w) + (b ? b[B] : 0) * w;
      zline[i] = i + 1 < NZ && Math.floor(zs[i] + scroll) !== Math.floor(zs[i + 1] + scroll) ? 1 : 0;
    }
    const kx = (cw / ch) / F, sunHalf = R / cw;
    hPrev.fill(0);
    for (let x = 0; x < cols; x++) {
      const sx = (x + 0.5 - cx) * kx, sx1 = (x + 1.5 - cx) * kx;
      let ymin = rows, drew = false, pendZ = false, topB = 0, topH = 0;
      for (let i = 0; i < NZ; i++) {
        const z = zs[i], wx = sx * z, a = Math.abs(wx), o = i * B, beat = beatAt[i];
        const side = smooth((a - ROAD) / (1.1 + 0.22 * z));           // the valley opens up toward the sun
        let h = 0, val = 0;
        if (side > 0) {
          const tri = ((a - ROAD) / 4.4) % 2;
          val = at(slab, o, (tri > 1 ? 2 - tri : tri) * (B - 1));
          const wz = z + scroll, rough = 0.5 + 0.5 * Math.sin(wx * 2.3 + Math.sin(wz * 1.7) * 1.4) * Math.sin(wz * 1.3 + wx * 0.7);
          // quiet sound leaves a flat plain, loud sound raises mountains; they sink away before they reach the camera
          h = side * (0.03 + smooth((z - ZN) / 2.2) * (val * (0.3 + 0.45 * rough) + 3.1 * val * val));
        }
        const dhx = x ? h - hPrev[i] : 0;
        hPrev[i] = h;
        if (zline[i]) pendZ = true;
        const y = Math.max(0, Math.round(y0 + (1 - h) * F / z));
        if (y >= ymin) {                                              // hidden behind nearer ground: the last thing drawn was a ridge
          if (drew && topH > 0.16) { const k = ymin * cols + x; bright[k] = Math.min(1, topB + 0.4); }
          drew = false; continue;
        }
        const fog = 1 - 0.8 * Math.pow((z - ZN) / (ZF - ZN), 0.6);
        const xl = Math.floor(sx1 * z / GX) - Math.floor(wx / GX);     // a lengthwise grid line passes through this cell
        const lineX = xl === 1 && kx * z < GX * 0.7, lineZ = pendZ; pendZ = false;
        let b, gl, tn;
        if (side <= 0) {                                              // the road
          tn = TINT.red;
          if (lineX || lineZ) { b = Math.min(1, 0.25 + 0.75 * fog + 0.5 * beat); gl = G(lineX && lineZ ? '+' : lineZ ? '-' : Math.abs(x + 0.5 - cx) < 1.5 ? '|' : wx < 0 ? '/' : '\\'); }
          else {                                                      // the sun glittering on it
            const d = Math.abs(x + 0.5 - cx) / sunHalf, gli = d < 1 ? (1 - d) * hash(x >> 1, y + Math.floor(t * 7), 3) : 0;
            b = gli > 0.35 - 0.3 * beat ? Math.min(1, 0.3 + 0.6 * gli * fog + 0.5 * beat) : 0; gl = G(gli > 0.6 ? '=' : '~');   // each beat travels down the road as a band of light
          }
        } else {
          // slopes that face the sun (the middle) catch its light; the plain between the mountains stays dark, only its grid shows
          const hn = Math.min(1, h / 1.5), rise = smooth((h - 0.06) / 0.2), light = Math.max(0, Math.min(1, 0.5 + 0.34 * (wx < 0 ? dhx : -dhx) / (kx * z)));
          b = rise * fog * Math.min(1, 0.16 + 0.2 * light + 0.7 * hn * (0.35 + 0.65 * light));
          b = Math.min(1, b * (1 + 0.6 * beat));
          tn = hn > 0.5 - 0.15 * beat ? TINT.red : TINT.neutral;
          gl = Math.max(1, Math.round(b * RN));
          if (lineX || lineZ) { b = Math.min(1, b + (0.12 + 0.2 * rise + 0.45 * beat) * (0.25 + 0.75 * fog)); if (beat > 0.55) tn = TINT.red; gl = G(lineX && lineZ ? '+' : lineZ ? '-' : (wx < 0 ? dhx : -dhx) > 0 ? (wx < 0 ? '/' : '\\') : (wx < 0 ? '\\' : '/')); }
        }
        for (let yy = y; yy < ymin; yy++) {
          const k = yy * cols + x;
          if (yy === y || !(lineX || lineZ)) { bright[k] = b; glyph[k] = gl; tint[k] = tn; }
          else { const fb = side > 0 ? Math.max(0, b - 0.3 * fog) : 0; bright[k] = fb; glyph[k] = Math.max(1, Math.round(fb * RN)); tint[k] = tn; }
        }
        ymin = y; drew = true; topB = b; topH = h;
      }
      if (drew && ymin < y0 && topH > 0.16) { const k = ymin * cols + x; bright[k] = Math.min(1, topB + 0.4); }
    }
  },
};
