// Small pure helpers for song metadata, search and display.
export const baseName = name => String(name).replace(/\.[^.]*$/, '');

export function titleFromFilename(name) {
  let s = baseName(name).replace(/_/g, ' ');
  s = s.replace(/\s*\(\d+\)\s*$/, '');                 // "(1)" copy suffix
  const stripped = s.replace(/^\s*\d{1,3}\s*[-.)]\s*(?=\D)/, ''); // leading track number, not "10.000 Nights"
  if (stripped.trim()) s = stripped;
  s = s.replace(/\s+/g, ' ').trim();
  return s || 'Untitled';
}

// "Artist - Title" -> { artist, title }, or null when the text is not shaped like that.
export function splitArtistTitleText(text) {
  let s = String(text ?? '').replace(/_/g, ' ').replace(/\s*\(\d+\)\s*$/, '').replace(/^\s*\d{1,3}\s*[-.)]\s*(?=\D)/, '');
  const parts = s.split(/\s+[-\u2013\u2014]\s+/).map(p => p.replace(/\s+/g, ' ').trim());
  if (parts.length < 2 || !parts[0] || !parts[1]) return null;
  return { artist: parts[0], title: parts.slice(1).join(' - ') };
}
export const splitArtistTitle = fileName => splitArtistTitleText(baseName(fileName));

export const songKey = f => `${f.name}|${f.size}|${f.lastModified ?? 0}`;

export const normalize = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function searchSongs(songs, query) {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (!words.length) return songs;
  return songs.filter(s => {
    const hay = normalize(`${s.title} ${s.artist} ${s.album}`);
    return words.every(w => hay.includes(w));
  });
}

const cmp = (a, b) => normalize(a).localeCompare(normalize(b));

export function sortSongs(songs) {
  return [...songs].sort((a, b) => cmp(a.title, b.title) || cmp(a.artist, b.artist));
}

export function groupBy(songs, field) {
  const map = new Map();
  for (const s of songs) {
    const k = s[field] || 'Unknown';
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(s);
  }
  return [...map.entries()].sort((a, b) => cmp(a[0], b[0])).map(([name, list]) => ({
    name,
    songs: field === 'album'
      ? list.sort((a, b) => (a.track ?? 1e9) - (b.track ?? 1e9) || cmp(a.title, b.title))
      : list.sort((a, b) => cmp(a.album, b.album) || (a.track ?? 1e9) - (b.track ?? 1e9) || cmp(a.title, b.title)),
  }));
}

export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  return Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
}

export function formatBytes(n) {
  if (!Number.isFinite(n)) return '?';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0; while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return (i ? n.toFixed(1) : String(n)) + ' ' + units[i];
}

// Is a track from elsewhere (Spotify) the same recording as one of your own songs?
// Same title once "(feat. …)" and "- Remastered" tails are dropped, same first artist, about the same length.
const core = s => normalize(s).replace(/\s*[([].*$/, '').replace(/\s+-\s+.*$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const firstArtist = s => core(String(s ?? '').split(/,|&| feat| ft\.? | x /i)[0]);
export function sameSong(mine, other) {
  if (!mine || !other || !mine.duration || !other.duration || Math.abs(mine.duration - other.duration) > 4) return false;
  const t = core(mine.title);
  return !!t && t === core(other.title) && !!firstArtist(mine.artist) && firstArtist(mine.artist) === firstArtist(other.artist);
}
