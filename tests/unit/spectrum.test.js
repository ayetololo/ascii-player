import test from 'node:test';
import assert from 'node:assert/strict';
import { bandEnvelope, levelsAt } from '../../js/spectrum.js';

function tone(rate, parts) {            // parts: [[seconds, hz, amplitude], ...]
  const total = parts.reduce((n, p) => n + p[0], 0), out = new Float32Array(Math.floor(rate * total));
  let i = 0;
  for (const [sec, hz, amp] of parts) for (let k = 0; k < Math.floor(rate * sec); k++, i++) out[i] = amp * Math.sin(2 * Math.PI * hz * k / rate);
  return out;
}
const peak = (env, frame) => { let b = 0; for (let k = 1; k < env.bands; k++) if (env.data[frame * env.bands + k] > env.data[frame * env.bands + b]) b = k; return b; };

test('low tone lights low bands, high tone lights high bands, silence is dark', () => {
  const rate = 22050, env = bandEnvelope(tone(rate, [[1, 80, 0.8], [1, 5000, 0.8], [1, 80, 0]]), rate, { fps: 30, bands: 24 });
  assert.equal(env.fps, 30); assert.equal(env.bands, 24);
  assert.ok(Math.abs(env.data.length / 24 - 90) <= 2, 'about 90 frames');
  assert.ok(peak(env, 10) < 6, 'bass frame peaks low: ' + peak(env, 10));
  assert.ok(peak(env, 40) > 15, 'treble frame peaks high: ' + peak(env, 40));
  const silent = env.data.slice(80 * 24, 81 * 24);
  assert.ok(Math.max(...silent) < 10, 'silence stays near zero');
  assert.ok(Math.max(...env.data) > 200, 'loudest value uses the full range');
});
test('levelsAt reads the frame for a time and is safe out of range', () => {
  const rate = 22050, env = bandEnvelope(tone(rate, [[1, 80, 0.8], [1, 5000, 0.8]]), rate, { fps: 30, bands: 24 });
  const out = new Float32Array(24);
  levelsAt(env, 0.4, out);
  assert.ok(out[peak(env, 12)] > 0.5);
  assert.ok(out.every(v => v >= 0 && v <= 1));
  levelsAt(env, 999, out); assert.ok(out.every(v => v === 0));
  levelsAt(env, -1, out); assert.ok(out.every(v => v >= 0));
});
test('empty or very short audio gives an empty envelope', () => {
  const env = bandEnvelope(new Float32Array(10), 22050, {});
  assert.equal(env.data.length, 0);
});
