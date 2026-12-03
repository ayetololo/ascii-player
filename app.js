// Wires storage, player, visuals and the two screens together.
import * as db from './db.js';
import { importFiles } from './importer.js';
import { createQueue } from './queue.js';
import { createPlayer } from './player.js';
import { createLevels, isIOS } from './levels.js';
import { lyricsFor } from './lyrics.js';
import { exportBackup, importBackup } from './backup.js';
import { sortSongs } from './meta.js';
import { createEngine } from './visuals-engine.js';
import rose from './visuals-rose.js';
import signal from './visuals-signal.js';
import rain from './visuals-rain.js';
import voidMode from './visuals-void.js';
import cover from './visuals-cover.js';
import { createArtUi } from './ui-art.js';
import { createLibraryUi } from './ui-library.js';
import { createLyricsView } from './ui-lyricsview.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const audio = $('audio');
const queue = createQueue();
const player = createPlayer({ db, queue, audio });
const engine = createEngine($('cv'), [rose, signal, rain, voidMode, cover]);
const levels = createLevels(audio);
if (levels) engine.setLevels(() => levels.get());

const app = window.__app = { db, queue, player, engine, ready: false, lastReport: null, offlineReady: false };

const art = createArtUi({ engine, player, onMode: m => db.kvSet('mode', m) });
const lyricsView = createLyricsView({
  player,
  load: async song => lyricsFor(song, { db, online: navigator.onLine, enabled: await db.kvGet('lyricsOnline', true) }),
});

function playSongs(ids, index = 0) { levels?.ensure(); player.prime(); return player.playIds(ids, index); }
app.playSongs = playSongs;
const library = createLibraryUi({
  db, queue, player,
  actions: {
    play: playSongs,
    async deleteSong(id) { await db.deleteSong(id); await player.removeSong(id); await refreshEmpty(); },
    // Lyrics that were looked up online belonged to the old title/artist.
    async songEdited(id) { const l = await db.getLyrics(id); if (l && l.source === 'lrclib') await db.deleteLyrics(id); lyricsView.refresh(); },
  },
});

// ----- screens -----
const lib = $('library');
async function showLibrary(on) {
  lib.hidden = !on;
  if (on) { lyricsView.close(); engine.stop(); await library.reload(); } else engine.start();
}
$('openLibrary').onclick = () => showLibrary(true);
$('closeLibrary').onclick = () => showLibrary(false);
$('openLyrics').onclick = async () => {
  if (lyricsView.isOpen()) return lyricsView.close();
  if (!lib.hidden) await showLibrary(false);
  lyricsView.open();
};
$('closeLyrics').onclick = () => lyricsView.close();

async function refreshEmpty() { $('empty').hidden = (await db.allSongs()).length > 0; }

// ----- transport -----
$('play').onclick = async () => {
  levels?.ensure(); player.prime();
  if (await player.toggle()) return;
  const all = sortSongs(await db.allSongs());
  if (all.length) playSongs(all.map(s => s.id), 0);
};
$('next').onclick = () => player.next();
$('prev').onclick = () => player.prev();
document.addEventListener('keydown', e => {
  if (e.key === ' ' && !/^(INPUT|BUTTON|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); $('play').click(); }
});
player.on('track', async song => {
  engine.setCover(song && song.hasCover ? await db.getCover(song.id) : null);
});

// ----- shuffle / repeat / lyrics switch -----
const shuffleBtn = $('shuffleBtn'), repeatBtn = $('repeatBtn'), REPEATS = ['off', 'all', 'one'];
function paintToggles() {
  const st = queue.state();
  shuffleBtn.textContent = 'SHUFFLE ' + (st.shuffle ? 'ON' : 'OFF'); shuffleBtn.setAttribute('aria-pressed', String(st.shuffle));
  repeatBtn.textContent = 'REPEAT ' + st.repeat.toUpperCase(); repeatBtn.setAttribute('aria-pressed', String(st.repeat !== 'off'));
}
shuffleBtn.onclick = () => { queue.setShuffle(!queue.state().shuffle); db.kvSet('shuffle', queue.state().shuffle); paintToggles(); library.render(); player.queueChanged(); };
repeatBtn.onclick = () => { queue.setRepeat(REPEATS[(REPEATS.indexOf(queue.state().repeat) + 1) % 3]); db.kvSet('repeat', queue.state().repeat); paintToggles(); player.queueChanged(); };
$('lyricsOnline').onchange = e => db.kvSet('lyricsOnline', e.target.checked);

// ----- adding songs -----
const report = $('importReport');
async function runImport(files) {
  if (!files.length) return;
  await showLibrary(true);
  report.hidden = false;
  const r = await importFiles(files, (i, n, name) => { report.innerHTML = n ? `Adding ${Math.min(i + 1, n)} of ${n}… <b>${esc(name)}</b>` : ''; });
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
  await library.reload(); await refreshEmpty();
  app.lastReport = r;
}
for (const id of ['filePick', 'folderPick']) $(id).addEventListener('change', async e => { const files = [...e.target.files]; e.target.value = ''; await runImport(files); });
// iPhone greys out file types it does not know (such as .lrc) when a filter is set, so no filter there.
if (isIOS()) $('filePick').removeAttribute('accept');
$('addSongs').onclick = $('emptyAdd').onclick = () => $('filePick').click();
if (!isIOS() && 'webkitdirectory' in HTMLInputElement.prototype) { $('addFolder').hidden = false; $('addFolder').onclick = () => $('folderPick').click(); }

// ----- backup of playlists and likes -----
const backupReport = $('backupReport');
const say = html => { backupReport.hidden = false; backupReport.innerHTML = html; };
$('exportBackup').onclick = async () => {
  const [songs, playlists, liked] = await Promise.all([db.allSongs(), db.playlists(), db.kvGet('liked', [])]);
  const file = new File([exportBackup({ songs, playlists, liked })], 'ascii-player-backup.json', { type: 'application/json' });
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
    const pl = n => `${n} playlist${n === 1 ? '' : 's'}`, sg = n => `${n} song${n === 1 ? '' : 's'}`;
    say(`Imported <b>${pl(r.playlists.length)}</b>, <b>${r.liked.length} liked</b>.` + (r.missing ? ` ${sg(r.missing)} in the backup ${r.missing === 1 ? 'is' : 'are'} not on this device and ${r.missing === 1 ? 'was' : 'were'} skipped.` : ''));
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
    paintToggles();
    await refreshEmpty();
  } catch (e) {
    console.error(e);
    $('empty').hidden = false;
    $('empty').querySelector('p').textContent = 'Storage is not available in this browser mode.';
  }
  engine.start();
  app.ready = true;
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    try { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; app.offlineReady = true; } catch (e) { console.warn('offline mode unavailable', e); }
  }
})();
