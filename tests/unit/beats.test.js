import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beatInfo, beatClock, beatLevels, findBeats } from '../../js/beats.js';

// a song whose beats are not evenly spaced (a real drummer), starting at 1.2 s
const beats = []; { let t = 1.2; for (let i = 0; i < 200; i++) { beats.push(t); t += 0.5 + 0.03 * Math.sin(i * 0.7); } }
const doc = (len = 100) => ({ rhythm: { beats_position: beats, bpm: 119.96, beats_loudness: { mean: 0.06 } }, lowlevel: { barkbands: { mean: Array.from({ length: 27 }, (_, i) => 0.005 / (1 + i)) } }, metadata: { audio_properties: { length: len } } });

test('a measurement becomes beat times, tempo and a loudness tilt', () => {
  const info = beatInfo(doc());
  assert.equal(info.beats.length, 200);
  assert.equal(info.bpm, 120);
  assert.equal(info.tilt.length, 24);
  assert.ok(info.tilt[0] > info.tilt[23], 'this song is heavier in the low end');
  assert.ok(info.tilt.every(v => v >= 0.45 && v <= 1));
  assert.equal(beatInfo({ rhythm: { beats_position: [1, 2, 3] } }), null, 'too few beats');
  assert.equal(beatInfo({ rhythm: { beats_position: Array.from({ length: 30 }, (_, i) => 30 - i) } }), null, 'beats out of order');
  assert.equal(beatInfo(null), null);
});

test('the clock counts whole numbers exactly on the real beats', () => {
  const clock = beatClock(beats);
  for (const i of [0, 1, 57, 199]) assert.ok(Math.abs(clock(beats[i]) % 1) < 1e-9 || Math.abs(clock(beats[i]) % 1 - 1) < 1e-9);
  assert.ok(Math.abs((clock((beats[10] + beats[11]) / 2) % 1) - 0.5) < 1e-9, 'halfway between two beats');
  let was = -1;
  for (let t = 0; t < 130; t += 0.05) { const b = clock(t); assert.ok(b >= was && b >= 0, 'never runs backwards, also before the first and after the last beat'); was = b; }
});

test('the low end lands on the real beats, not between them', () => {
  const info = beatInfo(doc()), out = new Float32Array(24);
  let on = 0, between = 0;
  for (let i = 20; i < 180; i++) {
    beatLevels(info, 'sp:x', beats[i] + 0.01, out); on += out[0] + out[1];
    beatLevels(info, 'sp:x', (beats[i] + beats[i + 1]) / 2 + 0.12, out); between += out[0] + out[1];
  }
  assert.ok(on > between * 1.6, `on the beat ${on.toFixed(1)}, between ${between.toFixed(1)}`);
  beatLevels(info, 'sp:x', 0, out);
  assert.ok(Math.max(...out) < 0.7, 'quiet before the song has started');
});

const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
function fakeNet(routes) {
  const calls = [];
  return { calls, fetchFn: async url => { calls.push(decodeURIComponent(url)); for (const [part, answer] of routes) if (decodeURIComponent(url).includes(part)) return typeof answer === 'function' ? answer() : answer; return reply(404, {}); } };
}

test('a song is found by its recording code, and the copy with the same length is used', async () => {
  const net = fakeNet([
    ['query=isrc:USAB12345678', reply(200, { recordings: [{ id: 'aaa' }, { id: 'bbb' }] })],
    ['low-level?recording_ids=aaa;bbb', reply(200, { aaa: { 0: { metadata: { audio_properties: { length: 240 } } } }, bbb: { 0: { metadata: { audio_properties: { length: 100.4 } } } }, mbid_mapping: {} })],
    ['/bbb/low-level', reply(200, doc(100.4))],
  ]);
  const info = await findBeats({ title: 'Song', artist: 'Someone', duration: 100, isrc: 'US-AB1-23-45678' }, { fetchFn: net.fetchFn, wait: async () => {} });
  assert.equal(info.beats.length, 200);
  assert.ok(!net.calls.some(u => u.includes('/aaa/low-level')), 'the longer version was not fetched');
});

test('without a code it searches by title and artist, and only accepts the same length', async () => {
  const net = fakeNet([
    ['query=recording:"Low Tide" AND artist:"Mira Vale" AND dur:[177000 TO 183000]', reply(200, { recordings: [{ id: 'live', score: 100, length: 260000 }, { id: 'ccc', score: 100, length: 181000 }, { id: 'weak', score: 40, length: 180000 }] })],
    ['low-level?recording_ids=ccc&', reply(200, { ccc: { 0: { metadata: { audio_properties: { length: 181 } } } } })],
    ['/ccc/low-level', reply(200, doc(181))],
  ]);
  const info = await findBeats({ title: 'Low Tide (feat. Someone) - Remastered 2011', artist: 'Mira Vale, Someone', duration: 180 }, { fetchFn: net.fetchFn, wait: async () => {} });
  assert.ok(info);
  const none = await findBeats({ title: 'Low Tide', artist: 'Mira Vale', duration: 400 }, { fetchFn: net.fetchFn, wait: async () => {} });
  assert.equal(none, null, 'a different version (other length) is not used');
});

test('a busy database is asked once more; an unknown song gives null', async () => {
  let n = 0;
  const net = fakeNet([
    ['query=isrc:', () => (n++ ? reply(200, { recordings: [{ id: 'ddd' }] }) : reply(503, {}))],
    ['low-level?recording_ids=ddd', reply(200, { ddd: { 0: { metadata: { audio_properties: { length: 100 } } } } })],
    ['/ddd/low-level', reply(200, doc(100))],
  ]);
  assert.ok(await findBeats({ title: 'A', artist: 'B', duration: 100, isrc: 'X1' }, { fetchFn: net.fetchFn, wait: async () => {} }));
  assert.equal(n, 2);
  const busy = fakeNet([['query=', reply(503, {})]]);
  await assert.rejects(findBeats({ title: 'A', artist: 'B', duration: 100 }, { fetchFn: busy.fetchFn, wait: async () => {} }), /busy/, 'still busy is not the same as not found');
  const empty = fakeNet([['query=', reply(200, { recordings: [] })]]);
  assert.equal(await findBeats({ title: 'A', artist: 'B', duration: 100, isrc: 'X1' }, { fetchFn: empty.fetchFn, wait: async () => {} }), null);
});
