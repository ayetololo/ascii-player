// Turns picked files into library songs: duplicate check, space check,
// "can this device play it" check, tags, cover, lyrics.
import * as db from './db.js';
import { titleFromFilename, songKey, baseName } from './meta.js';

const LYRIC_EXT = /\.(lrc|txt)$/i;
const HEADROOM = 20 * 1024 * 1024;

function probeDuration(file) {
  return new Promise(resolve => {
    const a = new Audio(), url = URL.createObjectURL(file);
    const done = v => { clearTimeout(timer); a.removeAttribute('src'); try { a.load(); } catch {} URL.revokeObjectURL(url); resolve(v); };
    const timer = setTimeout(() => done(null), 8000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) && a.duration > 0 ? a.duration : null);
    a.onerror = () => done(null);
    a.src = url;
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
      if (!duration) { report.failed.push({ name: f.name, reason: "Can't be played on this device" }); continue; }
      const tags = await readTags(f);
      const cover = coverFromTags(tags);
      const trackNo = parseInt(text(String(tags.track ?? '')), 10);
      const song = {
        id: db.newId(), key,
        title: text(tags.title) || titleFromFilename(f.name),
        artist: text(tags.artist) || 'Unknown artist',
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
