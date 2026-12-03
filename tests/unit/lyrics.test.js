import test from 'node:test';
import assert from 'node:assert/strict';
import { pickLrclib } from '../../js/lrc.js';
import { lyricsFor } from '../../js/lyrics.js';

test('pickLrclib prefers synced lyrics', () => {
  assert.equal(pickLrclib({ syncedLyrics: '[00:01]a', plainLyrics: 'a' }), '[00:01]a');
  assert.equal(pickLrclib({ syncedLyrics: null, plainLyrics: 'a' }), 'a');
  assert.equal(pickLrclib({ instrumental: true, plainLyrics: '' }), null);
  assert.equal(pickLrclib(null), null);
});
function fakeDb() {
  const lyrics = new Map(), patches = [];
  return { lyrics, patches, getLyrics: async id => lyrics.get(id), putLyrics: async (id, r) => { lyrics.set(id, r); }, updateSong: async (id, p) => { patches.push(p); } };
}
const song = { id: 's', title: 'T', artist: 'A', album: 'Unknown album', duration: 100 };
test('stored lyrics win and need no network', async () => {
  const db = fakeDb(); db.lyrics.set('s', { source: 'file', text: '[00:01]x' });
  const r = await lyricsFor(song, { db, online: true, enabled: true, fetchFn: () => { throw new Error('no network expected'); } });
  assert.equal(r.source, 'file'); assert.equal(r.parsed.synced, true);
});
test('disabled or offline never fetches', async () => {
  const db = fakeDb(); let n = 0; const fetchFn = () => { n++; };
  assert.equal((await lyricsFor(song, { db, online: true, enabled: false, fetchFn })).source, 'none');
  assert.equal((await lyricsFor(song, { db, online: false, enabled: true, fetchFn })).source, 'none');
  assert.equal(n, 0);
});
test('network failure is not remembered as a miss', async () => {
  const db = fakeDb();
  const r = await lyricsFor(song, { db, online: true, enabled: true, fetchFn: async () => { throw new TypeError('failed'); } });
  assert.equal(r.source, 'none'); assert.equal(db.patches.length, 0);
});
test('404 then empty search is remembered for a day', async () => {
  const db = fakeDb(), urls = [];
  const fetchFn = async u => { urls.push(u); return u.includes('/get') ? { status: 404, ok: false } : { status: 200, ok: true, json: async () => [] }; };
  const r = await lyricsFor(song, { db, online: true, enabled: true, fetchFn, now: 1000 });
  assert.equal(r.source, 'none'); assert.deepEqual(db.patches, [{ lyricsMiss: 1000 }]); assert.equal(urls.length, 2);
  assert.ok(!urls[0].includes('album_name'), 'unknown album is not sent');
  let n = 0;
  await lyricsFor({ ...song, lyricsMiss: 1000 }, { db, online: true, enabled: true, fetchFn: async () => { n++; }, now: 2000 });
  assert.equal(n, 0);
});
test('found lyrics are cached', async () => {
  const db = fakeDb();
  const fetchFn = async () => ({ status: 200, ok: true, json: async () => ({ syncedLyrics: '[00:02]hi' }) });
  const r = await lyricsFor(song, { db, online: true, enabled: true, fetchFn });
  assert.equal(r.source, 'lrclib'); assert.equal(db.lyrics.get('s').text, '[00:02]hi');
});
test('unknown artist: only a hit with the same title and length is accepted', async () => {
  const anon = { id: 's', title: 'Blue', artist: 'Unknown artist', album: 'Unknown album', duration: 100 };
  const hits = [{ trackName: 'Blue Monday', duration: 100, plainLyrics: 'wrong song' }, { trackName: 'Blue', duration: 240, plainLyrics: 'wrong length' }];
  let db = fakeDb();
  let r = await lyricsFor(anon, { db, online: true, enabled: true, fetchFn: async () => ({ status: 200, ok: true, json: async () => hits }) });
  assert.equal(r.source, 'none'); assert.equal(db.lyrics.size, 0);
  db = fakeDb();
  r = await lyricsFor({ ...anon, lyricsMiss: 0 }, { db, online: true, enabled: true, fetchFn: async () => ({ status: 200, ok: true, json: async () => [...hits, { trackName: 'blue', duration: 101, plainLyrics: 'right' }] }) });
  assert.equal(r.source, 'lrclib'); assert.equal(db.lyrics.get('s').text, 'right');
});
test('unknown artist with "Artist - Title" as the title is looked up as that artist', async () => {
  const db = fakeDb(), urls = [];
  const fetchFn = async u => { urls.push(u); return { status: 200, ok: true, json: async () => ({ plainLyrics: 'found' }) }; };
  const r = await lyricsFor({ id: 's', title: 'Daft Punk - One More Time', artist: 'Unknown artist', album: 'Unknown album', duration: 100 }, { db, online: true, enabled: true, fetchFn });
  assert.equal(r.source, 'lrclib');
  assert.match(urls[0], /artist_name=Daft\+Punk/); assert.match(urls[0], /track_name=One\+More\+Time/);
});
