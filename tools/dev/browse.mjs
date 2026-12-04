// Screenshots of browsing Spotify inside the library (home, results, artist, album, liked),
// against a simulated Spotify. Run: node tools/dev/browse.mjs <out-dir> [phone|pc|narrow ...]
import { createRequire } from 'node:module';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, ''); const D = process.argv[2];
const { serve } = await import(root + '/tests/e2e/serve.js'); const { makeFixtures, wav } = await import(root + '/tests/e2e/fixtures.js');
const { chromium } = createRequire(import.meta.url)('playwright');
const SIZES = { phone: { width: 390, height: 844, scale: 2 }, pc: { width: 1280, height: 760, scale: 1 }, narrow: { width: 320, height: 640, scale: 2 } };
const want = process.argv.slice(3).length ? process.argv.slice(3) : ['phone', 'pc', 'narrow'];
const fx = makeFixtures({ 'Mira Vale - Low Tide.wav': wav(20, 300), 'Kito - Afterimage.wav': wav(20, 420), 'Oda Ren - Red Thread.wav': wav(20, 520) });
const s = await serve(root); const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const img = n => [{ url: 'https://i.scdn.co/image/c' + n, height: 640 }, { url: 'https://i.scdn.co/image/c' + n, height: 64 }];
const FOX = { id: 'a1', name: 'Neon Fox' }, MIRA = { id: 'a2', name: 'Mira Vale' };
const NAMES = ['Neon Lights', 'Paper Lanterns', 'Glass Harbor', 'Neon Rain on the Late Night Line (feat. Mira Vale) - Extended Version', 'Afterglow', 'Neon Garden', 'Slow Static', 'Red Thread', 'Northern Line', 'Kintsugi', 'Winter Radio', 'Ember', 'Neon Coast', 'Low Tide', 'Undertow', 'Halogen', 'Night Bus', 'Soft Machine', 'Neon Heart', 'Signal Fire', 'Violet Hour', 'Last Train', 'Neon Sleep'];
const T = (n, i) => ({ id: 't' + i, uri: 'spotify:track:t' + i, name: n, duration_ms: 150000 + i * 7000, artists: i % 3 === 2 ? [MIRA] : i % 4 === 3 ? [FOX, MIRA] : [FOX], album: { name: 'Harbor', images: img(i % 6) }, external_urls: { spotify: 'https://open.spotify.com/track/t' + i }, external_ids: { isrc: 'XX' + i } });
const TR = NAMES.map(T);
const ARTISTS = [{ ...FOX, images: img(1) }, { id: 'a3', name: 'Neon Indian Summer Orchestra of the Far North', images: img(3) }, { id: 'a4', name: 'Neonlight', images: [] }];
const ALBUMS = ['Harbor', 'Glass Harbor (Deluxe Edition) [Remastered 2024]', 'Night Bus', 'Halogen', 'Violet Hour', 'Signal Fire', 'Soft Machine', 'Undertow', 'Ember - Single', 'Last Train - Single', 'Neon Sleep - Single', 'Afterglow - Single'].map((n, i) => ({ id: 'b' + (i + 1), name: n, release_date: `${2024 - i}-05-01`, artists: [FOX], images: img(i % 6) }));
const pageOf = (all, u, lim) => { const o = Number(u.searchParams.get('offset') || 0), l = lim || Number(u.searchParams.get('limit') || 20); return { items: all.slice(o, o + l), total: all.length, limit: l, offset: o, next: o + l < all.length ? 'https://api.spotify.com/v1/next' : null }; };
const FAKE_SDK = `window.Spotify = { Player: class {
  constructor() { this.l = {}; } addListener(e, f) { this.l[e] = f; }
  connect() { setTimeout(() => this.l.ready({ device_id: 'here' }), 30); return Promise.resolve(true); }
  activateElement() { return Promise.resolve(); } togglePlay() { return Promise.resolve(); } pause() { return Promise.resolve(); } nextTrack() { return Promise.resolve(); } previousTrack() { return Promise.resolve(); } seek() { return Promise.resolve(); }
} }; window.onSpotifyWebPlaybackSDKReady();`;

