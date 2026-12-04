// The real beat of a Spotify song. Spotify gives this app no sound and no measurements, but two open
// music databases can: MusicBrainz finds the recording, AcousticBrainz holds what volunteers measured
// from their own copies (every beat's time, the tempo, how the loudness is spread over the pitches).
// It covers many songs released before 2022, not all. Only the song's code or title and artist are sent.
import { synthLevels } from './synth.js';
const MB = 'https://musicbrainz.org/ws/2/recording', AB = 'https://acousticbrainz.org/api/v1';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const AHEAD = 64;                                               // the count starts above zero so the lead-in has room

// What the art needs from one AcousticBrainz measurement, or null when it has no usable beats.
export function beatInfo(doc) {
  const r = doc && doc.rhythm, beats = r && Array.isArray(r.beats_position) ? r.beats_position.filter(Number.isFinite) : [];
  if (beats.length < 16) return null;
  for (let i = 1; i < beats.length; i++) if (beats[i] <= beats[i - 1]) return null;
  const bark = doc.lowlevel && doc.lowlevel.barkbands && doc.lowlevel.barkbands.mean;
  let tilt = null;
  if (Array.isArray(bark) && bark.length >= 8) {
    const db = bark.map(v => 10 * Math.log10(Math.max(1e-9, v))), top = Math.max(...db);
    tilt = Array.from({ length: 24 }, (_, b) => Math.round(clamp(1 + (db[Math.round(b / 23 * (db.length - 1))] - top) / 45, 0.45, 1) * 100) / 100);
  }
  const loud = r.beats_loudness && r.beats_loudness.mean;
  return { beats: beats.map(x => Math.round(x * 1000) / 1000), bpm: Math.round((r.bpm || 0) * 10) / 10, tilt, kick: Math.round(clamp(0.8 + (loud || 0.04) * 5, 0.8, 1.2) * 100) / 100 };
}

// seconds -> beats counted so far (whole numbers fall exactly on the song's beats)
export function beatClock(beats) {
  const n = beats.length, gap = (beats[n - 1] - beats[0]) / (n - 1);
  return t => {
    if (t <= beats[0]) return Math.max(0, AHEAD + (t - beats[0]) / gap);
    if (t >= beats[n - 1]) return AHEAD + n - 1 + (t - beats[n - 1]) / gap;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (beats[mid] <= t) lo = mid; else hi = mid; }
    return AHEAD + lo + (t - beats[lo]) / (beats[hi] - beats[lo]);
  };
}

// Levels for the art at time t: the music-like pattern, but its drum lands on the song's real beats.
export function beatLevels(info, seed, t, out) {
  if (!info.real) info.real = { clock: beatClock(info.beats), tilt: info.tilt, kick: info.kick };
  synthLevels(seed, t, out, info.real);
  const early = info.beats[0] - t;                              // before the first beat: the song is only starting
  if (early > 0) { const g = Math.max(0.2, 1 - early / 3); for (let i = 0; i < out.length; i++) out[i] *= g; }
  return out;
}

const core = s => String(s || '').replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/\s+-\s+.*$/, '').replace(/["\\]/g, '').trim();

// Looks a song up: { title, artist, duration (seconds), isrc }. Resolves to beatInfo or null.
export async function findBeats(song, { fetchFn = (...a) => fetch(...a), wait = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const getJson = async url => {
    for (let i = 0; i < 2; i++) {
      const res = await fetchFn(url);
      if (res.ok) return res.json();
      if (res.status !== 503 && res.status !== 429) return null;
      await wait(1500);                                         // the database was busy: once more
    }
    throw new Error('the music database is busy');              // not an answer: the caller may try again later
  };
  const dur = song.duration || 0, near = len => !dur || !len || Math.abs(len - dur) <= 3;
  const title = core(song.title), artist = core(String(song.artist || '').split(',')[0]);
  const queries = [];
  if (song.isrc) queries.push('isrc:' + String(song.isrc).replace(/[^A-Za-z0-9]/g, ''));
  // the same recording has the same length: only versions within 3 seconds are asked for
  if (title && artist && dur) queries.push(`recording:"${title}" AND artist:"${artist}" AND dur:[${Math.round((dur - 3) * 1000)} TO ${Math.round((dur + 3) * 1000)}]`);
  for (const q of queries) {
    const found = await getJson(`${MB}?query=${encodeURIComponent(q)}&fmt=json&limit=25`);
    const ids = ((found && found.recordings) || []).filter(x => x && x.id && (q.startsWith('isrc:') || ((x.score || 0) >= 90 && x.length && near(x.length / 1000)))).map(x => x.id).slice(0, 25);
    if (!ids.length) continue;
    const brief = await getJson(`${AB}/low-level?recording_ids=${ids.join(';')}&features=${encodeURIComponent('metadata.audio_properties.length;rhythm.bpm')}`);
    let best = null, off = Infinity;
    for (const [id, versions] of Object.entries(brief || {})) {
      if (id === 'mbid_mapping') continue;
      const first = versions && versions['0'], p = first && first.metadata && first.metadata.audio_properties, len = p && p.length;
      if (!first || !near(len)) continue;
      const d = dur && len ? Math.abs(len - dur) : 1;
      if (d < off) { off = d; best = id; }
    }
    if (!best) continue;
    const info = beatInfo(await getJson(`${AB}/${encodeURIComponent(best)}/low-level`));
    if (info) return info;
  }
  return null;
}
