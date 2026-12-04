// Browser smoke test. Run: node tests/e2e/smoke.spec.js [section...]
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from './serve.js';
import { wav, makeFixtures } from './fixtures.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const fx = makeFixtures({
  'a.wav': wav(1.5, 440),
  '03 - My_Song (1).wav': wav(1.5, 660),
  'c.wav': wav(1.5, 880),
  'notes.pdf': Buffer.from('%PDF-1.4 not audio at all'),
  'a.lrc': '[00:00.00]first line\n[00:00.60]second line\n[00:01.20]third line\n',
  'foreign.json': '{"hello":"world"}',
  'Neon Fox - Paper Lanterns.wav': wav(1.5, 550),
});

const server = await serve(root);
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];

async function fresh({ lrclib = 'abort', viewport = { width: 1100, height: 720 } } = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  const calls = [];
  await context.route('https://lrclib.net/**', route => {
    calls.push(route.request().url());
    if (lrclib === 'abort') return route.abort();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(lrclib) });
  });
  await page.goto(server.url);
  await page.waitForFunction(() => window.__app && window.__app.ready);
  return { context, page, calls };
}
async function importFiles(page, names) {
  await page.evaluate(() => { window.__app.lastReport = null; });
  await page.setInputFiles('#filePick', names.map(n => fx[n]));
  await page.waitForFunction(() => window.__app.lastReport);
  return page.evaluate(() => { const r = window.__app.lastReport; return { added: r.added.map(s => s.title), duplicates: r.duplicates, failed: r.failed, lyricsAttached: r.lyricsAttached }; });
}
const songs = page => page.evaluate(() => window.__app.db.allSongs());
const pstate = page => page.evaluate(() => { const s = window.__app.player.state(); return { title: s.song && s.song.title, playing: s.playing, pos: s.pos }; });
const openLib = async page => { if (await page.locator('#library').isHidden()) await page.click('#openLibrary'); };

