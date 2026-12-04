// Wires storage, player, visuals and the two screens together.
import * as db from './db.js';
import { importFiles } from './importer.js';
import { createQueue } from './queue.js';
import { createPlayer } from './player.js';
import { createLevels, createMicLevels, isIOS } from './levels.js';
import { analyzeBlob, MAX_ANALYZE_SECONDS } from './analyze.js';
import { levelsAt } from './spectrum.js';
import { synthLevels } from './synth.js';
import { lyricsFor } from './lyrics.js';
import { exportBackup, importBackup } from './backup.js';
import { sortSongs, splitArtistTitleText, sameSong } from './meta.js';
import { envFromAnalysis } from './spanalysis.js';
import { findBeats, beatLevels } from './beats.js';
import { createEngine } from './visuals-engine.js';
import rose from './visuals-rose.js';
import signal from './visuals-signal.js';
import signal2 from './visuals-signal2.js';
import horizon from './visuals-horizon.js';
import pulsar from './visuals-pulsar.js';
import flame from './visuals-flame.js';
import heart from './visuals-heart.js';
import rain from './visuals-rain.js';
import voidMode from './visuals-void.js';
import cover, { COVER_SHARE } from './visuals-cover.js';
import { createArtUi } from './ui-art.js';
import { createLibraryUi } from './ui-library.js';
import { createLyricsView } from './ui-lyricsview.js';
import { createSpotify } from './spotify.js';
import { createSpotifyPlayback } from './spotifyplayer.js';
import { createSpotifyView } from './ui-spotifyview.js';
import { createTrackList } from './splists.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const audio = $('audio');
const queue = createQueue();
const player = createPlayer({ db, queue, audio });
const engine = createEngine($('cv'), [rose, signal, signal2, horizon, pulsar, flame, heart, rain, voidMode, cover]);
const levels = createLevels(audio), mic = createMicLevels();

