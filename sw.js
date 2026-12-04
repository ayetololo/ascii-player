// Offline shell. Bump CACHE whenever any listed file changes, or installed
// apps keep running the old files. The library (IndexedDB) is never touched here.
const CACHE = 'ascii-player-v8';
const FILES = ["./","analyze.js","app.css","app.js","apple-touch-icon.png","backup.js","beats.js","db.js","icon-192.png","icon-512.png","importer.js","index.html","jsmediatags.min.js","levels.js","lrc.js","lyrics.js","manifest.webmanifest","meta.js","player.js","queue.js","spanalysis.js","spectrum.js","splists.js","spotify.js","spotifyplayer.js","synth.js","ui-art.js","ui-icons.js","ui-library.js","ui-lyricsview.js","ui-spotifyview.js","visuals-cover.js","visuals-engine.js","visuals-flame.js","visuals-heart.js","visuals-horizon.js","visuals-pulsar.js","visuals-rain.js","visuals-rose.js","visuals-signal.js","visuals-signal2.js","visuals-void.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('ascii-player-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;   // lyrics lookups go straight to the network
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).catch(() =>
      e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))
  );
});
