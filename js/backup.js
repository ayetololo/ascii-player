// Export/import of playlists and likes. Songs are matched by title + artist,
// because song ids differ between devices. Liked Spotify songs are written out
// as they are (name, artist, Spotify address, picture address): no sound in the file.
import { normalize } from './meta.js';
import { slimTrack } from './splists.js';

const sig = s => normalize(s.title) + '\u0001' + normalize(s.artist);

export function exportBackup({ songs, playlists, liked, spLiked = [] }) {
  const byId = new Map(songs.map(s => [s.id, s]));
  const slim = id => { const s = byId.get(id); return s && { title: s.title, artist: s.artist, album: s.album, duration: s.duration }; };
  return JSON.stringify({
    app: 'ascii-player', v: 1,
    playlists: playlists.map(p => ({ name: p.name, tracks: p.songIds.map(slim).filter(Boolean) })),
    liked: liked.map(slim).filter(Boolean),
    spotifyLiked: spLiked.map(slimTrack).filter(Boolean),
  }, null, 1);
}

export function importBackup(json, songs) {
  let data;
  try { data = JSON.parse(json); } catch { data = null; }
  if (!data || data.app !== 'ascii-player' || !Array.isArray(data.playlists) || !Array.isArray(data.liked)) {
    throw new Error('Not an ASCII Player backup');
  }
  const index = new Map();
  for (const s of songs) { const k = sig(s); if (!index.has(k)) index.set(k, []); index.get(k).push(s); }
  let missing = 0;
  const find = t => {
    const hits = index.get(sig(t));
    if (!hits) { missing++; return null; }
    return (hits.find(s => normalize(s.album) === normalize(t.album)) || hits[0]).id;
  };
  const resolve = list => (Array.isArray(list) ? list : []).filter(t => t && typeof t === 'object').map(find).filter(Boolean);
  return {
    playlists: data.playlists.filter(p => p && typeof p.name === 'string').map(p => ({ name: p.name, songIds: resolve(p.tracks) })),
    liked: resolve(data.liked),
    // Older backups have no Spotify likes. Every entry is checked; repeats are dropped.
    spLiked: (Array.isArray(data.spotifyLiked) ? data.spotifyLiked : []).slice(0, 5000).map(slimTrack).filter((t, i, all) => t && all.findIndex(x => x && x.id === t.id) === i),
    missing,
  };
}
