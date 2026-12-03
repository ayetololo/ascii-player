// Playback: one <audio> element fed from stored blobs, plus lock-screen controls.
export function createPlayer({ db, queue, audio }) {
  const subs = { track: [], time: [], playing: [] };
  const emit = (evt, v) => subs[evt].forEach(fn => { try { fn(v); } catch (e) { console.error(e); } });
  let song = null, url = null, coverUrl = null, token = 0, finished = false, fails = 0;

  function clear() {
    audio.pause(); audio.removeAttribute('src'); try { audio.load(); } catch {}
    if (url) { URL.revokeObjectURL(url); url = null; }
    song = null; emit('track', null); emit('time', { pos: 0, dur: 0 }); emit('playing', false);
  }
  async function load(id, autoplay) {
    const my = ++token;
    finished = false;
    if (id === null || id === undefined) return clear();
    const [blob, rec] = await Promise.all([db.getAudio(id), db.getSong(id)]);
    if (my !== token) return;
    if (!blob || !rec) { queue.remove(id); return load(queue.current(), autoplay); }
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    song = rec;
    audio.src = url;
    emit('track', song);
    setMediaSession(rec);
    if (autoplay) { try { await audio.play(); } catch { /* blocked or interrupted: stays paused */ } }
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
    state: () => ({ song, playing: !audio.paused && !audio.ended && !!song, pos: audio.currentTime || 0, dur: Number.isFinite(audio.duration) ? audio.duration : (song ? song.duration : 0) }),
    playIds(ids, startIndex = 0) { queue.set(ids, startIndex); fails = 0; return load(queue.current(), true); },
    async toggle() {
      if (!song || finished) {
        const st = queue.state();
        if (!st.ids.length) return false;
        if (queue.current() === null) queue.set(st.ids, 0);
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
    seek(sec) { if (song && Number.isFinite(sec)) { audio.currentTime = Math.max(0, Math.min(sec, audio.duration || sec)); position(); } },
    // Call after a song was deleted from the library.
    removeSong(id) {
      const wasCurrent = song && song.id === id, wasPlaying = api.state().playing;
      queue.remove(id);
      if (wasCurrent) return load(queue.current(), wasPlaying);
    },
    refresh(rec) { if (song && rec && song.id === rec.id) { song = rec; emit('track', song); setMediaSession(rec); } },
  };

  audio.addEventListener('timeupdate', () => emit('time', { pos: audio.currentTime, dur: api.state().dur }));
  audio.addEventListener('loadedmetadata', () => { emit('time', { pos: audio.currentTime, dur: api.state().dur }); position(); });
  audio.addEventListener('play', () => { fails = 0; emit('playing', true); position(); });
  audio.addEventListener('pause', () => { emit('playing', false); position(); });
  audio.addEventListener('ended', () => {
    const id = queue.next({ auto: true });
    if (id === null) { finished = true; emit('playing', false); return; }
    load(id, true);
  });
  audio.addEventListener('error', () => {
    if (!song) return;
    // A stored file that will not play: skip it, but never loop forever.
    if (++fails > queue.state().ids.length) return clear();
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
