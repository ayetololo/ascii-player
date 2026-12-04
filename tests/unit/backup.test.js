import test from 'node:test';
import assert from 'node:assert/strict';
import { exportBackup, importBackup } from '../../js/backup.js';

const songs = [
  { id: 'x1', title: 'Halo', artist: 'Beyoncé', album: 'I Am', duration: 200 },
  { id: 'x2', title: 'Blue', artist: 'Asa', album: 'Sky', duration: 100 },
];
test('round trip onto a device with different ids', () => {
  const json = exportBackup({ songs, playlists: [{ id: 'p', name: 'Mix', songIds: ['x2', 'x1', 'gone'] }], liked: ['x1'] });
  const other = [{ id: 'y9', title: 'halo', artist: 'Beyonce', album: 'I Am' }, { id: 'y8', title: 'Blue', artist: 'Asa', album: 'Sky' }];
  const r = importBackup(json, other);
  assert.deepEqual(r.playlists, [{ name: 'Mix', songIds: ['y8', 'y9'] }]);
  assert.deepEqual(r.liked, ['y9']);
  assert.equal(r.missing, 0);
});
test('counts songs not on this device', () => {
  const json = exportBackup({ songs, playlists: [{ id: 'p', name: 'Mix', songIds: ['x1', 'x2'] }], liked: [] });
  const r = importBackup(json, [songs[0]]);
  assert.deepEqual(r.playlists[0].songIds, ['x1']);
  assert.equal(r.missing, 1);
});
test('rejects foreign files', () => {
  assert.throws(() => importBackup('{"a":1}', songs), /Not an ASCII Player backup/);
  assert.throws(() => importBackup('not json', songs), /Not an ASCII Player backup/);
});

// ----- liked Spotify songs travel with the backup -----
const SP = { id: 'sp:t1', uri: 'spotify:track:t1', title: 'Paper Lanterns', artist: 'Neon Fox', album: 'Harbor', duration: 201.5, url: 'https://open.spotify.com/track/t1', spotify: true, thumb: 'https://i.scdn.co/image/small', cover: 'https://i.scdn.co/image/big', isrc: 'XX1' };
test('liked Spotify songs are saved and come back', () => {
  const json = exportBackup({ songs, playlists: [], liked: [], spLiked: [SP, { junk: true }] });
  assert.deepEqual(JSON.parse(json).spotifyLiked, [SP]);
  assert.deepEqual(importBackup(json, songs).spLiked, [SP]);
});
test('a backup made before Spotify likes existed still loads', () => {
  const old = JSON.stringify({ app: 'ascii-player', v: 1, playlists: [], liked: [{ title: 'Halo', artist: 'Beyoncé', album: 'I Am' }] });
  const r = importBackup(old, songs);
  assert.deepEqual(r.liked, ['x1']);
  assert.deepEqual(r.spLiked, []);
  assert.equal(JSON.parse(exportBackup({ songs, playlists: [], liked: [] })).spotifyLiked.length, 0, 'exporting without Spotify likes works too');
});
test('Spotify likes in a backup are checked before they are trusted', () => {
  const json = JSON.stringify({ app: 'ascii-player', v: 1, playlists: [], liked: [], spotifyLiked: [{ ...SP, url: 'javascript:alert(1)', thumb: 'x" onerror="alert(1)', extra: '<img>' }, 'nonsense', { id: 'sp:t2' }, SP] });
  const r = importBackup(json, songs);
  assert.equal(r.spLiked.length, 1, 'broken entries and repeats are dropped');
  assert.deepEqual([r.spLiked[0].url, r.spLiked[0].thumb, r.spLiked[0].extra], ['', undefined, undefined]);
  assert.deepEqual(importBackup(JSON.stringify({ app: 'ascii-player', playlists: [], liked: [], spotifyLiked: 'no' }), songs).spLiked, []);
});
