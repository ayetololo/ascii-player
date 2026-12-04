// Plays Spotify tracks. First choice: inside this app, through Spotify's own
// in-browser player. If the browser cannot do that, it remote-controls a
// Spotify app that is open on this or another device.
import { covers } from './spotify.js';
const SDK_URL = 'https://sdk.scdn.co/spotify-player.js';

export function createSpotifyPlayback({ spotify }) {
  const subs = { track: [], time: [], playing: [], note: [] };
  const emit = (evt, v) => subs[evt].forEach(fn => { try { fn(v); } catch (e) { console.error(e); } });
  let sdk = null, here = null, loading = null;          // in-app player and its device id
  let mode = null, remote = null;                       // 'here' | 'remote', and the remote device
  let list = [], cur = null, playing = false, pos = 0, dur = 0, stamp = 0, ticker = 0, poller = 0;

  const livePos = () => (playing ? Math.min(dur || Infinity, pos + (performance.now() - stamp) / 1000) : pos);
  function update(track, isPlaying, position, duration) {
    const changed = (track ? track.id : null) !== (cur ? cur.id : null);
    cur = track; pos = position; dur = duration; stamp = performance.now();
    if (changed) emit('track', cur);
    if (isPlaying !== playing || changed) { playing = isPlaying; emit('playing', playing); }
    emit('time', { pos, dur });
    clearInterval(ticker);
    if (playing) ticker = setInterval(() => emit('time', { pos: livePos(), dur }), 250);
  }
  const known = uri => list.find(t => t.uri === uri);
  const fromSdk = t => t && (known(t.uri) || known(t.linked_from && t.linked_from.uri) || {
    id: 'sp:' + (t.id || t.uri), uri: t.uri, title: t.name, artist: (t.artists || []).map(a => a.name).join(', '), album: (t.album && t.album.name) || '',
    duration: 0, url: t.id ? 'https://open.spotify.com/track/' + t.id : '', spotify: true,
    ...covers(t.album && t.album.images && [...t.album.images].sort((a, b) => (b.height || 0) - (a.height || 0))) });
  function onSdkState(st) {
    if (mode !== 'here') return;
    if (!st) return update(cur, false, pos, dur);        // playback moved to another device
    update(fromSdk(st.track_window && st.track_window.current_track) || cur, !st.paused, (st.position || 0) / 1000, (st.duration || 0) / 1000);
  }
  // Loads Spotify's in-browser player once. Resolves to null where it is not available.
  function loadSdk() {
    if (loading) return loading;
    loading = new Promise(resolve => {
      let settled = false;
      const done = v => { if (!settled) { settled = true; clearTimeout(timer); resolve(v); } };
      const timer = setTimeout(() => done(null), 9000);
      window.onSpotifyWebPlaybackSDKReady = () => {
        try {
          const p = new window.Spotify.Player({ name: 'ASCII Player', getOAuthToken: cb => { spotify.token().then(cb).catch(() => {}); }, volume: 1 });
          sdk = p;
          p.addListener('ready', ({ device_id }) => { here = device_id; done(p); });
          p.addListener('not_ready', () => { here = null; });
          p.addListener('player_state_changed', onSdkState);
          for (const kind of ['initialization_error', 'authentication_error', 'account_error']) p.addListener(kind, ({ message }) => { console.warn(kind, message); here = null; done(null); });
          p.addListener('playback_error', ({ message }) => emit('note', 'Spotify could not play that: ' + message));
          p.addListener('autoplay_failed', () => emit('note', 'Tap play once more to start the sound.'));
          Promise.resolve(p.connect()).then(ok => { if (ok === false) done(null); });
        } catch (e) { console.warn(e); done(null); }
      };
      const el = document.createElement('script');
      el.src = SDK_URL; el.onerror = () => done(null);
      document.head.append(el);
    });
    return loading;
  }
  function poll() {
    clearInterval(poller);
    poller = setInterval(async () => {
      if (mode !== 'remote' || document.hidden) return;
      try {
        const asked = performance.now(), st = await spotify.playback();
        if (mode !== 'remote') return;
        if (!st || !st.item) return update(cur, false, pos, dur);
        // The answer was on its way for a moment: add half of that. While the same song keeps playing, small
        // differences are eased in rather than jumped to, so art that follows the beat stays steady.
        const track = fromSdk(st.item) || cur, fresh = (st.progress_ms || 0) / 1000 + (st.is_playing ? (performance.now() - asked) / 2000 : 0);
        const drift = fresh - livePos(), steady = playing && st.is_playing && cur && track && track.id === cur.id && Math.abs(drift) < 0.6;
        update(track, !!st.is_playing, steady ? livePos() + drift * 0.35 : fresh, (st.item.duration_ms || 0) / 1000);
      } catch { /* a missed check is fine */ }
    }, 2500);
  }

  const api = {
    on(evt, fn) { subs[evt].push(fn); },
    state: () => ({ song: cur, playing, pos: livePos(), dur }),
    mode: () => mode,
    // Start fetching the in-browser player early, so the first tap can start sound.
    warm() { loadSdk(); },
    // Call directly inside a tap: phones only let a page start sound from a tap.
    activate() { try { if (sdk && sdk.activateElement) sdk.activateElement(); } catch { /* not needed here */ } },
    async playTracks(tracks, index = 0) {
      api.activate();
      list = tracks;
      const uris = tracks.map(t => t.uri), first = tracks[index];
      await loadSdk();
      if (here) {
        mode = 'here'; clearInterval(poller);
        update(first, false, 0, first.duration);
        await spotify.play(here, uris, index);
      } else {
        const all = (await spotify.devices()).filter(d => !d.is_restricted);
        const target = all.find(d => d.is_active) || all[0];
        if (!target) throw new Error('This browser cannot play Spotify by itself, and no open Spotify app was found. Open the Spotify app, play anything for a second, then try again.');
        mode = 'remote'; remote = target;
        update(first, false, 0, first.duration);
        await spotify.play(target.id, uris, index);
        update(first, true, 0, first.duration);
        emit('note', 'Playing in the Spotify app on ' + target.name);
        poll();
      }
    },
    async toggle() {
      if (!cur) return;
      if (mode === 'here') { api.activate(); return sdk.togglePlay(); }
      if (playing) { await spotify.pause(); update(cur, false, livePos(), dur); } else { await spotify.play(remote.id); update(cur, true, pos, dur); }
    },
    async next() { if (mode === 'here') return sdk.nextTrack(); if (mode === 'remote') return spotify.next(); },
    async prev() { if (mode === 'here') return sdk.previousTrack(); if (mode === 'remote') return spotify.previous(); },
    async seek(sec) {
      if (!cur) return;
      update(cur, playing, sec, dur);
      if (mode === 'here') return sdk.seek(Math.round(sec * 1000));
      return spotify.seek(sec * 1000);
    },
    // Another source took over (a song from the device's own library).
    async stop() {
      const was = mode, wasPlaying = playing;
      clearInterval(poller); clearInterval(ticker);
      mode = null; cur = null; playing = false; pos = 0; dur = 0;
      try { if (was === 'here' && sdk) await sdk.pause(); else if (was === 'remote' && wasPlaying) await spotify.pause(); } catch { /* already quiet */ }
    },
  };
  return api;
}
