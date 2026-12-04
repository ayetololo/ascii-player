// Offline shell. Bump CACHE whenever any listed file changes, or installed
// apps keep running the old files. The library (IndexedDB) is never touched here.
const CACHE = 'ascii-player-v8';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/analyze.js', 'js/app.js', 'js/backup.js', 'js/db.js', 'js/importer.js', 'js/levels.js', 'js/lrc.js', 'js/lyrics.js',
  'js/meta.js', 'js/player.js', 'js/queue.js', 'js/beats.js', 'js/spanalysis.js', 'js/spectrum.js', 'js/splists.js', 'js/spotify.js', 'js/spotifyplayer.js', 'js/synth.js',
  'js/ui/art.js', 'js/ui/icons.js', 'js/ui/library.js', 'js/ui/lyricsview.js', 'js/ui/spotifyview.js',
  'js/visuals/cover.js', 'js/visuals/engine.js', 'js/visuals/flame.js', 'js/visuals/heart.js', 'js/visuals/horizon.js', 'js/visuals/pulsar.js', 'js/visuals/rain.js',
  'js/visuals/rose.js', 'js/visuals/signal.js', 'js/visuals/signal2.js', 'js/visuals/void.js',
  'vendor/jsmediatags.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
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