const sections = {
  async import() {
    const { page, context } = await fresh();
    const r = await importFiles(page, ['a.wav', '03 - My_Song (1).wav', 'notes.pdf']);
    assert.deepEqual(r.added.sort(), ['My Song', 'a']);
    assert.equal(r.failed.length, 1);
    assert.equal(r.failed[0].name, 'notes.pdf');
    const list = await songs(page);
    assert.equal(list.find(s => s.title === 'My Song').artist, 'Unknown artist');
    assert.ok(list[0].duration > 1 && list[0].duration < 2);
    assert.match(await page.textContent('#importReport'), /notes\.pdf/);
    const again = await importFiles(page, ['a.wav']);
    assert.deepEqual(again.duplicates, ['a.wav']);
    assert.equal(again.added.length, 0);
    await page.reload();
    await page.waitForFunction(() => window.__app && window.__app.ready);
    assert.equal((await songs(page)).length, 2);
    await context.close();
  },

  async player() {
    const { page, context } = await fresh();
    assert.ok(await page.locator('#empty').isVisible(), 'empty state shown');
    await importFiles(page, ['a.wav', 'c.wav']);
    assert.ok(await page.locator('#empty').isHidden());
    await page.click('#closeLibrary').catch(() => {});
    await page.click('#play');
    await page.waitForFunction(() => window.__app.player.state().playing && window.__app.player.state().pos > 0.2);
    assert.equal((await pstate(page)).title, 'a');
    await page.waitForFunction(() => document.querySelector('#npTitle b').textContent === 'a');
    await page.click('#next');
    await page.waitForFunction(() => window.__app.player.state().song.title === 'c');
    await page.waitForFunction(() => !window.__app.player.state().playing, null, { timeout: 8000 });
    // every mode draws something, and the choice survives a reload
    for (const m of ['rose', 'signal', 'signal2', 'horizon', 'pulsar', 'flame', 'heart', 'rain', 'void', 'cover']) {
      await page.click('#modeBtn'); await page.click(`#menu button[data-m=${m}]`);
      await page.waitForTimeout(700);
      const lit = await page.evaluate(() => {
        const c = document.getElementById('cv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) n++; return n;
      });
      assert.ok(lit > 200, `mode ${m} draws (${lit})`);
    }
    await page.click('#modeBtn'); await page.click('#menu button[data-m=rain]');
    await page.waitForFunction(async () => (await window.__app.db.kvGet('mode')) === 'rain');
    await page.reload();
    await page.waitForFunction(() => window.__app && window.__app.ready);
    assert.match(await page.textContent('#modeBtn'), /RAIN/);
    await context.close();
  },

  async library() {
    const { page, context } = await fresh();
    await importFiles(page, ['a.wav', '03 - My_Song (1).wav', 'c.wav']);
    await openLib(page);
    await page.click('[data-tab=songs]');
    assert.equal(await page.locator('.row[data-id]').count(), 3);
    await page.fill('#search', 'my so');
    assert.equal(await page.locator('.row[data-id]').count(), 1);
    await page.fill('#search', '');
    const ids = Object.fromEntries((await songs(page)).map(s => [s.title, s.id]));
    // playlist
    await page.click('#newPl');
    await page.fill('#newPlaylist', 'Mix'); await page.press('#newPlaylist', 'Enter');
    await page.waitForSelector('#tabs [data-tab^="pl:"][aria-current=true]');     // the new playlist gets its own chip and opens
    await page.waitForSelector('#sheet', { state: 'hidden' });
    assert.match(await page.textContent('#list .hint'), /Empty/);
    await page.click('[data-tab=songs]');
    await page.click(`.row[data-id="${ids.a}"] [data-act=more]`);
    assert.ok(await page.locator('#sheet').isVisible(), 'a song\'s options slide up as a sheet');
    assert.match(await page.textContent('#sheet .sheethead'), /^a/);
    await page.click('.rowmenu [data-act=addto]');
    await page.waitForSelector('#sheet', { state: 'hidden' });
    await page.click(`.row[data-id="${ids.a}"] [data-act=like]`);
    let pls = await page.evaluate(() => window.__app.db.playlists());
    assert.deepEqual(pls[0].songIds, [ids.a]);
    await page.click('[data-tab=liked]');
    assert.equal(await page.locator('.row[data-id]').count(), 1);
    await page.click('#tabs [data-tab^="pl:"]');
    assert.equal(await page.locator('.row[data-id]').count(), 1);
    // a second playlist made straight from a song's options already holds that song
    await page.click(`.row[data-id="${ids.a}"] [data-act=more]`);
    await page.click('.rowmenu [data-act=newpl]');
    await page.fill('#newPlaylist', 'Second'); await page.click('.rowmenu [data-act=newpl-save]');
    await page.waitForFunction(() => window.__app.db.playlists().then(l => l.length === 2));
    assert.deepEqual((await page.evaluate(() => window.__app.db.playlists())).find(x => x.name === 'Second').songIds, [ids.a]);
    assert.equal(await page.locator('#tabs [data-tab^="pl:"]').count(), 2);
    // deleting a playlist asks twice
    await page.click('#tabs [data-tab^="pl:"] >> nth=1');
    await page.click('[data-delpl]');
    assert.equal(await page.evaluate(() => window.__app.db.playlists().then(l => l.length)), 2);
    await page.click('[data-delpl]');
    await page.waitForFunction(() => window.__app.db.playlists().then(l => l.length === 1));
    // the sheet closes when tapping outside it
    await page.click('[data-tab=songs]');
    await page.click(`.row[data-id="${ids.a}"] [data-act=more]`);
    await page.click('#sheet .scrim', { position: { x: 10, y: 10 } });
    await page.waitForSelector('#sheet', { state: 'hidden' });
    // edit
    await page.click('[data-tab=songs]');
    await page.click(`.row[data-id="${ids.c}"] [data-act=more]`);
    await page.click('.rowmenu [data-act=edit]');
    await page.fill('.rowmenu [name=title]', 'Renamed');
    await page.click('.rowmenu [data-act=edit-save]');
    // play the list, then delete the playing song
    await page.click(`.row[data-id="${ids.a}"] .rowmain`);
    await page.waitForFunction(() => window.__app.player.state().playing);
    assert.equal((await pstate(page)).title, 'a');
    await page.click(`.row[data-id="${ids.a}"] [data-act=more]`);
    await page.click('.rowmenu [data-act=delete]');
    await page.click('.rowmenu [data-act=delete-yes]');
    await page.waitForFunction(() => { const s = window.__app.player.state().song; return s && s.title !== 'a'; });
    pls = await page.evaluate(() => window.__app.db.playlists());
    assert.deepEqual(pls[0].songIds, []);
    assert.deepEqual(await page.evaluate(() => window.__app.db.kvGet('liked', [])), []);
    assert.equal(await page.evaluate(() => window.__app.queue.state().ids.length), 2);
    await page.reload();
    await page.waitForFunction(() => window.__app && window.__app.ready);
    const after = await songs(page);
    assert.deepEqual(after.map(s => s.title).sort(), ['My Song', 'Renamed']);
    await openLib(page);
    await page.waitForFunction(() => /2 songs/.test(document.querySelector('#libStats').textContent));
    await context.close();
  },

  async lyrics() {
    // sidecar .lrc file
    let { page, context, calls } = await fresh();
    const r = await importFiles(page, ['a.wav', 'a.lrc', 'c.wav']);
    assert.equal(r.lyricsAttached, 1);
    await openLib(page);
    const ids = Object.fromEntries((await songs(page)).map(s => [s.title, s.id]));
    await page.click(`.row[data-id="${ids.a}"] .rowmain`);
    await page.click('#openLyrics');
    await page.waitForSelector('#lyrics .line');
    assert.equal(await page.locator('#lyrics .line').count(), 3);
    await page.waitForFunction(() => { const a = document.querySelector('#lyrics .line.active'); return a && /second|third/.test(a.textContent); });
    assert.equal(calls.length, 0, 'file lyrics need no lookup');
    // lookup fails -> "No lyrics found", playback goes on
    await page.evaluate(id => window.__app.playSongs([id], 0), ids.c);
    await page.waitForFunction(() => /No lyrics found/.test((document.querySelector('#lyrics .none') || {}).textContent || ''));
    assert.ok((await pstate(page)).playing || (await pstate(page)).pos > 0);
    assert.ok(calls.length >= 1);
    await context.close();
    // lookup succeeds -> shown and cached
    ({ page, context, calls } = await fresh({ lrclib: { trackName: 'c', duration: 1.5, syncedLyrics: '[00:00.00]from the net\n[00:01.00]line two', plainLyrics: 'x' } }));
    await importFiles(page, ['c.wav']);
    const id = (await songs(page))[0].id;
    await page.evaluate(i => window.__app.playSongs([i], 0), id);
    await page.click('#openLyrics');
    await page.waitForFunction(() => /from the net/.test(document.querySelector('#lyrics').textContent));
    const n = calls.length;
    await page.click('#closeLyrics'); await page.click('#openLyrics');
    await page.waitForFunction(() => /from the net/.test(document.querySelector('#lyrics').textContent));
    assert.equal(calls.length, n, 'cached, no second request');
    // switch off -> no request at all
    await context.close();
    ({ page, context, calls } = await fresh());
    await importFiles(page, ['c.wav']);
    await openLib(page);
    await page.click('#openSettings'); await page.uncheck('#lyricsOnline'); await page.click('#closeSettings');
    await page.evaluate(async () => window.__app.playSongs([(await window.__app.db.allSongs())[0].id], 0));
    await page.click('#openLyrics');
    await page.waitForSelector('#lyrics .none');
    assert.equal(calls.length, 0);
    await context.close();
  },

  async backup() {
    const a = await fresh();
    await importFiles(a.page, ['a.wav', 'c.wav']);
    await openLib(a.page);
    const ids = Object.fromEntries((await songs(a.page)).map(s => [s.title, s.id]));
    await a.page.click('#newPl');
    await a.page.fill('#newPlaylist', 'Mix'); await a.page.press('#newPlaylist', 'Enter');
    await a.page.click('[data-tab=songs]');
    await a.page.click(`.row[data-id="${ids.c}"] [data-act=more]`);
    await a.page.click('.rowmenu [data-act=addto]');
    await a.page.click(`.row[data-id="${ids.a}"] [data-act=like]`);
    await a.page.click('#openSettings');
    const [dl] = await Promise.all([a.page.waitForEvent('download'), a.page.click('#exportBackup')]);
    const file = path.join(path.dirname(fx['a.wav']), 'backup.json');
    await dl.saveAs(file);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).app, 'ascii-player');
    await a.context.close();

    const b = await fresh();
    await importFiles(b.page, ['a.wav']);            // c.wav is not on this device
    await openLib(b.page);
    await b.page.setInputFiles('#backupPick', file);
    await b.page.waitForFunction(() => /1 playlist/.test(document.querySelector('#backupReport').textContent));
    assert.match(await b.page.textContent('#backupReport'), /1 liked/);
    assert.match(await b.page.textContent('#backupReport'), /1 song.* not on this device/);
    const pls = await b.page.evaluate(() => window.__app.db.playlists());
    assert.equal(pls[0].name, 'Mix');
    assert.equal((await b.page.evaluate(() => window.__app.db.kvGet('liked', []))).length, 1);
    await b.page.setInputFiles('#backupPick', fx['foreign.json']);
    await b.page.waitForFunction(() => /Not an ASCII Player backup/.test(document.querySelector('#backupReport').textContent));
    await b.context.close();
  },

  async offline() {
    const { page, context } = await fresh();
    await importFiles(page, ['a.wav']);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => window.__app.offlineReady === true, null, { timeout: 15000 });
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => window.__app && window.__app.ready);
    assert.equal((await songs(page)).length, 1);
    await page.click('#play');
    await page.waitForFunction(() => window.__app.player.state().pos > 0.2);
    await context.close();
  },
  async review() {
    // a batch that does not fit is refused as a whole
    let { page, context } = await fresh();
    await page.evaluate(() => { navigator.storage.estimate = async () => ({ usage: 0, quota: 20 * 1024 * 1024 + 30000 }); });
    const r = await importFiles(page, ['a.wav', 'c.wav']);
    assert.equal(r.added.length, 0);
    assert.deepEqual(r.failed.map(f => f.reason), ['Not enough space', 'Not enough space']);
    assert.equal((await songs(page)).length, 0);
    await context.close();
    // stored files that all fail to play: the player gives up instead of skipping forever
    ({ page, context } = await fresh());
    await importFiles(page, ['a.wav', 'c.wav']);
    await page.evaluate(async () => {
      const { db, queue } = window.__app;
      for (const s of await db.allSongs()) await db.putSong(s, new Blob(['garbage'], { type: 'audio/wav' }));
      queue.setRepeat('all');
      window.__loads = 0; window.__app.player.on('track', t => { if (t) window.__loads++; });
    });
    await page.click('#closeLibrary'); await page.click('#play');
    await page.waitForFunction(() => window.__app.player.state().song === null, null, { timeout: 8000 });
    assert.ok(await page.evaluate(() => window.__loads) <= 6, 'bounded number of attempts');
    await context.close();
    // editing a song drops lyrics that were looked up for the old name
    ({ page, context } = await fresh({ lrclib: [{ trackName: 'c', duration: 1.5, plainLyrics: 'looked up' }] }));
    await importFiles(page, ['c.wav']);
    const id = (await songs(page))[0].id;
    await page.evaluate(i => window.__app.playSongs([i], 0), id);
    await page.click('#openLyrics');
    await page.waitForFunction(() => /looked up/.test(document.querySelector('#lyrics').textContent));
    await page.click('#closeLyrics');
    await openLib(page);
    await page.click(`.row[data-id="${id}"] [data-act=more]`);
    await page.click('.rowmenu [data-act=edit]');
    await page.fill('.rowmenu [name=title]', 'Other');
    await page.click('.rowmenu [data-act=edit-save]');
    await page.waitForFunction(async i => (await window.__app.db.getSong(i)).title === 'Other', id);
    assert.equal(await page.evaluate(i => window.__app.db.getLyrics(i), id), undefined);
    await context.close();
    // a half-typed playlist name survives a track change
    ({ page, context } = await fresh());
    await importFiles(page, ['a.wav', 'c.wav']);
    await page.click('#newPl');
    await page.fill('#newPlaylist', 'half typed');
    await page.evaluate(async () => { const all = await window.__app.db.allSongs(); await window.__app.playSongs(all.map(s => s.id), 0); await window.__app.player.next(); });
    await page.waitForTimeout(300);
    assert.equal(await page.inputValue('#newPlaylist'), 'half typed');
    await context.close();
  },
  async v2() {
    // phone-sized screen: file names give artist and title, big controls, like, shuffle, artists, auto lyrics, measured music
    const { page, context, calls } = await fresh({ viewport: { width: 390, height: 780 }, lrclib: { trackName: 'Paper Lanterns', artistName: 'Neon Fox', duration: 1.5, syncedLyrics: '[00:00.00]fetched quietly' } });
    await importFiles(page, ['Neon Fox - Paper Lanterns.wav', 'a.wav', 'c.wav']);
    const list = await songs(page), fox = list.find(s => s.title === 'Paper Lanterns');
    assert.ok(fox, 'title taken from "Artist - Title" file name');
    assert.equal(fox.artist, 'Neon Fox');
    for (const id of ['#play', '#prev', '#next', '#npLike']) {
      const box = await page.locator(id).boundingBox();
      assert.ok(box.width >= 56 && box.height >= 56, `${id} is big enough to hit (${box.width}x${box.height})`);
    }
    assert.ok(await page.locator('#npLike').isDisabled(), 'nothing to like yet');
    // when the browser says the app can be installed, the app offers its own button for it
    await page.click('#closeLibrary');
    await page.click('#openLibrary'); await page.click('#openSettings');
    assert.match(await page.textContent('#installRow'), /INSTALL APP/);
    await page.click('#installApp2');                             // the same button also lives in the settings
    assert.ok(await page.locator('#installHelp').isVisible());
    await page.click('#closeInstall'); await page.click('#closeSettings'); await page.click('#closeLibrary');
    await page.click('#installApp');                              // in a browser tab: explains how to install
    assert.match(await page.textContent('#installHelp'), /Add to Home Screen/);
    await page.click('#closeInstall');
    assert.ok(await page.locator('#installHelp').isHidden());
    await page.evaluate(() => window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt() { window.__prompted = true; return Promise.resolve(); }, userChoice: Promise.resolve({ outcome: 'accepted' }) })));
    await page.click('#installApp');
    await page.waitForFunction(() => window.__prompted === true && document.getElementById('installApp').hidden);
    await page.click('#openLibrary');
    // shuffle, then play in order
    await page.click('#shuffleAll');
    await page.waitForFunction(() => window.__app.player.state().song);
    assert.equal(await page.evaluate(() => window.__app.queue.state().shuffle), true);
    assert.equal(await page.getAttribute('#shuffleAll', 'aria-pressed'), 'true');
    await page.click('#playAll');
    await page.waitForFunction(() => window.__app.player.state().song?.title === 'a');
    assert.equal(await page.evaluate(() => window.__app.queue.state().shuffle), false);
    assert.deepEqual(await page.evaluate(() => window.__app.queue.state().ids.length), 3);
    // artists: drill in, play, come back
    await page.click('[data-tab=artists]');
    await page.click('[data-group="Neon Fox"]');
    assert.equal(await page.locator('.row[data-id]').count(), 1);
    await page.click('.row[data-id] .rowmain');
    await page.waitForFunction(() => window.__app.player.state().song?.title === 'Paper Lanterns');
    await page.click('[data-back]');
    assert.ok(await page.locator('[data-group="Neon Fox"]').isVisible());
    // like from the now-playing panel
    await page.click('#npLike');
    await page.waitForFunction(id => window.__app.db.kvGet('liked', []).then(l => l.includes(id)), fox.id);
    await page.waitForFunction(() => document.getElementById('npLike').getAttribute('aria-pressed') === 'true');
    await page.click('[data-tab=liked]');
    assert.equal(await page.locator('.row[data-id]').count(), 1);
    // lyrics were fetched without opening the panel, and the song's sound was measured and stored
    await page.waitForFunction(id => window.__app.db.getLyrics(id).then(l => l && /fetched quietly/.test(l.text)), fox.id);
    assert.ok(calls.some(u => /artist_name=Neon\+Fox/.test(u)), 'looked up with the artist from the file name');
    await page.waitForFunction(id => window.__app.db.getEnv(id).then(e => e && e.bands === 24 && e.data.length > 24 * 20), fox.id, { timeout: 10000 });
    // search finds across everything, whatever section is open
    // art detail: LIGHT draws fewer, bigger characters, and the choice is kept
    await page.click('#openSettings');
    const colsFull = await page.evaluate(() => window.__app.engine.detail().scale);
    await page.click('#detailBtn');
    await page.waitForFunction(() => document.getElementById('detailBtn').textContent === 'LIGHT');
    assert.ok(await page.evaluate(s => { const d = window.__app.engine.detail(); return d.light && d.scale > s; }, colsFull));
    await page.waitForFunction(() => window.__app.db.kvGet('detail').then(v => v === 'light'));
    assert.ok(await page.locator('#micRow').isVisible(), 'a computer can let the art listen');
    await page.click('#closeSettings');
    await page.fill('#search', 'neon');
    assert.equal(await page.locator('.row[data-id]').count(), 1);
    // songs added by the first version kept "Artist - Title" as the title: tidied once on start
    const a = list.find(s => s.title === 'a');
    await page.evaluate(async id => { const { db } = window.__app; await db.updateSong(id, { title: 'Mira Vale - Low Tide', artist: 'Unknown artist' }); await db.kvSet('namesSplit', false); }, a.id);
    await page.reload();
    await page.waitForFunction(() => window.__app && window.__app.ready);
    const tidy = (await songs(page)).find(s => s.id === a.id);
    assert.deepEqual([tidy.title, tidy.artist], ['Low Tide', 'Mira Vale']);
    await context.close();
  },
  async spotify() {
    // Spotify itself is simulated here: its login page, its API and its in-browser player.
    const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const TRACKS = [
      { id: 't1', uri: 'spotify:track:t1', name: 'Paper Lanterns', duration_ms: 201500, artists: [{ name: 'Neon Fox' }], album: { name: 'Harbor', images: [{ url: 'https://i.scdn.co/image/big-t1', height: 640 }, { url: 'https://i.scdn.co/image/small-t1', height: 64 }] }, external_urls: { spotify: 'https://open.spotify.com/track/t1' } },
      { id: 't2', uri: 'spotify:track:t2', name: 'Glass Harbor', duration_ms: 180000, artists: [{ name: 'Neon Fox' }], album: { name: 'Harbor', images: [{ url: 'https://i.scdn.co/image/big-t2', height: 640 }, { url: 'https://i.scdn.co/image/small-t2', height: 64 }] }, external_urls: { spotify: 'https://open.spotify.com/track/t2' } },
    ];
    const FAKE_SDK = `window.Spotify = { Player: class {
      constructor(o) { this.o = o; this.l = {}; this.paused = true; window.__sdk = this; }
      addListener(e, f) { this.l[e] = f; }
      connect() { setTimeout(() => this.l.ready({ device_id: 'dev-here' }), 30); return Promise.resolve(true); }
      activateElement() { window.__activated = true; return Promise.resolve(); }
      push() { this.l.player_state_changed({ paused: this.paused, position: 1000, duration: 201500, track_window: { current_track: this.cur } }); }
      togglePlay() { this.paused = !this.paused; this.push(); return Promise.resolve(); }
      pause() { this.paused = true; this.push(); return Promise.resolve(); }
      nextTrack() { window.__nexted = true; return Promise.resolve(); } previousTrack() { return Promise.resolve(); } seek() { return Promise.resolve(); }
    } }; window.onSpotifyWebPlaybackSDKReady();`;
    async function world({ sdk, analysis = false }) {
      const f = await fresh();
      const seen = { play: [], token: [], paused: 0 };
      await f.context.route('https://accounts.spotify.com/authorize**', route => {
        const u = new URL(route.request().url());
        seen.authorize = u;
        return route.fulfill({ status: 302, headers: { location: `${server.url}?code=THECODE&state=${encodeURIComponent(u.searchParams.get('state'))}` } });
      });
      await f.context.route('https://accounts.spotify.com/api/token', route => { seen.token.push(route.request().postData()); return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ access_token: 'A1', refresh_token: 'R1', expires_in: 3600 }) }); });
      await f.context.route('https://i.scdn.co/**', route => route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }));
      await f.context.route('https://sdk.scdn.co/**', route => (sdk ? route.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_SDK }) : route.abort()));
      await f.context.route('https://api.spotify.com/**', route => {
        const req = route.request(), u = new URL(req.url()), json = (body, status = 200) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) });
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
        if (u.pathname === '/v1/me') return json({ display_name: 'Tester', product: 'premium' });
        if (u.pathname === '/v1/search') return json({ tracks: { items: TRACKS }, artists: { items: [{ id: 'a1', name: 'Neon Fox' }] }, albums: { items: [{ id: 'b1', name: 'Harbor', artists: [{ name: 'Neon Fox' }] }] } });
        if (u.pathname === '/v1/albums/b1') return json({ name: 'Harbor', tracks: { items: TRACKS.map(({ album, ...t }) => t) } });
        if (u.pathname === '/v1/me/player/devices') return json({ devices: [{ id: 'phone', name: 'My iPhone', is_active: true, is_restricted: false }] });
        if (u.pathname === '/v1/me/player/play') { seen.play.push({ device: u.searchParams.get('device_id'), body: req.postData() ? JSON.parse(req.postData()) : null }); return route.fulfill({ status: 204, headers: CORS }); }
        if (u.pathname === '/v1/me/player/pause') { seen.paused++; return route.fulfill({ status: 204, headers: CORS }); }
        // Spotify refuses its sound measurements to newer apps (403); older apps still get them
        if (u.pathname.startsWith('/v1/audio-analysis/')) return analysis ? json({ track: { duration: 180 }, beats: [{ start: 0 }, { start: 0.5 }], segments: Array.from({ length: 360 }, (_, i) => ({ start: i * 0.5, duration: 0.5, loudness_start: -30, loudness_max: -5, loudness_max_time: 0.05, pitches: Array(12).fill(0.5), timbre: [40, 30] })) }) : json({ error: { status: 403, message: 'Forbidden' } }, 403);
        if (u.pathname === '/v1/me/player') return json({ is_playing: true, progress_ms: 5000, item: TRACKS[0] });
        return json({ error: { status: 404, message: 'not mocked: ' + u.pathname } }, 404);
      });
      return { ...f, seen };
    }
    async function connect(page) {
      await openLib(page);
      assert.ok(await page.locator('#spTab').isHidden(), 'no Spotify section before connecting');
      await page.click('#openSettings');
      await page.click('#spConnect');                              // nothing pasted yet: shows the steps instead
      assert.match(await page.textContent('#spotifyHelp'), /Redirect URI/);
      assert.equal(await page.textContent('#spRedirect'), server.url);
      await page.click('#closeSpotifyHelp');
      await page.fill('#spClientId', '0123456789abcdef0123456789abcdef');
      await page.click('#spConnect');
      await page.waitForFunction(() => window.__app && window.__app.ready && window.__app.spotify.connected());
      assert.equal(await page.evaluate(() => location.search), '', 'the one-time code is removed from the address');
      await openLib(page);
      await page.click('#spTab');
      await page.fill('#search', 'paper');
      await page.waitForSelector('#spList [data-play]');
    }

    // 1. plays inside the app
    let w = await world({ sdk: true });
    await importFiles(w.page, ['a.wav']);
    await connect(w.page);
    assert.equal(w.seen.authorize.searchParams.get('redirect_uri'), server.url);
    assert.match(w.seen.token[0], /code=THECODE/);
    assert.match(w.seen.token[0], /code_verifier=/);
    assert.equal(await w.page.locator('#spList [data-play]').count(), 2);
    assert.equal(await w.page.locator('#list').isHidden(), true);
    await w.page.click('#spList [data-play="0"]');
    await w.page.waitForFunction(() => /Paper Lanterns/.test(document.querySelector('#npTitle').textContent));
    assert.deepEqual(w.seen.play[0], { device: 'dev-here', body: { uris: ['spotify:track:t1', 'spotify:track:t2'], offset: { position: 0 } } });
    assert.equal(await w.page.evaluate(() => window.__activated), true, 'sound was unlocked inside the tap');
    await w.page.evaluate(() => { const p = window.__sdk; p.cur = { id: 't1', uri: 'spotify:track:t1', name: 'Paper Lanterns', artists: [{ name: 'Neon Fox' }] }; p.paused = false; p.push(); });
    await w.page.waitForFunction(() => window.__app.deck.state().playing && document.getElementById('play').getAttribute('aria-label') === 'Pause');
    assert.equal(await w.page.getAttribute('#npLink', 'href'), 'https://open.spotify.com/track/t1');
    // the cover: small next to the title, in the search results, and the real picture in COVER mode with the art around it
    assert.equal(await w.page.getAttribute('#npCover', 'src'), 'https://i.scdn.co/image/small-t1');
    assert.equal(await w.page.getAttribute('#spList [data-play="0"] img', 'src'), 'https://i.scdn.co/image/small-t1');
    assert.ok(await w.page.locator('#bigCover').isHidden(), 'only in COVER mode');
    await w.page.click('#closeLibrary');
    await w.page.click('#modeBtn'); await w.page.click('#menu button[data-m=cover]');
    assert.ok(await w.page.locator('#bigCover').isVisible());
    assert.equal(await w.page.getAttribute('#bigCover img', 'src'), 'https://i.scdn.co/image/big-t1');
    assert.equal(await w.page.getAttribute('#bigCover', 'href'), 'https://open.spotify.com/track/t1');
    // Spotify songs move the art too: there is a music-like pattern while one plays
    const moving = await w.page.evaluate(async () => {
      const a = Array.from(window.__app.visualLevels() || []); await new Promise(r => setTimeout(r, 180)); const b = Array.from(window.__app.visualLevels() || []);
      return a.length === 24 && a.some(v => v > 0.05) && a.some((v, i) => Math.abs(v - b[i]) > 0.01);
    });
    assert.ok(moving, 'the visuals get levels for a Spotify song');
    await w.page.waitForFunction(() => window.__app.artSource === 'pattern');
    assert.match(await w.page.textContent('#spArtNote'), /music-like pattern/, 'settings say plainly what the art follows');
    await w.page.click('#modeBtn'); await w.page.click('#menu button[data-m=signal]');
    assert.ok(await w.page.locator('#bigCover').isHidden());
    await w.page.click('#openLibrary');
    assert.ok(await w.page.locator('#npLike').isDisabled(), 'Spotify tracks are not in the device library');
    await w.page.click('#play');
    await w.page.waitForFunction(() => !window.__app.deck.state().playing);
    await w.page.click('#next');
    await w.page.waitForFunction(() => window.__nexted === true);
    // album drill-in
    await w.page.click('#spList [data-album=b1]');
    await w.page.waitForSelector('#spList .crumb');
    assert.equal(await w.page.locator('#spList [data-play]').count(), 2);
    await w.page.click('#spList [data-back]');
    // searching your own songs offers the same search on Spotify
    await w.page.click('[data-tab=songs]');
    await w.page.fill('#search', 'paper');
    await w.page.click('#toSpotify');
    await w.page.waitForSelector('#spTab[aria-current=true]');
    assert.equal(await w.page.inputValue('#search'), 'paper');
    await w.page.waitForSelector('#spList [data-play]');
    // a stored song takes over from Spotify
    await w.page.click('[data-tab=songs]');
    await w.page.click('.row[data-id] .rowmain');
    await w.page.waitForFunction(() => window.__app.deck.source() === 'device' && window.__app.deck.state().song?.title === 'a');
    await w.page.waitForFunction(() => document.querySelector('#npTitle b').textContent === 'a');
    assert.ok(await w.page.locator('#bigCover').isHidden(), 'the Spotify picture leaves with the Spotify song');
    assert.ok(await w.page.locator('#npLink').isHidden());
    // still connected after a restart; disconnect hides the section again
    await w.page.reload();
    await w.page.waitForFunction(() => window.__app && window.__app.ready);
    await openLib(w.page);
    assert.ok(await w.page.locator('#spTab').isVisible());
    await w.page.click('#openSettings'); await w.page.click('#spConnect');
    await w.page.waitForFunction(() => !document.getElementById('spTab'));
    await w.context.close();

    // 2. the browser cannot play Spotify itself: it drives the open Spotify app instead
    w = await world({ sdk: false, analysis: true });
    await connect(w.page);
    await w.page.click('#spList [data-play="1"]');
    await w.page.waitForFunction(() => /My iPhone/.test(document.getElementById('note').textContent));
    assert.equal(w.seen.play[0].device, 'phone');
    assert.equal(w.seen.play[0].body.offset.position, 1);
    await w.page.waitForFunction(() => window.__app.deck.state().playing);
    await w.page.click('#play');
    await w.page.waitForFunction(() => !window.__app.deck.state().playing);
    assert.equal(w.seen.paused, 1);
    // this app is given Spotify's own measurements: the art follows the real music
    await w.page.waitForFunction(() => window.__app.artSource === 'spotify data');
    assert.match(await w.page.textContent('#spArtNote'), /real music/);
    await w.context.close();
  },
};

const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(sections);
let failed = 0;
for (const name of want) {
  const before = errors.length;
  try {
    await sections[name]();
    assert.deepEqual(errors.slice(before), [], 'no page errors');
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 6).join('\n     ')}`);
  }
}
await browser.close(); server.close();
console.log(failed ? `${failed} section(s) failed` : 'all sections passed');
process.exit(failed ? 1 : 0);
