// IndexedDB storage: songs, audio blobs, covers, lyrics, playlists, settings.
// The schema is versioned; app updates must never wipe it.
const DB_NAME = 'ascii-player', DB_VERSION = 2;
let dbp = null;

export function openDb() {
  if (!dbp) dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('songs')) d.createObjectStore('songs', { keyPath: 'id' }).createIndex('key', 'key', { unique: false });
      for (const s of ['audio', 'covers', 'lyrics', 'kv', 'env']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
      if (!d.objectStoreNames.contains('playlists')) d.createObjectStore('playlists', { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const d = req.result;
      // If the browser drops the connection (iOS does this in the background), reopen on next use.
      d.onclose = () => { dbp = null; };
      d.onversionchange = () => { d.close(); dbp = null; };
      resolve(d);
    };
    req.onerror = () => { dbp = null; reject(req.error); };
  });
  return dbp;
}
const wrap = req => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
async function tx(stores, mode, fn) {
  let d = await openDb(), t;
  try { t = d.transaction(stores, mode); }
  catch { dbp = null; d = await openDb(); t = d.transaction(stores, mode); }   // stale connection: reopen once
  return new Promise((resolve, reject) => {
    let out, cause = null;
    t.oncomplete = () => resolve(out);
    t.onerror = e => { cause = cause || e.target?.error || null; };
    t.onabort = () => reject(t.error || cause || new Error('Storage error'));
    Promise.resolve(fn(n => t.objectStore(n))).then(v => { out = v; }, e => { try { t.abort(); } catch {} reject(e); });
  });
}
const get = (store, key) => tx([store], 'readonly', s => wrap(s(store).get(key)));

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const allSongs = () => tx(['songs'], 'readonly', s => wrap(s('songs').getAll()));
export const getSong = id => get('songs', id);
export const songByKey = key => tx(['songs'], 'readonly', s => wrap(s('songs').index('key').get(key)));
export const getAudio = id => get('audio', id);
export const getCover = id => get('covers', id);
export const getLyrics = id => get('lyrics', id);
// Per-song loudness table for the visuals (see spectrum.js).
export const getEnv = id => get('env', id);
export const putEnv = (id, rec) => tx(['env'], 'readwrite', s => { s('env').put(rec, id); });
export const deleteLyrics = id => tx(['lyrics'], 'readwrite', s => { s('lyrics').delete(id); });
export const putLyrics = (id, rec) => tx(['lyrics'], 'readwrite', s => { s('lyrics').put(rec, id); });

export function putSong(rec, audioBlob, coverBlob) {
  return tx(['songs', 'audio', 'covers'], 'readwrite', s => {
    s('songs').put(rec); s('audio').put(audioBlob, rec.id);
    if (coverBlob) s('covers').put(coverBlob, rec.id);
  });
}
export function updateSong(id, patch) {
  return tx(['songs'], 'readwrite', async s => {
    const rec = await wrap(s('songs').get(id));
    if (!rec) return null;
    Object.assign(rec, patch); s('songs').put(rec); return rec;
  });
}
export function deleteSong(id) {
  return tx(['songs', 'audio', 'covers', 'lyrics', 'env', 'playlists', 'kv'], 'readwrite', async s => {
    for (const n of ['songs', 'audio', 'covers', 'lyrics', 'env']) s(n).delete(id);
    const pls = await wrap(s('playlists').getAll());
    for (const p of pls) if (p.songIds.includes(id)) { p.songIds = p.songIds.filter(x => x !== id); s('playlists').put(p); }
    const liked = await wrap(s('kv').get('liked'));
    if (Array.isArray(liked) && liked.includes(id)) s('kv').put(liked.filter(x => x !== id), 'liked');
  });
}
export const playlists = () => tx(['playlists'], 'readonly', s => wrap(s('playlists').getAll()));
export const savePlaylist = p => tx(['playlists'], 'readwrite', s => { s('playlists').put(p); });
export const deletePlaylist = id => tx(['playlists'], 'readwrite', s => { s('playlists').delete(id); });
export async function kvGet(k, dflt) { const v = await get('kv', k); return v === undefined ? dflt : v; }
export const kvSet = (k, v) => tx(['kv'], 'readwrite', s => { s('kv').put(v, k); });

export async function storageEstimate() {
  try { const e = await navigator.storage.estimate(); return { usage: e.usage ?? 0, quota: e.quota ?? Infinity }; }
  catch { return { usage: 0, quota: Infinity }; }
}
