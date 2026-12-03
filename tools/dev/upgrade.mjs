// Installs version 1, adds a song and a like, then swaps in version 2 and checks nothing was lost.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), [v1, v2, site] = process.argv.slice(2);
const { serve } = await import(root + '/tests/e2e/serve.js');
const { wav, makeFixtures } = await import(root + '/tests/e2e/fixtures.js');
const { chromium } = createRequire(import.meta.url)('playwright');
const fx = makeFixtures({ 'Neon Fox - Paper Lanterns.wav': wav(3, 440) });
fs.cpSync(v1, site, { recursive: true });
const s = await serve(site);
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext(); const p = await ctx.newPage();
const errors = []; p.on('pageerror', e => errors.push(e.message));
await p.goto(s.url); await p.waitForFunction(() => window.__app?.ready);
await p.setInputFiles('#filePick', Object.values(fx)); await p.waitForFunction(() => window.__app.lastReport);
await p.click('.row[data-id] [data-act=like]');
await p.waitForFunction(() => window.__app.db.kvGet('liked', []).then(l => l.length === 1));   // the like is stored
await p.waitForFunction(() => window.__app.offlineReady === true, null, { timeout: 15000 });
console.log('v1 has like button in footer:', await p.locator('#npLike').count());
fs.rmSync(site, { recursive: true }); fs.cpSync(v2, site, { recursive: true });
await p.reload(); await p.waitForFunction(() => window.__app?.ready);       // first reopen: old files, new version downloads
console.log('after one reopen, v2 screen:', await p.locator('#npLike').count());
await p.waitForTimeout(3000);                                               // the new version finishes downloading
await p.reload(); await p.waitForFunction(() => window.__app?.ready);       // second reopen
console.log('after two reopens, v2 screen:', await p.locator('#npLike').count());
const songs = await p.evaluate(() => window.__app.db.allSongs());
console.log('songs kept:', songs.length, '| title:', songs[0].title, '| artist:', songs[0].artist);
console.log('likes kept:', (await p.evaluate(() => window.__app.db.kvGet('liked', []))).length);
await p.click('#play'); await p.waitForFunction(() => window.__app.player.state().pos > 0.3);
await p.waitForFunction(id => window.__app.db.getEnv(id).then(e => !!e), songs[0].id, { timeout: 10000 });
console.log('plays and is measured: yes | page errors:', errors.length, errors.join(' | '));
await b.close(); s.close();
