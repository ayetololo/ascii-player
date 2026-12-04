// Lists of Spotify songs kept on this device: the liked ones and the recently
// played ones. Each entry is a track in the shape `toTrack` (spotify.js) makes.
const text = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const web = v => (typeof v === 'string' && v.length < 600 && /^https:\/\/[^\s"'<>\\]+$/.test(v) ? v : '');

// Keeps only what the screens need, and only picture and link addresses that are safe to show.
// Returns null for anything that is not a Spotify track (a backup file can hold anything).
export function slimTrack(t) {
  if (!t || typeof t !== 'object' || typeof t.id !== 'string' || typeof t.uri !== 'string') return null;
  if (!/^sp:[\w:%.+-]{1,200}$/.test(t.id) || !/^spotify:[\w:%.+-]{1,200}$/.test(t.uri)) return null;
  const out = {
    id: t.id, uri: t.uri, title: text(t.title) || 'Untitled', artist: text(t.artist) || 'Unknown artist', album: text(t.album),
    duration: Number.isFinite(t.duration) && t.duration > 0 ? t.duration : 0,
    url: /^https:\/\/open\.spotify\.com\//.test(t.url || '') ? web(t.url) : '', spotify: true,
  };
  if (web(t.cover)) out.cover = web(t.cover);
  if (web(t.thumb)) out.thumb = web(t.thumb);
  out.isrc = /^[A-Za-z0-9-]{1,20}$/.test(t.isrc || '') ? t.isrc : '';
  return out;
}

// One stored list, newest first. `kv` is the app's small key/value store.
export function createTrackList({ kv, key, max = 2000 }) {
  let list = [], loaded = null;
  const load = () => loaded || (loaded = Promise.resolve(kv.get(key, [])).then(
    v => { list = (Array.isArray(v) ? v : []).map(slimTrack).filter(Boolean).slice(0, max); },
    e => { loaded = null; throw e; }));
  const save = () => kv.set(key, list);
  const has = id => list.some(t => t.id === id);
  return {
    load, has,
    all: () => list,
    // Puts the track at the front (moving it there if it was already in the list).
    async add(track) {
      await load();
      const t = slimTrack(track); if (!t) return false;
      list = [t, ...list.filter(x => x.id !== t.id)].slice(0, max);
      await save(); return true;
    },
    async remove(id) { await load(); if (!has(id)) return; list = list.filter(x => x.id !== id); await save(); },
    // Like / un-like. Returns whether the track is in the list afterwards.
    async toggle(track) {
      await load();
      if (track && has(track.id)) { list = list.filter(x => x.id !== track.id); await save(); return false; }
      return this.add(track);
    },
    // From a backup: what is already here stays in front, only missing tracks are added. Returns how many.
    async merge(tracks) {
      await load();
      const fresh = [];
      for (const t of (Array.isArray(tracks) ? tracks : []).map(slimTrack)) if (t && !has(t.id) && !fresh.some(x => x.id === t.id)) fresh.push(t);
      if (fresh.length) { list = [...list, ...fresh].slice(0, max); await save(); }
      return fresh.length;
    },
  };
}