const spotify = createSpotify({ kv: { get: db.kvGet, set: db.kvSet }, redirectUri: new URL('./', location.href).href.split(/[?#]/)[0] });
const spotifyPlay = createSpotifyPlayback({ spotify });

// What is playing comes from one of two sources: songs stored on this device, or Spotify.
// The screens listen to this "deck", which passes on whichever source is in use.
const deck = (() => {
  const subs = { track: [], time: [], playing: [] };
  const emit = (evt, v) => subs[evt].forEach(fn => { try { fn(v); } catch (e) { console.error(e); } });
  let source = 'device';
  for (const evt of ['track', 'time', 'playing']) {
    player.on(evt, v => {
      if (source === 'spotify') {
        if (evt !== 'playing' || !v) return;                    // a stored song started: Spotify steps aside
        source = 'device'; spotifyPlay.stop();
        emit('track', player.state().song);
      }
      emit(evt, v);
    });
    spotifyPlay.on(evt, v => { if (source === 'spotify') emit(evt, v); });
  }
  const now = () => (source === 'spotify' ? spotifyPlay : player);
  return {
    on(evt, fn) { subs[evt].push(fn); },
    source: () => source,
    useSpotify() { if (source !== 'spotify') { audio.pause(); source = 'spotify'; } },
    state: () => now().state(),
    seek: sec => now().seek(sec),
  };
})();

const app = window.__app = { db, queue, player, engine, spotify, deck, ready: false, lastReport: null, offlineReady: false };

let noteTimer = 0;
function note(text) { const el = $('note'); el.textContent = text; el.hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { el.hidden = true; }, 7000); }
$('note').onclick = () => { $('note').hidden = true; };
spotifyPlay.on('note', note);

// ----- likes -----
// Own songs: a list of song ids (kv 'liked'). Spotify songs: the tracks themselves, kept on this device only
// (kv 'spLiked', newest first). The Spotify songs played lately are kept the same way (kv 'spRecent', 30 at most).
const spKv = { get: db.kvGet, set: db.kvSet };
const spLiked = createTrackList({ kv: spKv, key: 'spLiked', max: 2000 }), spRecent = createTrackList({ kv: spKv, key: 'spRecent', max: 30 });
const nowId = () => { const s = deck.state().song; return s ? s.id : null; };
async function paintLike(pop = false) { const s = deck.state().song; art.setLiked(!!s && (s.spotify ? spLiked.has(s.id) : (await db.kvGet('liked', [])).includes(s.id)), pop); }
async function toggleLike() {
  const s = deck.state().song; if (!s) return;
  if (s.spotify) await spLiked.toggle(s);
  else {
    const liked = await db.kvGet('liked', []);
    await db.kvSet('liked', liked.includes(s.id) ? liked.filter(x => x !== s.id) : [...liked, s.id]);
  }
  await paintLike(true);
  if (!lib.hidden) await (s.spotify ? library.render() : library.reload());
}
const art = createArtUi({ engine, player: deck, onMode: m => { db.kvSet('mode', m); paintCover(); }, onLike: toggleLike });

// ----- lyrics: looked up once per song, also quietly when a song starts, then kept for offline -----
const lyricJobs = new Map();
function loadLyrics(song, again = false) {
  if (!again && lyricJobs.has(song.id)) return lyricJobs.get(song.id);
  if (again) song.lyricsMiss = 0;
  // Spotify tracks are not in the library, so a miss cannot be written onto a stored song.
  const store = song.spotify ? { ...db, updateSong: async () => {} } : db;
  const job = (async () => lyricsFor(song, { db: store, online: navigator.onLine, enabled: await db.kvGet('lyricsOnline', true) }))();
  lyricJobs.set(song.id, job);
  job.catch(() => {}).then(() => { if (lyricJobs.get(song.id) === job) lyricJobs.delete(song.id); });
  return job;
}
const lyricsView = createLyricsView({ player: deck, load: loadLyrics });

function playSongs(ids, index = 0) { levels?.ensure(); player.prime(); return player.playIds(ids, index); }
app.playSongs = playSongs;
const library = createLibraryUi({
  db, queue, player, spotifyOn: () => spotify.connected(), spLiked, currentId: nowId,
  actions: {
    spotifyShown: () => spotifyView.shown(),
    spotifyPlay: (tracks, index) => playSpotify(tracks, index),
    play: playSongs,
    playList(ids, shuffle) {
      queue.setShuffle(shuffle); db.kvSet('shuffle', shuffle);
      return playSongs(ids, shuffle ? Math.floor(Math.random() * ids.length) : 0);
    },
    likesChanged: () => paintLike(),
    spotifyQuery: text => spotifyView.query(text),
    async deleteSong(id) { await db.deleteSong(id); await player.removeSong(id); await refreshEmpty(); },
    // Lyrics that were looked up online belonged to the old title/artist.
    async songEdited(id) {
      const l = await db.getLyrics(id); if (l && l.source === 'lrclib') await db.deleteLyrics(id);
      const s = player.state().song;
      if (s && s.id === id) loadLyrics(s, true).catch(() => {});      // look again under the new name
      lyricsView.refresh();
    },
  },
});

// ----- screens -----
const lib = $('library'), settings = $('settings');
async function showLibrary(on) {
  lib.hidden = !on; settings.hidden = true;
  if (on) { lyricsView.close(); engine.stop(); await library.reload(); } else { library.closeSheet(); engine.start(); }
}
$('openSettings').onclick = () => { settings.hidden = false; };
$('closeSettings').onclick = () => { settings.hidden = true; };
$('openLibrary').onclick = () => { $('importReport').hidden = true; showLibrary(true); };
$('closeLibrary').onclick = () => showLibrary(false);
$('openLyrics').onclick = async () => {
  if (lyricsView.isOpen()) return lyricsView.close();
  if (!lib.hidden) await showLibrary(false);
  lyricsView.open();
};
$('closeLyrics').onclick = () => lyricsView.close();

async function refreshEmpty() { $('empty').hidden = !!deck.state().song || (await db.allSongs()).length > 0; }

// ----- install as an app (Chrome and Edge on a computer say when that is possible) -----
// Shown only while running in a browser tab. If the browser offers to install, the button does it;
// otherwise it explains the steps.
let installOffer = null;
const installed = () => navigator.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);
$('installApp').hidden = $('installRow').hidden = installed();
if (!isIOS()) $('helpPhone').before($('helpPc'));              // show the steps for this device first
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installOffer = e; });
window.addEventListener('appinstalled', () => { installOffer = null; $('installApp').hidden = $('installRow').hidden = true; });
$('installApp').onclick = async () => {
  const offer = installOffer;
  if (!offer) { $('installHelp').hidden = false; return; }
  installOffer = null;
  try { await offer.prompt(); const choice = await offer.userChoice; if (choice && choice.outcome === 'accepted') $('installApp').hidden = $('installRow').hidden = true; }
  catch { /* closed without choosing */ }
};
$('installApp2').onclick = () => $('installApp').onclick();
$('closeInstall').onclick = () => { $('installHelp').hidden = true; };
// Pages opened inside another app (a chat or social app) cannot be installed from there: say so and offer the link.
const ua = navigator.userAgent;
$('inAppWarn').hidden = !(isIOS() && (!/Safari\//.test(ua) || /(FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|Snapchat|GSA\/)/.test(ua)));
$('copyLink').onclick = async () => {
  const link = location.href.split(/[?#]/)[0];
  try { await navigator.clipboard.writeText(link); $('copyLink').textContent = 'COPIED'; }
  catch { $('copyLink').textContent = link; }
  setTimeout(() => { $('copyLink').textContent = 'COPY LINK'; }, 4000);
};

// ----- spotify -----
// Every Spotify list (search results, an album, RECENT, liked songs) starts playing through here.
async function playSpotify(tracks, index) {
  if (!spotify.connected()) return note('Connect Spotify under SETTINGS to play this song.');
  if (navigator.onLine === false) return note('No internet. Spotify only works online.');
  spotifyPlay.activate();                                         // inside the tap, so a phone allows the sound
  deck.useSpotify();
  // a very long list is handed to Spotify from the tapped song on, 100 songs at most
  const long = tracks.length > 100, list = long ? tracks.slice(index, index + 100) : tracks.slice();
  try { await spotifyPlay.playTracks(list, long ? 0 : index); }
  catch (e) { note(e.reason === 'PREMIUM_REQUIRED' ? 'Spotify only lets Premium accounts play from other apps.' : 'Spotify: ' + e.message); }
}
const spotifyView = createSpotifyView({
  spotify, box: $('spList'), currentId: nowId, likes: spLiked, recent: spRecent, onPlay: playSpotify, onLike: () => paintLike(), note,
});
deck.on('track', () => { if (lib.hidden) return; if (!$('spList').hidden) spotifyView.render(); else library.render(); });
// Spotify songs played from this app are remembered for the RECENT list.
deck.on('track', song => { if (song && song.spotify) spRecent.add(song).catch(e => console.warn(e)); });
function paintSpotify() {
  const on = spotify.connected(), st = $('spStatus');
  $('spConnect').textContent = on ? 'DISCONNECT' : 'CONNECT';
  $('spClientId').hidden = on;
  if (!on) $('spClientId').value = spotify.clientId();
  st.textContent = on ? 'Connected' + (spotify.userName() ? ' as ' + spotify.userName() : '') + '. Open LIBRARY to search it.' : 'Not connected. Online only, needs Premium.';
  st.classList.toggle('ok', on);
  if (on) spotifyPlay.warm();
  library.render(); paintArtNote();
}
$('spRedirect').textContent = new URL('./', location.href).href.split(/[?#]/)[0];
$('spHow').onclick = () => { $('spotifyHelp').hidden = false; };
$('closeSpotifyHelp').onclick = () => { $('spotifyHelp').hidden = true; };
$('spConnect').onclick = async () => {
  if (spotify.connected()) { if (deck.source() === 'spotify') await spotifyPlay.stop(); await spotify.disconnect(); return paintSpotify(); }
  const id = $('spClientId').value.trim();
  if (!/^[0-9a-f]{32}$/i.test(id)) { $('spotifyHelp').hidden = false; return note(id ? 'That does not look like a Client ID. It is 32 letters and numbers.' : 'Paste your Client ID first. The steps are shown here.'); }
  if (!navigator.onLine) return note('No internet. Connecting to Spotify needs it.');
  location.href = await spotify.beginLogin(id);
};
// Spotify sends the person back here with a one-time code in the address.
async function finishSpotifyLogin() {
  await spotify.init();
  await Promise.all([spLiked.load(), spRecent.load()]);
  const query = new URLSearchParams(location.search);
  if (query.has('code') || query.has('error')) {
    history.replaceState(null, '', location.pathname);
    try { if (await spotify.finishLogin(query)) { const me = await spotify.whoAmI(); note(me.premium ? 'Spotify is connected. Find it under LIBRARY → SPOTIFY.' : 'Connected, but this Spotify account is not Premium, so playing will not work.'); } }
    catch (e) { note(e.message); }
  }
  paintSpotify();
}

// ----- transport -----
$('play').onclick = async () => {
  if (deck.source() === 'spotify' && spotifyPlay.state().song) { spotifyPlay.activate(); return spotifyPlay.toggle().catch(e => note('Spotify: ' + e.message)); }
  levels?.ensure(); player.prime();
  if (await player.toggle()) return;
  const all = sortSongs(await db.allSongs());
  if (all.length) playSongs(all.map(s => s.id), 0);
};
const viaSpotify = () => deck.source() === 'spotify' && spotifyPlay.state().song;
$('next').onclick = () => (viaSpotify() ? spotifyPlay.next().catch(e => note('Spotify: ' + e.message)) : player.next());
$('prev').onclick = () => (viaSpotify() ? spotifyPlay.prev().catch(e => note('Spotify: ' + e.message)) : player.prev());
document.addEventListener('keydown', e => {
  if (e.key === ' ' && !/^(INPUT|BUTTON|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); $('play').click(); }
});
let shownId = null;
deck.on('track', async song => {
  paintLike(); refreshEmpty();
  const id = song ? song.id : null;
  if (id === shownId) return;                                   // the same song, only renamed
  shownId = id;
  prepareEnvelope(song && !song.spotify ? song : null);
  if (song && song.spotify) prepareSpotifyEnvelope(song);
  if (song) loadLyrics(song).catch(() => {});
  paintCover();
  const blob = song && song.hasCover ? await db.getCover(song.id) : null;
  if (id !== shownId) return;
  if (song && song.spotify) loadSpotifyCover(song); else engine.setCover(blob);
  // the small picture next to the title
  const thumb = $('npCover');
  if (thumbUrl) { URL.revokeObjectURL(thumbUrl); thumbUrl = null; }
  const src = song && song.spotify ? (song.thumb || song.cover || '') : blob ? (thumbUrl = URL.createObjectURL(blob)) : '';
  thumb.hidden = !src;
  if (src) thumb.src = src; else thumb.removeAttribute('src');
});
// COVER mode shows a Spotify cover as characters (a setting; the picture is read from Spotify's picture server)
// or as the real picture laid over the middle of the art. Either way the song links to Spotify.
let thumbUrl = null, asciiCovers = true, asciiCoverId = null, coverBusyId = null;   // asciiCoverId: the song whose cover is ready as characters
const bigCover = $('bigCover');
async function loadSpotifyCover(song) {
  asciiCoverId = null; coverBusyId = asciiCovers && song.cover ? song.id : null;
  let blob = null;
  if (asciiCovers && song.cover) { try { const r = await fetch(song.cover); if (r.ok) blob = await r.blob(); } catch { /* offline, or the picture may not be read: the real picture is shown */ } }
  if (song.id !== shownId) return;
  if (await engine.setCover(blob) && song.id === shownId) asciiCoverId = song.id;
  if (coverBusyId === song.id) coverBusyId = null;
  paintCover();
}
app.coverAs = () => (asciiCoverId ? 'ascii' : 'picture');
function paintCoverSetting() { $('coverBtn').textContent = asciiCovers ? 'ASCII' : 'PICTURE'; $('coverBtn').setAttribute('aria-pressed', String(asciiCovers)); }
$('coverBtn').onclick = async () => {
  asciiCovers = !asciiCovers; await db.kvSet('coverAscii', asciiCovers); paintCoverSetting();
  const s = deck.state().song;
  if (s && s.spotify) loadSpotifyCover(s);
};
function paintCover() {
  const s = deck.state().song, on = !!(s && s.spotify && s.cover) && engine.mode() === 'cover' && asciiCoverId !== s.id && coverBusyId !== s.id;
  bigCover.hidden = !on;
  engine.setFrame(on ? COVER_SHARE : 0);
  if (!on) return;
  const img = bigCover.firstElementChild, r = $('stage').getBoundingClientRect();
  bigCover.style.width = bigCover.style.height = Math.round(Math.min(r.width, r.height) * COVER_SHARE) + 'px';
  if (s.url) bigCover.href = s.url; else bigCover.removeAttribute('href');
  if (img.getAttribute('src') !== s.cover) img.src = s.cover;
}
bigCover.firstElementChild.onerror = () => { bigCover.hidden = true; engine.setFrame(0); };
$('npCover').onerror = () => { $('npCover').hidden = true; };
window.addEventListener('resize', paintCover);

// ----- the visuals follow the real music -----
// Each song is measured once (a table of loudness per pitch range over time) and the table is kept.
let env = null, beat = null, envJob = 0, measure = true;
const lvOut = new Float32Array(24);
// Spotify gives this app no access to its sound. For a Spotify song the art uses, in this order: the
// microphone (if switched on, computers only), the measurement of the same song among your own files,
// Spotify's own measurement (only if Spotify allows this app to have it), the song's real beat times from
// an open music database (js/beats.js), or else a music-like pattern.
engine.setLevels(app.visualLevels = () => {
  const st = deck.state();
  if (!st.playing || !st.song) return null;
  if (deck.source() === 'spotify') return (mic.on() && mic.get()) || (env ? levelsAt(env, st.pos, lvOut) : beat ? beatLevels(beat, st.song.id, st.pos, lvOut) : synthLevels(st.song.id, st.pos, lvOut));
  if (env) return levelsAt(env, st.pos, lvOut);
  return (levels && levels.get()) || synthLevels(st.song.id, st.pos, lvOut);
});
let spotifyData = 'unknown';                                    // does Spotify hand this app its sound measurements? 'yes' | 'no'
async function prepareSpotifyEnvelope(song) {
  const my = envJob;                                            // prepareEnvelope(null) has just started a new round
  try {
    const mine = (await db.allSongs()).find(s => sameSong(s, song));
    const kept = mine ? await db.getEnv(mine.id) : null;
    if (my !== envJob) return;
    if (kept) { env = kept; app.artSource = 'own file'; return paintArtNote(); }
    if (spotifyData !== 'no' && navigator.onLine) {
      try {
        const made = envFromAnalysis(await spotify.analysis(song.id.replace(/^sp:/, '')));
        spotifyData = 'yes';
        if (my === envJob && made) { env = made; app.artSource = 'spotify data'; return paintArtNote(); }
      } catch (e) { if (e.status === 403 || e.status === 401) spotifyData = 'no'; }
    }
    const found = info => { if (info && my === envJob) { beat = info; app.artSource = 'real beat'; paintArtNote(); } return !!info; };
    const info = await beatsFor(song).catch(() => undefined);
    if (my !== envJob || found(info)) return;
    app.artSource = 'pattern'; paintArtNote();
    // no answer (the database was busy, or the connection dropped): once more a little later
    if (info === undefined) setTimeout(() => { if (my === envJob) beatsFor(song).then(found).catch(() => {}); }, 8000);
  } catch (e) { console.warn(e); }
}
// The real beat times of a Spotify song, looked up once and kept (also when nothing was found).
async function beatsFor(song) {
  const kept = await db.kvGet('spBeats', {});
  if (song.id in kept) return kept[song.id] || null;
  if (!navigator.onLine) return null;
  const isrc = song.isrc || (spotify.track ? ((await spotify.track(song.id.replace(/^sp:/, '')).catch(() => null)) || {}).isrc : '') || '';
  const info = await findBeats({ title: song.title, artist: song.artist, duration: song.duration || deck.state().dur || 0, isrc });
  const all = await db.kvGet('spBeats', {}), ids = Object.keys(all);
  for (const old of ids.slice(0, Math.max(0, ids.length - 119))) delete all[old];      // keep the last 120 songs
  all[song.id] = info || 0;
  await db.kvSet('spBeats', all);
  return info;
}
function paintArtNote() {
  const el = $('spArtNote'), on = spotify.connected();
  el.hidden = !on;
  if (!on) return;
  const now = deck.source() === 'spotify' && deck.state().song ? app.artSource : '';
  el.textContent = mic.on() ? 'Art for Spotify songs: follows the real sound through the microphone.'
    : now === 'own file' ? 'Art for this song: follows the real sound, measured from your own copy of it.'
    : now === 'spotify data' ? 'Art for this song: follows the real music (Spotify shares its sound data with your app).'
    : now === 'real beat' ? 'Art for this song: moves on the song\'s real beat, found in the open music database (acousticbrainz.org).'
    : now === 'pattern' ? 'Art for this song: a music-like pattern. Its real beat is not in the open music database (that has many songs from before 2022, not all).'
    : 'Art for Spotify songs: moves on the real beat when the song is in the open music database (musicbrainz.org and acousticbrainz.org are sent its title and artist). A song you also have as your own file follows its real sound. Otherwise: a music-like pattern.';
}
async function prepareEnvelope(song) {
  const my = ++envJob;
  env = null; beat = null;
  if (!song) return;
  try {
    const saved = await db.getEnv(song.id);
    if (my !== envJob) return;
    if (saved) { env = saved; return; }
    if (!measure || !song.duration || song.duration > MAX_ANALYZE_SECONDS) return;
    await new Promise(r => setTimeout(r, 1500));                // let playback settle first
    if (my !== envJob || document.hidden) return;
    const blob = await db.getAudio(song.id);
    if (!blob || my !== envJob) return;
    // If the phone ever closes the app while a song is being measured (not enough memory),
    // the next start sees this mark; after two such starts, measuring stays off.
    await db.kvSet('measuring', (await db.kvGet('measuring', 0)) + 1);
    const made = await analyzeBlob(blob, { shouldStop: () => my !== envJob });
    await db.kvSet('measuring', 0);
    if (!made) return;
    await db.putEnv(song.id, made);
    if (my === envJob) env = made;
  } catch (e) { console.warn('could not measure this song', e); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && !env && deck.source() === 'device') prepareEnvelope(player.state().song); });

// ----- settings -----
const repeatBtn = $('repeatBtn'), REPEATS = ['off', 'all', 'one'], REPEAT_TEXT = { off: 'STOP', all: 'START AGAIN', one: 'REPEAT ONE SONG' };
function paintRepeat() { const r = queue.state().repeat; repeatBtn.textContent = REPEAT_TEXT[r]; repeatBtn.setAttribute('aria-pressed', String(r !== 'off')); }
repeatBtn.onclick = () => { queue.setRepeat(REPEATS[(REPEATS.indexOf(queue.state().repeat) + 1) % 3]); db.kvSet('repeat', queue.state().repeat); paintRepeat(); player.queueChanged(); };
$('lyricsOnline').onchange = e => db.kvSet('lyricsOnline', e.target.checked);
// art detail: FULL or LIGHT
function paintDetail(kind) { engine.setDetail(kind); $('detailBtn').textContent = kind === 'light' ? 'LIGHT' : 'FULL'; $('detailBtn').setAttribute('aria-pressed', String(kind === 'light')); paintCover(); }
$('detailBtn').onclick = async () => { const kind = (await db.kvGet('detail', 'full')) === 'light' ? 'full' : 'light'; await db.kvSet('detail', kind); paintDetail(kind); };
// the art listening through the microphone (computers only)
$('micRow').hidden = !mic.supported();
async function setMic(on, quiet = false) {
  if (on) { try { await mic.start(); } catch { on = false; if (!quiet) note('The microphone was not allowed, so the art cannot listen.'); } }
  else mic.stop();
  $('micBtn').textContent = on ? 'ON' : 'OFF'; $('micBtn').setAttribute('aria-pressed', String(on));
  paintArtNote();
  return on;
}
$('micBtn').onclick = async () => db.kvSet('micArt', await setMic(!mic.on()));

// ----- adding songs -----
const report = $('importReport');
let importing = false, reportTimer = 0;
async function runImport(files) {
  if (!files.length) return;
  importing = true;
  library.openTab('songs');                                     // the new songs appear under the own songs
  await showLibrary(true);
  clearTimeout(reportTimer);
  report.hidden = false; report.textContent = 'Reading files…';
  const r = await importFiles(files, (i, n, name) => {
    const done = Math.min(i + 1, n), cells = 20, full = n ? Math.round(done / n * cells) : 0;
    report.innerHTML = n ? `<span class="meter">[${'#'.repeat(full)}${'.'.repeat(cells - full)}]</span> ${done} of ${n}<br><b>${esc(name)}</b>` : '';
  });
  const parts = [`<b>${r.added.length} added</b>`];
  if (r.duplicates.length) parts.push(`${r.duplicates.length} already in library`);
  if (r.lyricsAttached) parts.push(`${r.lyricsAttached} lyrics file${r.lyricsAttached === 1 ? '' : 's'} attached`);
  let html = parts.join(' · ');
  if (!r.added.length && !r.duplicates.length && !r.failed.length) html = 'No music files were selected.';
  if (r.failed.length) html += '<br><span class="bad">Not added:</span> ' + r.failed.map(f => `${esc(f.name)} (${esc(f.reason)})`).join(', ');
  if (r.added.length && !(await db.kvGet('noteShown', false))) {
    html += '<br>Songs are copied into the app on this device. Deleting the app icon deletes these copies, so keep your original files.';
    await db.kvSet('noteShown', true);
  }
  report.innerHTML = html;
  clearTimeout(reportTimer);
  if (!r.failed.length && !html.includes('<br>')) reportTimer = setTimeout(() => { report.hidden = true; }, 6000);   // a plain "3 added" steps aside by itself
  await library.reload(); await refreshEmpty();
  importing = false;
  app.lastReport = r;
}
for (const id of ['filePick', 'folderPick']) $(id).addEventListener('change', async e => { const files = [...e.target.files]; e.target.value = ''; await runImport(files); });
// iPhone greys out file types it does not know (such as .lrc) when a filter is set, so no filter there.
if (isIOS()) $('filePick').removeAttribute('accept');
$('addSongs').onclick = $('emptyAdd').onclick = () => $('filePick').click();
if (!isIOS() && 'webkitdirectory' in HTMLInputElement.prototype) { $('folderRow').hidden = false; $('addFolder').onclick = () => $('folderPick').click(); }

// ----- backup of playlists and likes -----
const backupReport = $('backupReport');
const say = html => { backupReport.hidden = false; backupReport.innerHTML = html; };
$('exportBackup').onclick = async () => {
  const [songs, playlists, liked] = await Promise.all([db.allSongs(), db.playlists(), db.kvGet('liked', []), spLiked.load()]);
  const file = new File([exportBackup({ songs, playlists, liked, spLiked: spLiked.all() })], 'ascii-player-backup.json', { type: 'application/json' });
  if (isIOS() && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (err) { if (err && err.name === 'AbortError') return; /* otherwise fall back to a normal download */ }
  }
  const a = document.createElement('a'), url = URL.createObjectURL(file);
  a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  say('Saved <b>ascii-player-backup.json</b>.');
};
$('importBackup').onclick = () => $('backupPick').click();
$('backupPick').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const r = importBackup(await file.text(), await db.allSongs());
    const existing = await db.playlists();
    for (const p of r.playlists) {
      const same = existing.find(x => x.name === p.name);
      if (same) { same.songIds = [...new Set([...same.songIds, ...p.songIds])]; await db.savePlaylist(same); }
      else await db.savePlaylist({ id: db.newId(), name: p.name, songIds: p.songIds });
    }
    const liked = [...new Set([...(await db.kvGet('liked', [])), ...r.liked])];
    await db.kvSet('liked', liked);
    await spLiked.merge(r.spLiked);                             // liked Spotify songs: the ones not here yet are added
    paintLike();
    const pl = n => `${n} playlist${n === 1 ? '' : 's'}`, sg = n => `${n} song${n === 1 ? '' : 's'}`;
    say(`Imported <b>${pl(r.playlists.length)}</b>, <b>${r.liked.length} liked</b>${r.spLiked.length ? `, <b>${r.spLiked.length} liked Spotify song${r.spLiked.length === 1 ? '' : 's'}</b>` : ''}.` + (r.missing ? ` ${sg(r.missing)} in the backup ${r.missing === 1 ? 'is' : 'are'} not on this device and ${r.missing === 1 ? 'was' : 'were'} skipped.` : ''));
    await library.reload();
  } catch (err) {
    say(`<span class="bad">${esc(err.message === 'Not an ASCII Player backup' ? err.message : 'That file could not be read.')}</span>`);
  }
});

// ----- start -----
(async () => {
  try {
    await db.openDb();
    art.setMode(await db.kvGet('mode', 'rose'), false);
    queue.setShuffle(await db.kvGet('shuffle', false));
    queue.setRepeat(await db.kvGet('repeat', 'off'));
    $('lyricsOnline').checked = await db.kvGet('lyricsOnline', true);
    paintDetail(await db.kvGet('detail', 'full'));
    asciiCovers = await db.kvGet('coverAscii', true); paintCoverSetting();
    if (mic.supported() && await db.kvGet('micArt', false)) setMic(true, true);
    paintRepeat();
    measure = (await db.kvGet('measuring', 0)) < 2;
    if (!(await db.kvGet('namesSplit', false))) {               // once: songs added before file names were understood
      for (const s of await db.allSongs()) {
        const named = s.artist === 'Unknown artist' ? splitArtistTitleText(s.title) : null;
        if (named) await db.updateSong(s.id, { title: named.title, artist: named.artist, lyricsMiss: 0 });
      }
      await db.kvSet('namesSplit', true);
    }
    await refreshEmpty();
    await finishSpotifyLogin();
  } catch (e) {
    console.error(e);
    $('empty').hidden = false;
    $('empty').querySelector('p').textContent = 'Storage is not available in this browser mode.';
  }
  engine.start();
  app.ready = true;
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    // A newer version just took over: show it straight away, unless music is playing.
    const hadOne = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOne && !deck.state().song && !importing) location.reload(); });
    try { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; app.offlineReady = true; } catch (e) { console.warn('offline mode unavailable', e); }
  }
})();
