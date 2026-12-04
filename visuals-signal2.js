// SIGNAL 2: the spectrum mirrored around a thin centre line, bass in the middle.
// Each bar is a slim stroke: a bright tip, a tail that fades, and a faint dotted stem down to the line.
// Ordinary beats stay moderate; only a really heavy hit fills the strokes, reaches far,
// turns red and sends a shockwave along the line. Two faint outlines drift outward as echoes.
import { G, TINT } from './visuals-engine.js';

const ECHOES = 2, GAP = 0.13;
let n = 0, val, ring, heavy = new Float32Array(ECHOES), head = 0, snapT = 0, lastT = Infinity;
let waveT = -9, waveP = 0, punch = 0, ref = 0.5, avg = 0.1, slow = 0.1;

export default {
  name: 'signal2', label: 'SIGNAL 2',
  render(g, t, ctx) {
    const { cols, rows, put } = g;
    const STEP = 3, BW = 2, bars = Math.max(1, Math.floor((cols + 1) / STEP)), x0 = Math.floor((cols - (bars * STEP - 1)) / 2);
    if (bars !== n || t < lastT) {
      n = bars; val = new Float32Array(n); ring = new Float32Array(ECHOES * n);
      heavy.fill(0); snapT = t; waveT = -9; punch = 0;
    }
    let dt = t - lastT; if (!(dt > 0) || dt > 0.1) dt = 0.016;
    lastT = t;
    const mid = Math.floor(rows * 0.52), reach = Math.max(3, Math.min(mid - Math.floor(rows * 0.1), rows - 2 - mid)), half = (n - 1) / 2 || 1, cx = cols / 2;
    const P = (x, y, b, gl, tn) => { if (x >= 0 && x < cols && y >= 0 && y < rows) put(y * cols + x, b, gl, tn); };
    // How heavy is this moment? Compare the sound right now with what the song has been doing lately.
    const playing = !!(ctx.lv && ctx.lv.length);
    let E = 0, pk = 0;
    for (let i = 0; i < 12; i++) { const v = ctx.level(i / 11); E += v * v; if (v > pk) pk = v; }
    E /= 12;
    ref += (pk - ref) * (pk > ref ? 0.3 : 0.004); if (ref < 0.3) ref = 0.3;       // the loudest the song gets
    avg += (E - avg) * 0.012; slow += (E - slow) * 0.002;
    const jump = playing ? Math.max(0, Math.min(1, (E / (avg + 0.02) - 1.12) / 0.7)) * Math.min(1, ctx.kick * 1.4) : 0;
    punch = Math.max(punch * (1 - 2.6 * dt), jump);
    if (punch > 0.6 && jump >= punch && t - waveT > 0.3) { waveT = t; waveP = punch; }   // a heavy hit: shockwave along the centre line
    const body = 0.4 + 0.1 * Math.min(1, slow * 5);                             // ordinary passages stay well under half the height

    for (let k = 0; k < n; k++) {
      const c = Math.abs(k - half) / half, e = 1 / half;
      let target;
      if (playing) {
        const raw = 0.5 * ctx.level(c * 0.85) + 0.25 * ctx.level(Math.max(0, c - e) * 0.85) + 0.25 * ctx.level(Math.min(1, c + e) * 0.85);
        target = Math.min(1, 0.02 + Math.pow(Math.min(1.15, raw / ref), 1.5) * (body + 0.5 * punch * Math.exp(-c * c * 4)));
      } else target = 0.16 * Math.exp(-c * c * 6) * (0.55 + 0.45 * Math.sin(t * 2.2 - c * 9));   // nothing playing: slow breathing
      val[k] += (target - val[k]) * (target > val[k] ? 0.6 : 0.16);
    }
    while (t - snapT >= GAP) { head = (head + 1) % ECHOES; ring.set(val, head * n); heavy[head] = punch > 0.5 ? 1 : 0; snapT += GAP; }
    const frac = Math.min(1, (t - snapT) / GAP);

    // echoes: the last two outlines drift outward as faint dots (red after a heavy hit)
    for (let e = 0; e < ECHOES; e++) {
      const age = e + frac, slot = (head - e + ECHOES) % ECHOES, o = slot * n, fade = 1 - age / ECHOES, red = heavy[slot] > 0;
      const b = (red ? 0.65 : 0.3) * fade;
      if (b < 0.05) continue;
      for (let k = 0; k < n; k++) {
        const v = ring[o + k]; if (v < 0.08) continue;
        const d = Math.round(v * reach + 1.5 + age * 2.4), x = x0 + k * STEP;
        P(x, mid - d, b, G(red ? '-' : '.'), red ? TINT.red : TINT.neutral); P(x, mid + d, b, G(red ? '-' : '.'), red ? TINT.red : TINT.neutral);
      }
    }
    // the strokes, up and down from the centre: bright tip, a tail fading inward; a heavy hit fills them
    const wave = (t - waveT) * 1.5, waveOn = wave < 1.1;
    for (let k = 0; k < n; k++) {
      const top = Math.round(val[k] * reach), bx = x0 + k * STEP, c = Math.abs(k - half) / half;
      if (top < 1) continue;
      const hit = waveOn ? Math.max(0, 1 - Math.abs(c - wave) * 9) * waveP : 0, heat = Math.max(hit, punch * Math.exp(-c * c * 5));
      const L = 1.4 + top * 0.3 + heat * heat * top * 2;
      for (let d = top; d >= 1; d--) {                              // the tail never breaks off: a faint dotted stem down to the line
        const u = top - d, b = u ? Math.min(0.8, Math.max(0.17, 0.7 * Math.exp(-u / L) + 0.25 * heat)) : 1;
        const gl = G(u ? (b > 0.3 ? '|' : ':') : heat > 0.45 ? '#' : '|'), tn = heat > 0.45 && u < 1 + heat * top * 0.5 ? TINT.red : TINT.neutral;
        for (let w = 0; w < BW; w++) { P(bx + w, mid - d, b, gl, tn); P(bx + w, mid + d, b * 0.9, gl, tn); }
      }
    }
    // centre line: thin, a little brighter in the middle, and the shockwave racing outward on it
    for (let x = 0; x < cols; x++) {
      const c = Math.abs(x + 0.5 - cx) / cx, core = Math.exp(-c * c * (10 - 6 * punch)), ring2 = waveOn ? Math.max(0, 1 - Math.abs(c - wave) * 14) * waveP : 0;
      const b = Math.min(1, 0.16 + 0.45 * core * (0.5 + 0.5 * ctx.energy) + ring2);
      P(x, mid, b, G(ring2 > 0.4 ? (x < cx ? '<' : '>') : core > 0.45 ? '=' : '-'), ring2 > 0.2 || punch > 0.5 ? TINT.red : TINT.neutral);
    }
  },
};
