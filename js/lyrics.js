// Finds lyrics for a song: stored (from the file or an earlier lookup) first,
// then an online lookup at lrclib.net if allowed. Results are kept for offline.
import { parseLrc, pickLrclib } from './lrc.js';

const API = 'https://lrclib.net/api';
const RETRY_MS = 24 * 60 * 60 * 1000;
const NONE = { source: 'none', parsed: { synced: false, lines: [] } };
const known = v => v && !/^unknown( artist| album)?$/i.test(v);

async function lookup(song, fetchFn) {
  const get = async url => {
    const res = await fetchFn(url, { headers: { accept: 'application/json' } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('lookup failed');
    return res.json();
  };
  if (known(song.artist)) {
    const p = new URLSearchParams({ track_name: song.title, artist_name: song.artist });
    if (known(song.album)) p.set('album_name', song.album);
    if (song.duration) p.set('duration', String(Math.round(song.duration)));
    const text = pickLrclib(await get(`${API}/get?${p}`));
    if (text) return text;
  }
  const q = new URLSearchParams({ track_name: song.title });
  if (known(song.artist)) q.set('artist_name', song.artist);
  const hits = await get(`${API}/search?${q}`);
  const list = Array.isArray(hits) ? hits : hits ? [hits] : [];
  for (const h of list) { const text = pickLrclib(h); if (text) return text; }
  return null;
}

export async function lyricsFor(song, { db, online, enabled, fetchFn = (...a) => fetch(...a), now = Date.now() }) {
  const stored = await db.getLyrics(song.id);
  if (stored && stored.text) return { source: stored.source, parsed: parseLrc(stored.text) };
  if (!enabled || !online) return NONE;
  if (song.lyricsMiss && now - song.lyricsMiss < RETRY_MS) return NONE;
  try {
    const text = await lookup(song, fetchFn);
    if (text) { await db.putLyrics(song.id, { source: 'lrclib', text }); return { source: 'lrclib', parsed: parseLrc(text) }; }
    await db.updateSong(song.id, { lyricsMiss: now });      // a real "not found": try again tomorrow
  } catch { /* offline or service down: not remembered, retried next time */ }
  return NONE;
}
