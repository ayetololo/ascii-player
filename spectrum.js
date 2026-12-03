// Turns decoded audio into a small "how loud is each pitch range at each moment"
// table, so the visuals can follow the real music without touching playback.
const N = 1024;
const hann = new Float32Array(N);
for (let i = 0; i < N; i++) hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
const rev = new Uint16Array(N);
for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 10; b++) r |= ((i >> b) & 1) << (9 - b); rev[i] = r; }
const cosT = new Float32Array(N / 2), sinT = new Float32Array(N / 2);
for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = Math.sin(2 * Math.PI * i / N); }

function fft(re, im) {
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1, step = N / size;
    for (let i = 0; i < N; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
      const a = i + j, b = a + half, tr = re[b] * cosT[k] + im[b] * sinT[k], ti = im[b] * cosT[k] - re[b] * sinT[k];
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
}

// A job that can be advanced a few frames at a time, so the app stays responsive.
export function createEnvelopeJob(samples, rate, { fps = 30, bands = 24 } = {}) {
  const hop = rate / fps, frames = samples.length >= N ? Math.floor((samples.length - N) / hop) + 1 : 0;
  const raw = new Float32Array(frames * bands), re = new Float32Array(N), im = new Float32Array(N);
  const lo = 40, hi = Math.min(11000, rate / 2 * 0.95), edges = new Uint16Array(bands + 1);
  for (let b = 0; b <= bands; b++) edges[b] = Math.max(1, Math.min(N / 2 - 1, Math.round(lo * Math.pow(hi / lo, b / bands) / rate * N)));
  let f = 0;
  return {
    frames,
    get done() { return f >= frames; },
    step(count = frames) {
      for (const end = Math.min(frames, f + count); f < end; f++) {
        const start = Math.floor(f * hop);
        for (let i = 0; i < N; i++) { re[rev[i]] = samples[start + i] * hann[i]; im[rev[i]] = 0; }
        fft(re, im);
        for (let b = 0; b < bands; b++) {
          const from = edges[b], to = Math.max(from + 1, edges[b + 1]);
          let sum = 0;
          for (let k = from; k < to; k++) sum += re[k] * re[k] + im[k] * im[k];
          raw[f * bands + b] = Math.sqrt(sum / (to - from));
        }
      }
      return f >= frames;
    },
    finish() {
      const data = new Uint8Array(frames * bands);
      if (!frames) return { fps, bands, data };
      const pct = values => { const s = Float32Array.from(values).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * 0.98))]; };
      const global = pct(raw) || 1e-9, col = new Float32Array(frames);
      for (let b = 0; b < bands; b++) {
        for (let i = 0; i < frames; i++) col[i] = raw[i * bands + b];
        const ref = 0.5 * global + 0.5 * pct(col);         // quiet treble still shows, silence stays dark
        for (let i = 0; i < frames; i++) data[i * bands + b] = Math.min(255, Math.round(255 * Math.pow(Math.min(1, col[i] / ref), 0.6)));
      }
      return { fps, bands, data };
    },
  };
}
export function bandEnvelope(samples, rate, opts) {
  const job = createEnvelopeJob(samples, rate, opts);
  job.step(); return job.finish();
}
// Fills `out` (length = bands) with levels 0..1 for time t; zeros outside the song.
export function levelsAt(env, t, out) {
  const frames = env.data.length / env.bands, pos = t * env.fps, i = Math.floor(pos);
  if (!(pos >= 0) || i >= frames) { out.fill(0); return out; }
  const j = Math.min(frames - 1, i + 1), w = pos - i;
  for (let b = 0; b < env.bands; b++) out[b] = (env.data[i * env.bands + b] * (1 - w) + env.data[j * env.bands + b] * w) / 255;
  return out;
}
