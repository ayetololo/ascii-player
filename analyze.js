// Decodes a stored song once, off the playback path, and measures how loud each
// pitch range is over time. Works on iPhone, where live audio analysis is avoided.
import { createEnvelopeJob } from './spectrum.js';

export const MAX_ANALYZE_SECONDS = 8 * 60;               // decoding needs memory in proportion to length

export async function analyzeBlob(blob, { shouldStop = () => false } = {}) {
  const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Ctx) return null;
  try {
    const bytes = await blob.arrayBuffer();
    if (shouldStop()) return null;
    const ctx = new Ctx(1, 1, 22050);                      // low sample rate keeps memory small
    const audio = await new Promise((resolve, reject) => {
      const p = ctx.decodeAudioData(bytes, resolve, reject);
      if (p && p.then) p.then(resolve, reject);
    });
    const job = createEnvelopeJob(audio.getChannelData(0), audio.sampleRate, { fps: 30, bands: 24 });
    while (!job.done) {
      job.step(150);
      await new Promise(r => setTimeout(r, 0));            // let the screen keep drawing
      if (shouldStop()) return null;
    }
    return job.finish();
  } catch { return null; }
}
