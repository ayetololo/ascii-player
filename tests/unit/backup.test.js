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
