import test from 'node:test';
import assert from 'node:assert/strict';
import { synthLevels } from '../../js/synth.js';

const frame = (seed, t) => Array.from(synthLevels(seed, t, new Float32Array(24)));

test('the same song at the same moment always gives the same picture', () => {
  assert.deepEqual(frame('sp:abc', 12.34), frame('sp:abc', 12.34));
});
test('levels stay between 0 and 1', () => {
  for (let t = 0; t < 240; t += 0.37) for (const v of frame('sp:range', t)) assert.ok(v >= 0 && v <= 1 && !Number.isNaN(v));
});
test('different songs move differently', () => {
  let diff = 0;
  for (let t = 0; t < 30; t += 0.25) { const a = frame('sp:one', t), b = frame('sp:two', t); diff += Math.abs(a[0] - b[0]) + Math.abs(a[12] - b[12]); }
  assert.ok(diff > 5);
});
test('the low end pulses like a beat instead of sitting still', () => {
  const lows = []; for (let t = 60; t < 70; t += 1 / 30) lows.push(frame('sp:beat', t)[0]);
  assert.ok(Math.max(...lows) > 0.7, 'hits are strong');
  assert.ok(Math.min(...lows) < 0.2, 'and fall away between hits');
});
test('not every beat is equally strong: songs have quiet and full parts', () => {
  const peak = from => { let m = 0; for (let t = from; t < from + 8; t += 1 / 30) m = Math.max(m, frame('sp:parts', t)[0]); return m; };
  const peaks = []; for (let t = 0; t < 200; t += 8) peaks.push(peak(t));
  assert.ok(Math.max(...peaks) - Math.min(...peaks) > 0.25);
});
