import test from 'node:test';
import assert from 'node:assert/strict';
import { envFromAnalysis } from '../../js/spanalysis.js';
import { levelsAt } from '../../js/spectrum.js';
import { sameSong } from '../../js/meta.js';

const seg = (start, duration, max, extra = {}) => ({ start, duration, loudness_start: -40, loudness_max: max, loudness_max_time: 0.03, pitches: [1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1], timbre: [40, 20], ...extra });

test('Spotify analysis becomes a table the visuals can read', () => {
  const env = envFromAnalysis({ track: { duration: 2 }, beats: [{ start: 0 }, { start: 0.5 }], segments: [seg(0, 1, -38), seg(1, 1, -4)] });
  assert.equal(env.bands, 24);
  assert.equal(env.data.length, 2 * 30 * 24);
  const quiet = Array.from(levelsAt(env, 0.1, new Float32Array(24))), loud = Array.from(levelsAt(env, 1.1, new Float32Array(24)));
  const sum = a => a.reduce((x, y) => x + y, 0);
  assert.ok(sum(loud) > sum(quiet) * 2, 'a louder moment gives bigger levels');
  assert.ok(loud.every(v => v >= 0 && v <= 1));
  const tail = Array.from(levelsAt(env, 1.9, new Float32Array(24)));
  assert.ok(sum(tail) < sum(loud), 'a sound fades after its peak');
});
test('no segments, no table', () => {
  assert.equal(envFromAnalysis({ segments: [] }), null);
  assert.equal(envFromAnalysis(null), null);
});
test('a Spotify track is matched to the same song among your own files', () => {
  const mine = { title: 'Paper Lanterns', artist: 'Neon Fox', duration: 201 };
  assert.ok(sameSong(mine, { title: 'Paper Lanterns - Remastered 2019', artist: 'Neon Fox, Mira Vale', duration: 202.5 }));
  assert.ok(sameSong(mine, { title: 'paper lanterns (feat. Kito)', artist: 'NEON FOX', duration: 199 }));
  assert.ok(!sameSong(mine, { title: 'Paper Lanterns', artist: 'Neon Fox', duration: 260 }), 'a different length is a different recording');
  assert.ok(!sameSong(mine, { title: 'Paper Planes', artist: 'Neon Fox', duration: 201 }));
  assert.ok(!sameSong(mine, { title: 'Paper Lanterns', artist: 'Someone Else', duration: 201 }));
  assert.ok(!sameSong({ title: 'x', artist: 'Unknown artist', duration: 0 }, { title: 'x', artist: 'y', duration: 10 }));
});
