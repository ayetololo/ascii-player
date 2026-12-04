// A living fire: heat rises through the grid, cools into tongues that break off, and throws sparks.
// The spectrum shapes its base (bass in the middle), loudness sets how tall it burns, hard low hits make it flare.
import { RN, G, TINT, hash, smooth } from './visuals-engine.js';

const NH = 96, MAXS = 240, BED = '.:*#%@&';
let cols = 0, rows = 0, heat, cmap, base, lev, cool, wind;
let lastT = Infinity, acc = 0, scroll = 0, spots = 0, seed = 7, kickWas = 0, flare = 0, pow = 0.2, next = 0;
const sp = new Float32Array(MAXS * 5);                       // sparks: x, y, vx, vy, life
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 8) / 16777216; };

function noise(x, y, py, s) {                                // smooth noise that repeats every py rows
  const xi = Math.floor(x), yi = Math.floor(y), fx = smooth(x - xi), fy = smooth(y - yi), y0 = yi % py, y1 = (yi + 1) % py;
  const a = hash(xi, y0, s), b = hash(xi + 1, y0, s), c = hash(xi, y1, s), d = hash(xi + 1, y1, s);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}
function setup(g) {
  cols = g.cols; rows = g.rows;
  heat = new Float32Array(cols * (rows + 1)); cmap = new Float32Array(cols * NH);
  base = new Float32Array(cols); lev = new Float32Array(cols); cool = new Float32Array(cols); wind = new Float32Array(cols);
  const fx = Math.max(7, Math.min(cols / 14, rows * 0.18));
  // the cooling map: cold pockets and warm channels. It travels up with the fire and tears it into tongues.
  for (let y = 0; y < NH; y++) for (let x = 0; x < cols; x++) {
    const u = x / fx + 0.8 * Math.sin(y * 0.1963 + x * 0.045) + 0.35 * Math.sin(y * 0.3272 - x * 0.11);
    cmap[y * cols + x] = 0.58 * noise(u, y / 12, 8, 3) + 0.42 * noise(u * 2.3, y / 6, 16, 7);
  }
}
function step(t) {                                           // one tick: every cell takes the heat from below, blurred, blown sideways, cooled
  scroll = (scroll + 1) % NH; spots = (spots + 0.3) % NH;
  for (let x = 0, s = rows * cols, m = (spots | 0) * cols; x < cols; x++)          // the base: hot spots that come and go
    heat[s + x] = base[x] * (0.5 + 0.5 * smooth(cmap[m + x] * 2.5 - 0.75));
  for (let y = 0; y < rows; y++) {
    const o = y * cols, b = o + cols, cm = ((y + scroll) % NH) * cols, wy = 0.55 + 0.45 * Math.sin(y * 0.19 - t * 2.3);
    const up = Math.max(0, 1 - y / (rows * 0.5)), high = 1 + 4 * up * up;          // it cools faster near the top of the screen
    for (let x = 0; x < cols; x++) {
      let sx = x + Math.floor(wind[x] * wy + rnd());
      if (sx < 1) sx = 1; else if (sx > cols - 2) sx = cols - 2;
      const n = cmap[cm + x], v = (heat[b + sx - 1] + 2 * heat[b + sx] + heat[b + sx + 1]) / 4 - cool[x] * high * (0.15 + 2.6 * n * n);
      heat[o + x] = v > 0 ? v : 0;
    }
  }
}
function spark(x, y, vx, vy) {
  for (let k = 0; k < MAXS; k++) {
    const i = (next = (next + 1) % MAXS) * 5;
    if (sp[i + 4] <= 0) { sp[i] = x; sp[i + 1] = y; sp[i + 2] = vx; sp[i + 3] = vy; sp[i + 4] = 1; return; }
  }
}

