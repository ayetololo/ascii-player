import test from 'node:test';
import assert from 'node:assert/strict';
import { slimTrack, createTrackList } from '../../js/splists.js';

const T = (i, extra = {}) => ({ id: 'sp:t' + i, uri: 'spotify:track:t' + i, title: 'Song ' + i, artist: 'Neon Fox', album: 'Harbor', duration: 200, url: 'https://open.spotify.com/track/t' + i, spotify: true, cover: 'https://i.scdn.co/image/big' + i, thumb: 'https://i.scdn.co/image/small' + i, isrc: 'ISRC' + i, ...extra });
function kvStore(start = {}) {
  const m = new Map(Object.entries(start)), writes = [];
  return { m, writes, get: async (k, d) => (m.has(k) ? m.get(k) : d), set: async (k, v) => { writes.push(k); m.set(k, JSON.parse(JSON.stringify(v))); } };
}

test('a kept track holds only what the screens need', () => {
  assert.deepEqual(slimTrack(T(1, { junk: { a: 1 }, onclick: 'x' })), T(1));
  const bare = slimTrack({ id: 'sp:t2', uri: 'spotify:track:t2', title: 'x' });
  assert.deepEqual(bare, { id: 'sp:t2', uri: 'spotify:track:t2', title: 'x', artist: 'Unknown artist', album: '', duration: 0, url: '', spotify: true, isrc: '' });
});
test('things that are not Spotify tracks, and unsafe addresses, are dropped', () => {
  for (const bad of [null, 'x', {}, { id: 'x1', uri: 'spotify:track:1', title: 'a' }, { id: 'sp:1', uri: 'javascript:alert(1)', title: 'a' }, { id: 'sp:1', title: 'a' }]) assert.equal(slimTrack(bad), null);
  const t = slimTrack(T(1, { url: 'javascript:alert(1)', cover: 'http://plain.example/x.png', thumb: 'https://i.scdn.co/a"onerror="x', duration: 'long' }));
  assert.deepEqual([t.url, t.cover, t.thumb, t.duration], ['', undefined, undefined, 0]);
});
test('liking: newest first, toggling removes, and it is written to storage', async () => {
  const kv = kvStore(), likes = createTrackList({ kv, key: 'spLiked' });
  await likes.load();
  assert.equal(await likes.toggle(T(1)), true);
  assert.equal(await likes.toggle(T(2)), true);
  assert.deepEqual(likes.all().map(t => t.id), ['sp:t2', 'sp:t1']);
  assert.ok(likes.has('sp:t1'));
  assert.equal(await likes.toggle(T(1)), false);
  assert.deepEqual(kv.m.get('spLiked').map(t => t.id), ['sp:t2']);
  const again = createTrackList({ kv, key: 'spLiked' });
  await again.load();
  assert.deepEqual(again.all(), [T(2)]);
});
test('recently played: a repeat moves to the front, and the list stays short', async () => {
  const kv = kvStore(), recent = createTrackList({ kv, key: 'spRecent', max: 3 });
  for (const i of [1, 2, 3, 2, 4]) await recent.add(T(i));
  assert.deepEqual(recent.all().map(t => t.id), ['sp:t4', 'sp:t2', 'sp:t3']);
  assert.equal(await recent.add({ nothing: true }), false);
});
test('merging a backup keeps what is here first and adds only what is missing', async () => {
  const kv = kvStore({ spLiked: [T(1)] }), likes = createTrackList({ kv, key: 'spLiked' });
  assert.equal(await likes.merge([T(2), T(1), null, T(3)]), 2);
  assert.deepEqual(likes.all().map(t => t.id), ['sp:t1', 'sp:t2', 'sp:t3']);
});
test('a damaged stored list does not break the app', async () => {
  const likes = createTrackList({ kv: kvStore({ spLiked: 'oops' }), key: 'spLiked' });
  await likes.load();
  assert.deepEqual(likes.all(), []);
});
