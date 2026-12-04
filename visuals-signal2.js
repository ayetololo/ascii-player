// SIGNAL 2: the spectrum mirrored around a glowing centre line, bass in the middle.
// Every moment leaves an outline that drifts outward as an echo. Ordinary beats stay
// moderate; only a really heavy hit reaches the edge, turns red and sends a shockwave.
import { RN, G, TINT, hash } from './visuals-engine.js';

const ECHOES = 7, GAP = 0.085;
let n = 0, val, cap, capV, ring, heavy = new Float32Array(ECHOES), head = 0, snapT = 0, lastT = Infinity;
let waveT = -9, waveP = 0, punch = 0, ref = 0.5, avg = 0.1, slow = 0.1;
const sparks = [];

export default {
  name: 'signal2', label: 'SIGNAL 2',
  render(g, t, ctx) {
    const { cols, rows, put } = g;
    const BW = cols > 150 ? 3 : 2, STEP = BW + 1, bars = Math.floor((cols + 1) / STEP), x0 = Math.floor((cols - (bars * STEP - 1)) / 2);
    if (bars !== n || t < lastT) {
      n = bars; val = new Float32Array(n); cap = new Float32Array(n); capV = new Float32Array(n); ring = new Float32Array(ECHOES * n);
      heavy.fill(0); sparks.length = 0; snapT = t; waveT = -9; punch = 0;
    }
    let dt = t - lastT; if (!(dt > 0) || dt > 0.1) dt = 0.016;
    lastT = t;
    const mid = Math.floor(rows * 0.52), reach = Math.max(4, Math.min(mid - Math.floor(rows * 0.09), rows - 2 - mid)), half = (n - 1) / 2 || 1, cx = cols / 2;
    // How heavy is this moment? Compare the sound right now with what the song has been doing lately.
    const playing = !!(ctx.lv && ctx.lv.length);
    let E = 0, pk = 0;
    for (let i = 0; i < 12; i++) { const v = ctx.level(i / 11); E += v * v; if (v > pk) pk = v; }
    E /= 12;
    ref += (pk - ref) * (pk > ref ? 0.3 : 0.004); if (ref < 0.3) ref = 0.3;       // the loudest the song gets
    avg += (E - avg) * 0.012; slow += (E - slow) * 0.002;
    const jump = playing ? Math.max(0, Math.min(1, (E / (avg + 0.02) - 1.12) / 0.7)) * Math.min(1, ctx.kick * 1.4) : 0;
    punch = Math.max(punch * (1 - 2.4 * dt), jump);
    if (punch > 0.6 && jump >= punch && t - waveT > 0.3) { waveT = t; waveP = punch; }   // a heavy hit: shockwave along the centre line
    const body = 0.58 + 0.14 * Math.min(1, slow * 5);                           // ordinary passages fill about half the height

    for (let k = 0; k < n; k++) {
      const c = Math.abs(k - half) / half, e = 1 / half;
      let target;
      if (playing) {
        const raw = 0.5 * ctx.level(c * 0.85) + 0.25 * ctx.level(Math.max(0, c - e) * 0.85) + 0.25 * ctx.level(Math.min(1, c + e) * 0.85);
        const x = Math.min(1.15, raw / ref);
        target = Math.min(1, 0.02 + Math.pow(x, 1.5) * (body + 0.4 * punch * Math.exp(-c * c * 4)));
      } else target = 0.03 + 0.13 * Math.exp(-c * c * 5) * (0.55 + 0.45 * Math.sin(t * 2.2 - c * 9));   // nothing playing: slow breathing
      val[k] += (target - val[k]) * (target > val[k] ? 0.6 : 0.16);
      if (val[k] >= cap[k]) {
        if (punch > 0.55 && val[k] > 0.5 && val[k] - cap[k] > 0.06 && sparks.length < 120) for (const sg of [-1, 1]) sparks.push({ x: x0 + k * STEP + BW / 2, y: mid - sg * val[k] * reach, vy: sg * (8 + 12 * hash(k, t, 1)), vx: (hash(k, t, 2) - 0.5) * 7, life: 1 });
        cap[k] = val[k]; capV[k] = 0;
      } else { capV[k] += dt * 1.1; cap[k] = Math.max(val[k], cap[k] - capV[k] * dt); }
    }
    while (t - snapT >= GAP) { head = (head + 1) % ECHOES; ring.set(val, head * n); heavy[head] = punch > 0.5 ? 1 : 0; snapT += GAP; }
    const frac = Math.min(1, (t - snapT) / GAP);

    // faint scale behind everything
    for (let q = 1; q <= 2; q++) for (const s of [-1, 1]) {
      const y = mid + s * Math.round(reach * q / 2);
      for (let x = (q & 1) * 2; x < cols; x += 4) put(y * cols + x, 0.09, G('.'), TINT.neutral);
    }
    // echoes: older outlines drift outward and fade
    for (let e = ECHOES - 1; e >= 0; e--) {
      const age = e + frac, slot = (head - e + ECHOES) % ECHOES, o = slot * n, fade = 1 - age / ECHOES, red = heavy[slot] > 0;
      if (fade <= 0.03) continue;
      const b = (red ? 0.8 : 0.3) * fade * fade + 0.04, gl = G(red && e < 2 ? '=' : e < 4 ? '-' : '.');
      for (let k = 0; k < n; k++) {
        const v = ring[o + k]; if (v < 0.06) continue;
        const d = Math.round(v * reach * (1 + 0.07 * age) + 1 + age * 1.3), bx = x0 + k * STEP;
        for (const sg of [-1, 1]) {
          const y = mid + sg * d; if (y < 0 || y >= rows) continue;
          for (let w = 0; w < STEP; w++) { const x = bx + w; if (x >= 0 && x < cols) put(y * cols + x, b, gl, red ? TINT.red : TINT.neutral); }
        }
      }
    }
    // the bars themselves, up and down from the centre; the gaps between them glow faintly so it reads as one body
    const wave = (t - waveT) * 1.5, waveOn = wave < 1.1;
    for (let k = 0; k < n; k++) {
      const v = val[k], top = Math.max(0, Math.round(v * reach)), bx = x0 + k * STEP, c = Math.abs(k - half) / half;
      const nextTop = k + 1 < n ? Math.max(0, Math.round(val[k + 1] * reach)) : 0;
      const hit = waveOn ? Math.max(0, 1 - Math.abs(c - wave) * 9) * waveP : 0, heat = Math.max(hit, punch * Math.exp(-c * c * 5));
      for (let d = 0; d <= top; d++) {
        const f = top ? d / top : 0, tip = top > 2 && d >= top - 1;
        const b = Math.min(1, (tip ? 1 : 0.26 + 0.5 * f * f + 0.3 * Math.exp(-d * 0.5)) + hit * 0.5), gl = Math.max(3, Math.round((tip ? 0.97 : 0.32 + 0.55 * f) * RN));
        const tn = heat > 0.45 && (tip || f > 1.25 - heat) ? TINT.red : TINT.neutral;
        for (let w = 0; w < STEP; w++) {
          const x = bx + w; if (x < 0 || x >= cols) continue;
          let eb = b, eg = gl;
          if (w === BW) { if (d >= Math.min(top, nextTop)) continue; eb = 0.1 + 0.22 * Math.exp(-d * 0.35); eg = G(':'); }   // the gap
          else if (BW > 2 && w !== 1) eb = b * 0.78;
          if (mid - d >= 0) put((mid - d) * cols + x, eb, eg, tn);
          if (d && mid + d < rows) put((mid + d) * cols + x, eb * 0.9, eg, tn);
        }
      }
      const cd = Math.round(cap[k] * reach) + 2;                                // caps that hang in the air, then fall back
      if (cap[k] > 0.05) for (const sg of [-1, 1]) { const y = mid + sg * cd; if (y >= 0 && y < rows) for (let w = 0; w < BW; w++) { const x = bx + w; if (x >= 0 && x < cols) put(y * cols + x, 0.95, G('='), TINT.red); } }
    }
    // centre line: white-hot in the middle, and the shockwave racing outward on it
    for (let x = 0; x < cols; x++) {
      const c = Math.abs(x + 0.5 - cx) / cx, core = Math.exp(-c * c * (10 - 6 * punch)), ring2 = waveOn ? Math.max(0, 1 - Math.abs(c - wave) * 14) * waveP : 0;
      const b = Math.min(1, 0.3 + 0.7 * core * (0.5 + 0.5 * ctx.energy) + ring2);
      put(mid * cols + x, b, G(ring2 > 0.4 ? (x < cx ? '<' : '>') : core > 0.45 ? '#' : '='), ring2 > 0.2 || punch > 0.5 ? TINT.red : TINT.neutral);
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.y -= s.vy * dt; s.x += s.vx * dt; s.vy *= 1 - 1.4 * dt; s.life -= dt * 1.5;
      const x = Math.round(s.x), y = Math.round(s.y);
      if (s.life <= 0 || y < 0 || y >= rows || x < 0 || x >= cols) { sparks.splice(i, 1); continue; }
      put(y * cols + x, 0.3 + 0.7 * s.life, G(s.life > 0.66 ? '*' : s.life > 0.33 ? '+' : '.'), s.life > 0.4 ? TINT.red : TINT.neutral);
    }
  },
};
