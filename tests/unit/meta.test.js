import test from 'node:test';
import assert from 'node:assert/strict';
import { splitArtistTitle, titleFromFilename, songKey, normalize, searchSongs, groupBy, baseName, formatTime, formatBytes } from '../../js/meta.js';

test('titleFromFilename cleans awkward names', () => {
  assert.equal(titleFromFilename('03 - My_Song (1).MP3'), 'My Song');
  assert.equal(titleFromFilename('track.flac'), 'track');
  assert.equal(titleFromFilename('12. Hello World.m4a'), 'Hello World');
  assert.equal(titleFromFilename('1999.mp3'), '1999');
  assert.equal(titleFromFilename('.mp3'), 'Untitled');
  assert.equal(titleFromFilename('10.000 Nights.mp3'), '10.000 Nights');
  assert.equal(titleFromFilename('07-Song.mp3'), 'Song');
});
test('baseName', () => {
  assert.equal(baseName('a.b.lrc'), 'a.b');
  assert.equal(baseName('Song.MP3'), 'Song');
});
test('songKey is stable per file identity', () => {
  assert.equal(songKey({ name: 'a.mp3', size: 5, lastModified: 9 }), songKey({ name: 'a.mp3', size: 5, lastModified: 9 }));
  assert.notEqual(songKey({ name: 'a.mp3', size: 5, lastModified: 9 }), songKey({ name: 'a.mp3', size: 6, lastModified: 9 }));
});
const songs = [
  { id: 1, title: 'Halo', artist: 'Beyoncé', album: 'I Am', track: 2 },
  { id: 2, title: 'Intro', artist: 'Beyoncé', album: 'I Am', track: 1 },
  { id: 3, title: 'Blue', artist: 'Åsa', album: 'Sky', track: null },
];
test('search ignores case and diacritics, all words must match', () => {
  assert.equal(normalize('Beyoncé'), 'beyonce');
  assert.deepEqual(searchSongs(songs, 'beyonce halo').map(s => s.id), [1]);
  assert.deepEqual(searchSongs(songs, 'ASA').map(s => s.id), [3]);
  assert.equal(searchSongs(songs, '  ').length, 3);
  assert.equal(searchSongs(songs, 'zzz').length, 0);
});
test('groupBy album sorts by track', () => {
  const g = groupBy(songs, 'album');
  assert.deepEqual(g.map(x => x.name), ['I Am', 'Sky']);
  assert.deepEqual(g[0].songs.map(s => s.id), [2, 1]);
  assert.deepEqual(groupBy(songs, 'artist').map(x => x.name), ['Åsa', 'Beyoncé']);
});
test('formatters', () => {
  assert.equal(formatTime(125.9), '2:05');
  assert.equal(formatTime(NaN), '0:00');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
});
test('splitArtistTitle reads "Artist - Title" names', () => {
  assert.deepEqual(splitArtistTitle('Daft Punk - One More Time.mp3'), { artist: 'Daft Punk', title: 'One More Time' });
  assert.deepEqual(splitArtistTitle('03 - Daft Punk - One More Time (1).mp3'), { artist: 'Daft Punk', title: 'One More Time' });
  assert.deepEqual(splitArtistTitle('AC_DC – Thunderstruck.m4a'), { artist: 'AC DC', title: 'Thunderstruck' });
  assert.equal(splitArtistTitle('Just A Title.mp3'), null);
  assert.equal(splitArtistTitle('03 - Title.mp3'), null);
  assert.equal(splitArtistTitle('- Title.mp3'), null);
});
