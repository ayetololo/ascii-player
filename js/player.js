// Playback: one <audio> element fed from stored blobs, plus lock-screen controls.
// The next song is fetched from storage ahead of time, so that when a song ends
// the switch needs no waiting (important on a locked iPhone).
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';

export function createPlayer({ db, queue, audio }) {
  const subs = { track: [], time: [], playing: [] };
  const emit = (evt, v) => subs[evt].forEach(fn => { try { fn(v); } catch (e) { console.error(e); } });
  let song = null, url = null, coverUrl = null, token = 0, finished = false, fails = 0, primed = false;
  let ahead = null;                                   // { id, rec, url } for the song that comes next
  const priming = () => (audio.currentSrc || audio.src || '').startsWith('data:');

  function dropAhead() { if (ahead) { URL.revokeObjectURL(ahead.url); ahead = null; } }
  async function fetchSong(id) {
    const [blob, rec] = await Promise.all([db.getAudio(id), db.getSong(id)]);
    return blob && rec ? { id, rec, url: URL.createObjectURL(blob) } : null;
  }
  async function prepareAhead() {
    const id = queue.peekNext({ auto: true });
    if (id === null || (song && id === song.id)) return dropAhead();
    if (ahead && ahead.id === id) return;
    dropAhead();
    try {
      const got = await fetchSong(id);
      if (got && queue.peekNext({ auto: true }) === id && !ahead) ahead = got; else if (got) URL.revokeObjectURL(got.url);
    } catch { /* will be fetched when needed */ }
  }
  function clear() {
    token++;
    audio.pause(); audio.removeAttribute('src'); try { audio.load(); } catch {}
    if (url) { URL.revokeObjectURL(url); url = null; }
    dropAhead();
    song = null; emit('track', null); emit('time', { pos: 0, dur: 0 }); emit('playing', false);
  }
  function start(got, autoplay) {
    if (url) URL.revokeObjectURL(url);
    url = got.url; song = got.rec; finished = false;
    audio.src = url;
    const p = autoplay ? audio.play() : null;
    if (p && p.catch) p.catch(() => { /* blocked or interrupted: stays paused, ▶ starts it */ });
    emit('track', song);
    setMediaSession(song);
    prepareAhead();
  }
  async function load(id, autoplay) {
    const my = ++token;
    if (id === null || id === undefined) return clear();
    if (ahead && ahead.id === id) { const got = ahead; ahead = null; return start(got, autoplay); }
    let got = null;
    try { got = await fetchSong(id); } catch (e) { console.error(e); }
    if (my !== token) { if (got) URL.revokeObjectURL(got.url); return; }
    if (!got) { queue.remove(id); return load(queue.current(), autoplay); }
    start(got, autoplay);
  }
  async function setMediaSession(rec) {
    if (!('mediaSession' in navigator) || typeof MediaMetadata !== 'function') return;
    let artwork = [];
    try {
      const cover = rec.hasCover ? await db.getCover(rec.id) : null;
      if (coverUrl) { URL.revokeObjectURL(coverUrl); coverUrl = null; }
      if (cover) { coverUrl = URL.createObjectURL(cover); artwork = [{ src: coverUrl, sizes: '512x512', type: cover.type || 'image/jpeg' }]; }
    } catch {}
    if (!song || song.id !== rec.id) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: rec.title, artist: rec.artist, album: rec.album, artwork });
  }
  function position() {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    try { navigator.mediaSession.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: 1 }); } catch {}
  }

  const api = {
    on(evt, fn) { subs[evt].push(fn); },
    state: () => ({ song, playing: !!song && !priming() && !audio.paused && !audio.ended, pos: song && !priming() ? audio.currentTime || 0 : 0, dur: Number.isFinite(audio.duration) && !priming() ? audio.duration : (song ? song.duration : 0) }),
    // Call directly inside a tap, before anything asynchronous: lets the phone
    // know this audio element was started by the person.
    prime() {
      if (primed || song) { primed = true; return; }
      primed = true;
      try { audio.src = SILENCE; const p = audio.play(); if (p && p.catch) p.catch(() => {}); } catch {}
    },
    playIds(ids, startIndex = 0) { queue.set(ids, startIndex); fails = 0; dropAhead(); return load(queue.current(), true); },
    async toggle() {
      if (!song || finished) {
        const st = queue.state();
        if (!st.ids.length) return false;
        if (queue.current() === null) queue.set(st.ids, 0);
        fails = 0;
        await load(queue.current(), true);
        return true;
      }
      if (audio.paused) { try { await audio.play(); } catch {} } else audio.pause();
      return true;
    },
    next() { const id = queue.next(); if (id !== null) return load(id, true); },
    prev() {
      if (audio.currentTime > 3) { audio.currentTime = 0; return; }
      const id = queue.prev(); if (id !== null) return load(id, true);
    },
    seek(sec) { if (song && Number.isFinite(sec)) { finished = false; audio.currentTime = Math.max(0, Math.min(sec, audio.duration || sec)); position(); } },
    // Call after a song was deleted from the library or removed from the queue.
    removeSong(id) {
      const wasCurrent = song && song.id === id, wasPlaying = api.state().playing;
      queue.remove(id);
      if (ahead && ahead.id === id) dropAhead();
      if (wasCurrent) return load(queue.current(), wasPlaying);
      prepareAhead();
    },
    refresh(rec) { if (song && rec && song.id === rec.id) { song = rec; emit('track', song); setMediaSession(rec); } },
    queueChanged() { prepareAhead(); },
  };

  audio.addEventListener('timeupdate', () => {
    if (priming()) return;
    if (audio.currentTime > 0) fails = 0;               // it really plays
    emit('time', { pos: audio.currentTime, dur: api.state().dur });
  });
  audio.addEventListener('loadedmetadata', () => {
    if (priming() || !song) return;
    emit('time', { pos: audio.currentTime, dur: api.state().dur }); position();
    // Length was unknown at import time: remember it now.
    if (!song.duration && Number.isFinite(audio.duration) && audio.duration > 0) {
      const id = song.id, duration = audio.duration;
      song.duration = duration;
      db.updateSong(id, { duration }).catch(() => {});
    }
  });
  audio.addEventListener('play', () => { if (!priming()) { emit('playing', true); position(); } });
  audio.addEventListener('pause', () => { if (!priming()) { emit('playing', false); position(); } });
  audio.addEventListener('ended', () => {
    if (priming()) return;
    const id = queue.next({ auto: true });
    if (id === null) { finished = true; emit('playing', false); return; }
    load(id, true);
  });
  audio.addEventListener('error', () => {
    if (priming() || !song) return;
    // A stored file that will not play: skip it, but never loop forever.
    if (++fails >= Math.max(1, queue.state().ids.length)) return clear();
    const id = queue.next({ auto: false });
    if (id === null) clear(); else load(id, true);
  });
  if ('mediaSession' in navigator) {
    const set = (name, fn) => { try { navigator.mediaSession.setActionHandler(name, fn); } catch {} };
    set('play', () => api.toggle()); set('pause', () => audio.pause());
    set('previoustrack', () => api.prev()); set('nexttrack', () => api.next());
    set('seekto', d => api.seek(d.seekTime));
  }
  return api;
}
