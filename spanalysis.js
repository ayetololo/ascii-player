// Spotify's own measurement of a track, turned into the same loudness-per-pitch-range
// table the app makes for your own files. Spotify only gives this data to some
// developer apps (new ones are refused), so this is used when available.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, w) => a + (b - a) * clamp(w, 0, 1);
const amp = db => Math.pow(clamp((db + 60) / 60, 0, 1), 1.6);        // -60 dB .. 0 dB  ->  0 .. 1

export function envFromAnalysis(a, { fps = 30, bands = 24 } = {}) {
  const segs = (a && a.segments) || [];
  if (!segs.length) return null;
  const last = segs[segs.length - 1], dur = (a.track && a.track.duration) || last.start + last.duration;
  const frames = Math.max(1, Math.ceil(dur * fps)), data = new Uint8Array(frames * bands), beats = (a.beats || []).map(b => b.start);
  let si = 0, bi = 0;
  for (let f = 0; f < frames; f++) {
    const t = f / fps;
    while (si + 1 < segs.length && segs[si + 1].start <= t) si++;
    while (bi + 1 < beats.length && beats[bi + 1] <= t) bi++;
    const s = segs[si], nx = segs[si + 1], rel = t - s.start, peakT = Math.max(0.005, s.loudness_max_time || 0.005);
    // inside one sound event: loudness jumps to its peak, then falls toward the next event
    const db = rel < peakT ? lerp(s.loudness_start, s.loudness_max, rel / peakT) : lerp(s.loudness_max, nx ? nx.loudness_start : -60, (rel - peakT) / Math.max(0.01, s.duration - peakT));
    const A = amp(db), bright = clamp(0.55 + ((s.timbre && s.timbre[1]) || 0) / 300, 0.2, 1);
    const beat = beats.length && t >= beats[bi] ? Math.exp(-(t - beats[bi]) * 9) : 0;
    for (let b = 0; b < bands; b++) {
      const x = b / (bands - 1), note = s.pitches ? s.pitches[Math.floor(x * 23.99) % 12] : 0.5;
      const low = Math.exp(-x * 6) * (0.55 + 0.6 * beat), body = (0.3 + 0.7 * note) * (1 - x * (1 - bright)) * Math.min(1, 0.35 + x * 4);
      data[f * bands + b] = Math.round(255 * clamp(Math.pow(A * (low + body), 0.75), 0, 1));
    }
  }
  return { fps, bands, data };
}
