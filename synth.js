// Music-like movement for songs whose real sound cannot be measured (Spotify
// gives no access to the audio). The same song always gets the same pattern:
// a tempo, a drum pattern, a bass line and sections that build and drop.
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rnd = (a, b) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
const hit = (phase, sharp) => Math.exp(-phase * sharp);            // phase: beats since the hit
const frac = x => x - Math.floor(x);

// `real` (optional) ties the pattern to a song's real beat: { clock: seconds -> beat count, tilt: loudness
// share per band, kick: how hard the drum lands }. Then every beat of the song gets a drum hit.
export function synthLevels(seed, t, out, real) {
  const h = hashStr(String(seed)), bpm = 84 + (h % 60), style = real ? 0 : (h >>> 8) % 3, key = (h >>> 12) % 5;
  const beat = real ? real.clock(t) : Math.max(0, t) * bpm / 60, bar = Math.floor(beat / 4), inBar = beat - bar * 4;
  // sections of 8 bars: quiet, building, full, break ... chosen per song (kept mild when the beat is real:
  // where a song really gets quiet is not known)
  const sec = Math.floor(bar / 8), shape0 = [0.5, 0.75, 1, 1, 0.6, 1, 1, 0.85][(sec + (h >>> 16)) % 8], shape = real ? 0.8 + 0.2 * shape0 : shape0;
  const fill = bar % 8 === 7 && inBar >= 2;                         // a drum fill before the next section
  const full = shape >= 0.75;

  // drums
  let kick = 0, snare = 0, hat = 0;
  const kicks = style === 0 ? [0, 1, 2, 3] : style === 1 ? [0, 1.5, 2, 3.5] : [0, 0.75, 2, 2.5];
  for (const k of kicks) { const p = inBar - k; if (p >= 0) kick = Math.max(kick, hit(p, 5)); }
  if (shape < 0.6) kick *= bar % 2 ? 0.25 : 0.6;
  if (real) kick *= real.kick || 1;
  for (const k of [1, 3]) { const p = inBar - k; if (p >= 0) snare = Math.max(snare, hit(p, 4.2)); }
  if (fill) snare = Math.max(snare, hit(frac(inBar * 4) / 4, 9) * (0.5 + 0.5 * frac(inBar)));
  if (!full) snare *= 0.35;
  const step = style === 2 ? 4 : 2, hp = frac(beat * step) / step;
  hat = hit(hp, 12) * (Math.floor(beat * step) % 2 ? 0.55 : 0.9) * (full ? 1 : 0.5);
  const crash = sec > 0 && bar % 8 === 0 ? hit(inBar, 0.9) : 0;     // the start of a section rings out

  // bass line and a slow melody
  const noteStep = Math.floor(beat * 2), note = [0, 0, 3, 0, 5, 3, 0, 2][(noteStep + key) % 8], np = frac(beat * 2) / 2;
  const bassAmp = hit(np, 2.4) * (full ? 0.85 : 0.5);
  const mel = 11 + 4 * Math.sin(beat * 0.39 + key) + 2.5 * Math.sin(beat * 0.93), melAmp = (0.35 + 0.3 * Math.sin(beat * 0.21 + 1)) * (0.6 + 0.4 * hit(frac(beat), 1.6));
  const pad = 0.16 + 0.1 * Math.sin(beat * 0.11);

  const pump = 1 - 0.45 * kick;                                     // everything ducks a little under the kick drum
  const n = out.length;
  for (let b = 0; b < n; b++) {
    const x = b / (n - 1) * 23;                                     // position on a 24-band scale
    // instruments and voices: every pitch range rises and falls slowly on its own
    const own = 0.5 + 0.27 * Math.sin(beat * (0.13 + 0.05 * rnd(b, key)) + b * 1.7 + key) + 0.2 * Math.sin(beat * (0.47 + 0.11 * rnd(b, 7)) + b * 0.6);
    let v = own * pump * (0.55 + 0.45 * hit(frac(beat * 2) / 2, 1.2)) * Math.min(1, 0.25 + x / 5) * (1 - 0.3 * x / 23);
    v += kick * Math.exp(-x * 0.5) * 1.05;
    v += bassAmp * Math.exp(-Math.pow((x - 2 - note * 0.5) / 1.3, 2));
    v += snare * (0.35 + 0.4 * rnd(b, Math.floor(beat * 2))) * Math.exp(-Math.pow((x - 11) / 6, 2));
    v += (hat * 0.5 + crash * 0.7) * (0.6 + 0.4 * rnd(b + 40, Math.floor(beat * step))) * Math.min(1, Math.max(0, (x - 13) / 6));
    v += melAmp * Math.exp(-Math.pow((x - mel) / 1.6, 2));
    v += pad * (0.6 + 0.4 * Math.sin(x * 0.7 + beat * 0.5)) * Math.exp(-Math.pow((x - 8) / 9, 2));
    if (real && real.tilt) v *= real.tilt[Math.min(real.tilt.length - 1, Math.round(x))];
    out[b] = Math.max(0, Math.min(1, v * (0.25 + 0.75 * shape)));
  }
  return out;
}