export default {
  name: 'flame', label: 'FLAME',
  render(g, t, ctx) {
    if (g.cols < 8 || g.rows < 8) return;
    if (g.cols !== cols || g.rows !== rows) { setup(g); lastT = Infinity; }
    let dt = t - lastT; if (!(dt > 0) || dt > 0.1) dt = t < lastT ? 0 : 0.016;
    if (t < lastT) { heat.fill(0); base.fill(0); lev.fill(0); sp.fill(0); acc = flare = 0; pow = 0.2; }
    lastT = t;
    const { put, bright } = g, cx = (cols - 1) / 2, top = Math.ceil(rows * 0.08), kick = ctx.kick, loud = ctx.loud;
    const live = smooth((ctx.energy - 0.1) / 0.9);                                 // 0 = nothing playing: a small campfire
    // how hard it burns: slow loudness sets the height, the fire widens when music plays, a hit flares at once and dies down slower
    pow += (Math.min(0.9, 0.1 + 0.42 * (1 - live) + 1.35 * loud * loud) - pow) * Math.min(1, dt * 2.5);
    flare = Math.max(kick, flare * Math.exp(-dt * 5));
    const idleHalf = Math.min(cols / 2, rows * 0.34);
    const half = idleHalf + (Math.min(cols / 2 * Math.min(1.05, 0.8 + 0.7 * loud), rows * 1.1) - idleHalf) * live;
    const ease = Math.min(1, dt * 14), lean = 0.25 * Math.sin(t * 0.53) + 0.15 * Math.sin(t * 1.31);
    for (let x = 0; x < cols; x++) {
      const c = Math.abs(x - cx) / half, env = c < 1 ? Math.pow(1 - c, 1.6) : 0, lvl = ctx.level(c * 0.9) * live;
      lev[x] += (lvl - lev[x]) * (lvl > lev[x] ? ease : ease * 0.2);               // the spectrum: quick up, slow down
      const h = Math.min(0.86, env * pow * (0.5 + 0.7 * lev[x])) * (1 + 0.2 * flare);   // flame height here, as a part of the grid
      const hot = smooth(env * 5) * (0.8 + 0.2 * env + 0.3 * (1 - live) + 0.35 * lev[x]);   // heat at the base
      // the middle answers a hit first, so a flare rises as a dome
      base[x] += (hot * (1 + 0.5 * flare * (1 - 0.5 * c)) - base[x]) * Math.min(1, dt * 30 / (1 + 25 * c));
      cool[x] = Math.max(0.3, hot) / (rows * h + 2);
      wind[x] = lean + 0.6 * Math.sin(x * 0.13 + t * 1.9) + 0.4 * Math.sin(x * 0.047 - t * 1.2) + 0.45 * (x - cx) / half;
    }
    acc = Math.min(4, acc + dt * rows * 0.55);                                     // the fire's speed follows the clock, not the frame rate
    while (acc >= 1) { step(t); acc--; }

    // the flame body: dark red tongues, a red body, a pale white-hot core
    for (let y = top; y < rows; y++) {
      const fade = Math.min(1, (y - top + 1) / (rows * 0.06));
      for (let x = 0, i = y * cols; x < cols; x++, i++) {
        const v = heat[i] * fade;
        if (v < 0.012) continue;
        if (v < 0.14) {                                                            // the edge dissolves: scattered cells, then a thin haze of smoke
          const r = hash(x, y + scroll, 4);
          if (v < 0.04) { if (r > 0.55) put(i, 0.16 + 2 * v, G(v > 0.025 ? ':' : '.'), TINT.neutral); continue; }
          if (r > v * 8 - 0.12) continue;
        }
        if (v > 1.15 && rnd() > 0.97) { put(i, 1, G('*'), TINT.neutral); continue; }   // white-hot specks
        const b = v < 0.6 ? 0.1 + 0.95 * v : Math.min(1, 0.67 + 0.55 * (v - 0.6));
        put(i, b, Math.max(1, Math.round(Math.min(1, Math.pow(v, 0.6) * 0.8 + 0.12 * rnd()) * RN)), TINT.red);
      }
    }
    // the ember bed along the bottom: grey ash at the sides, glowing coals under the fire
    for (let x = 0, i = (rows - 1) * cols; x < cols; x++, i++) {
      const glow = 0.5 + 0.5 * Math.sin(t * (1.5 + 2 * hash(x, 1, 2)) + hash(x, 2, 2) * 6.283), near = Math.min(1, base[x]);
      const b = 0.1 + glow * (0.12 + 0.5 * near);
      if (b > bright[i]) put(i, b, G(BED[Math.floor(hash(x, 3, 2) * (2 + 5 * near))]), near > 0.15 ? TINT.red : TINT.neutral);
    }
    // sparks: a steady trickle, a burst on every hard hit
    const want = dt * (1 + live * (2 + 30 * loud * loud) * half / 60) + (kick > kickWas + 0.2 ? (4 + 14 * kick) * half / 60 : 0);
    kickWas = kick;
    for (let n = Math.floor(want + rnd()); n > 0; n--) {
      const x = cx + (rnd() + rnd() - 1) * half * 0.7, xi = Math.max(0, Math.min(cols - 1, Math.round(x)));
      const tall = base[xi] / (cool[xi] + 1e-4);                                   // flame height at x, in rows
      spark(x, rows - 2 - rnd() * tall * 0.6, (rnd() - 0.5) * half * 0.25, rows * (0.15 + 0.3 * rnd() + 0.25 * kick));
    }
    for (let i = 0; i < MAXS * 5; i += 5) {
      if (sp[i + 4] <= 0) continue;
      sp[i + 2] += (Math.sin(sp[i + 1] * 0.3 + t * 2 + i) * rows * 0.12 - sp[i + 2]) * dt * 1.5;   // they swirl as they rise
      sp[i] += sp[i + 2] * dt; sp[i + 1] -= sp[i + 3] * dt; sp[i + 3] *= 1 - 0.45 * dt;
      const life = sp[i + 4] -= dt * (0.5 + 0.9 * hash(i, 1, 9)), x = Math.round(sp[i]), y = Math.round(sp[i + 1]);
      if (!(life > 0) || x < 0 || x >= cols || y < top || y >= rows) { sp[i + 4] = 0; continue; }
      const k = y * cols + x, b = Math.min(1, 0.3 + 1.2 * life) * Math.min(1, (y - top + 1) / (rows * 0.08));
      if (b <= bright[k]) continue;
      const white = life < 0.2 || (i % 35 === 0 && life > 0.5);                    // a few white-hot ones; all of them end as grey ash
      put(k, b, G(life > 0.6 ? '*' : life > 0.3 ? '+' : life > 0.15 ? "'" : '.'), white ? TINT.neutral : TINT.red);
    }
  },
};
