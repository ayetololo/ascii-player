// Turns picked files into library songs: duplicate check, space check,
// "can this device play it" check, tags, cover, lyrics.
import * as db from './db.js';
import { titleFromFilename, splitArtistTitle, songKey, baseName } from './meta.js';

const LYRIC_EXT = /\.(lrc|txt)$/i;
const HEADROOM = 20 * 1024 * 1024;

const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg; codecs=opus' };
function looksPlayable(file) {
  const ext = (file.name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase();
  const type = file.type || TYPES[ext] || '';
  return !!type && new Audio().canPlayType(type) !== '';
}
// Resolves to the duration in seconds, 0 for "probably fine, length unknown yet",
// or null when the device cannot play the file.
function probeDuration(file) {
  return new Promise(resolve => {
    const a = new Audio(), url = URL.createObjectURL(file);
    const done = v => { clearTimeout(timer); a.onloadedmetadata = a.onerror = null; a.removeAttribute('src'); try { a.load(); } catch {} URL.revokeObjectURL(url); resolve(v); };
    // Some devices do not load metadata without a tap; trust a known audio type then.
    const timer = setTimeout(() => done(looksPlayable(file) ? 0 : null), 5000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) && a.duration > 0 ? a.duration : (looksPlayable(file) ? 0 : null));
    a.onerror = () => done(null);
    a.src = url;
    try { a.load(); } catch {}
  });
}
function readTags(file) {
  return new Promise(resolve => {
    const lib = globalThis.jsmediatags;
    if (!lib) return resolve({});
    try { lib.read(file, { onSuccess: r => resolve(r.tags || {}), onError: () => resolve({}) }); }
    catch { resolve({}); }
  });
}
const text = v => (typeof v === 'string' ? v.replace(/\0/g, '').trim() : '');
function lyricsFromTags(tags) {
  const l = tags.lyrics ?? tags.USLT?.data ?? tags['©lyr']?.data;
  if (!l) return '';
  return text(typeof l === 'string' ? l : l.lyrics ?? l.text ?? '');
}
function coverFromTags(tags) {
  const p = tags.picture;
  if (!p || !p.data || !p.data.length) return null;
  try { return new Blob([new Uint8Array(p.data)], { type: p.format || 'image/jpeg' }); } catch { return null; }
}

export async function importFiles(fileList, onProgress = () => {}) {
  const files = [...fileList];
  const audio = files.filter(f => !LYRIC_EXT.test(f.name));
  const sidecars = new Map(files.filter(f => LYRIC_EXT.test(f.name)).map(f => [baseName(f.name).toLowerCase(), f]));
  const report = { added: [], duplicates: [], failed: [], lyricsAttached: 0 };
  try { await navigator.storage?.persist?.(); } catch {}
  let outOfSpace = false;
  // Refuse a batch that cannot fit, instead of importing half of it.
  try {
    const fresh = [];
    for (const f of audio) if (!(await db.songByKey(songKey(f)))) fresh.push(f);
    const est = await db.storageEstimate(), need = fresh.reduce((n, f) => n + f.size, 0);
    if (fresh.length && need > est.quota - est.usage - HEADROOM) {
      report.failed = fresh.map(f => ({ name: f.name, reason: 'Not enough space' }));
      report.duplicates = audio.filter(f => !fresh.includes(f)).map(f => f.name);
      onProgress(audio.length, audio.length, '');
      return report;
    }
  } catch { /* fall through to the per-file checks */ }

  for (let i = 0; i < audio.length; i++) {
    const f = audio[i];
    onProgress(i, audio.length, f.name);
    if (outOfSpace) { report.failed.push({ name: f.name, reason: 'Not enough space' }); continue; }
    try {
      const key = songKey(f);
      const existing = await db.songByKey(key);
      if (existing) {
        report.duplicates.push(f.name);
        const side = sidecars.get(baseName(f.name).toLowerCase());
        if (side) { await db.putLyrics(existing.id, { source: 'file', text: await side.text() }); report.lyricsAttached++; }
        continue;
      }
      const est = await db.storageEstimate();
      if (f.size > est.quota - est.usage - HEADROOM) { outOfSpace = true; report.failed.push({ name: f.name, reason: 'Not enough space' }); continue; }
      const duration = await probeDuration(f);
      if (duration === null) { report.failed.push({ name: f.name, reason: "Can't be played on this device" }); continue; }
      const tags = await readTags(f);
      const cover = coverFromTags(tags);
      const trackNo = parseInt(text(String(tags.track ?? '')), 10);
      // No tags at all: many files are named "Artist - Title".
      const named = !text(tags.title) && !text(tags.artist) ? splitArtistTitle(f.name) : null;
      const song = {
        id: db.newId(), key,
        title: text(tags.title) || (named ? named.title : titleFromFilename(f.name)),
        artist: text(tags.artist) || (named ? named.artist : 'Unknown artist'),
        album: text(tags.album) || 'Unknown album',
        track: Number.isFinite(trackNo) ? trackNo : null,
        duration, size: f.size, addedAt: Date.now(), hasCover: !!cover, lyricsMiss: 0,
      };
      await db.putSong(song, f, cover);
      const side = sidecars.get(baseName(f.name).toLowerCase());
      const embedded = lyricsFromTags(tags);
      if (side) { await db.putLyrics(song.id, { source: 'file', text: await side.text() }); report.lyricsAttached++; }
      else if (embedded) await db.putLyrics(song.id, { source: 'embedded', text: embedded });
      report.added.push(song);
    } catch (e) {
      const full = e && (e.name === 'QuotaExceededError' || /quota/i.test(String(e.message)));
      if (full) outOfSpace = true;
      report.failed.push({ name: f.name, reason: full ? 'Not enough space' : 'Could not be saved' });
    }
  }
  onProgress(audio.length, audio.length, '');
  return report;
}