for (const size of want) {
  const { width, height, scale } = SIZES[size];
  const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
  await ctx.route('https://accounts.spotify.com/authorize**', r => { const u = new URL(r.request().url()); return r.fulfill({ status: 302, headers: { location: `${s.url}?code=X&state=${encodeURIComponent(u.searchParams.get('state'))}` } }); });
  await ctx.route('https://accounts.spotify.com/api/token', r => r.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ access_token: 'A', refresh_token: 'R', expires_in: 3600 }) }));
  await ctx.route('https://sdk.scdn.co/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_SDK }));
  await ctx.route('https://lrclib.net/**', r => r.abort());
  // stand-in pictures: a coloured square with a disc
  await ctx.route('https://i.scdn.co/**', r => { const n = Number(r.request().url().slice(-1)), c = ['#b3122a', '#1d3557', '#e9c46a', '#2a9d8f', '#6d597a', '#e76f51'][n % 6]; return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${c}"/><circle cx="32" cy="32" r="18" fill="#fff" opacity=".85"/><circle cx="32" cy="32" r="6" fill="${c}"/></svg>` }); });
  await ctx.route('https://api.spotify.com/**', r => {
    const q = r.request(), u = new URL(q.url()), j = body => r.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) });
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    if (u.pathname === '/v1/me') return j({ display_name: 'you', product: 'premium' });
    if (u.pathname === '/v1/search') { const t = u.searchParams.get('type').split(','), out = {}; if (t.includes('track')) out.tracks = pageOf(TR, u); if (t.includes('artist')) out.artists = pageOf(ARTISTS, u); if (t.includes('album')) out.albums = pageOf(ALBUMS.slice(0, 3), u); return j(out); }
    if (u.pathname === '/v1/artists/a1/albums') return j(pageOf(ALBUMS, u));
    if (u.pathname === '/v1/albums/b1') return j({ ...ALBUMS[0], tracks: pageOf(TR.slice(0, 12).map(({ album, ...t }) => t), u, 50) });
    if (u.pathname.startsWith('/v1/audio-analysis/')) return r.fulfill({ status: 403, headers: CORS, contentType: 'application/json', body: '{"error":{"status":403,"message":"Forbidden"}}' });
    return r.fulfill({ status: 204, headers: CORS });
  });
  const p = await ctx.newPage(); p.on('pageerror', e => console.log('ERR', e.message));
  const shot = async name => { await p.waitForTimeout(450); await p.screenshot({ path: `${D}/b-${size}-${name}.png` }); };
  const overflow = async where => { const bad = await p.evaluate(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll('#library *')].filter(e => e.offsetParent && !e.closest('#tabs') && (e.getBoundingClientRect().right > w + 0.5 || e.getBoundingClientRect().left < -0.5)).map(e => e.tagName + '.' + e.className).slice(0, 5); }); if (bad.length) console.log(size, where, 'sticks out of the screen:', bad.join(' ')); };
  const small = async where => { const bad = await p.evaluate(() => [...document.querySelectorAll('#spList button, #list button, #listHead button, #tabs button')].filter(e => e.offsetParent).map(e => [e, e.getBoundingClientRect()]).filter(([, r]) => r.height < 38 || r.width < 40).map(([e, r]) => `${e.className || e.dataset.tab || e.id} ${Math.round(r.width)}x${Math.round(r.height)}`).slice(0, 6)); if (bad.length) console.log(size, where, 'small tap targets:', bad.join(' | ')); };
  await p.goto(s.url); await p.waitForFunction(() => window.__app?.ready);
  await p.setInputFiles('#filePick', Object.values(fx)); await p.waitForFunction(() => window.__app.lastReport);
  await p.click('.row[data-id] >> nth=0 >> [data-act=like]'); await p.click('.row[data-id] >> nth=2 >> [data-act=like]');
  await p.click('#openSettings'); await p.fill('#spClientId', '0123456789abcdef0123456789abcdef'); await p.click('#spConnect');
  await p.waitForFunction(() => window.__app?.ready && window.__app.spotify.connected());
  await p.click('#note');                                       // the "Spotify is connected" message would cover the list
  await p.click('#openLibrary'); await p.waitForSelector('#spTab[aria-current=true]'); await shot('1-home-first');
  await p.fill('#search', 'neon'); await p.waitForSelector('#spList .row[data-sp]'); await shot('2-results'); await overflow('results'); await small('results');
  await p.click('#spList .row[data-sp] >> nth=1 >> .rowmain'); await p.click('#spList .row[data-sp] >> nth=1 >> [data-act=like]');
  await p.click('#spList .row[data-sp] >> nth=3 >> [data-act=like]'); await p.click('#spList .row[data-sp] >> nth=2 >> .rowmain');
  await p.locator('#spList [data-more=tracks]').scrollIntoViewIfNeeded(); await p.evaluate(() => { document.getElementById('spList').scrollTop += 150; }); await shot('3-results-more');
  await p.click('#spList [data-more=tracks]'); await p.waitForFunction(() => document.querySelectorAll('#spList .row[data-sp]').length === 20);
  await p.evaluate(() => { const l = document.getElementById('spList'); l.scrollTop = l.scrollHeight; }); await shot('4-results-end'); await overflow('results end');
  await p.click('#spList [data-artist=a1]'); await p.waitForSelector('#spList .pagehead'); await p.waitForSelector('#spList .row[data-sp]'); await shot('5-artist'); await overflow('artist'); await small('artist');
  await p.locator('#spList [data-album=b3]').scrollIntoViewIfNeeded(); await p.evaluate(() => { document.getElementById('spList').scrollTop += 200; }); await shot('6-artist-albums');
  await p.click('#spList [data-album=b1]'); await p.waitForSelector('#spList .row[data-sp]'); await shot('7-album'); await overflow('album'); await small('album');
  await p.click('#spList [data-playall]'); await p.click('#spList .row[data-sp] >> nth=4 >> .rowmain'); await shot('8-album-playing');
  await p.fill('#search', ''); await p.waitForSelector('#spList .sec'); await shot('9-home-recent'); await overflow('home');
  await p.click('[data-tab=liked]'); await shot('10-liked'); await overflow('liked'); await small('liked');
  await p.click('[data-tab=songs]'); await shot('11-my-songs');
  await ctx.close();
}
await b.close(); s.close();
