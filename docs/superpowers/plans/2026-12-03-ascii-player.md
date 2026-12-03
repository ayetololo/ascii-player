# ASCII Player Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An installable, offline web app for iPhone and PC that plays the user's own song files with animated ASCII visuals, lyrics, and a library.

**Architecture:** Static site, plain ES modules, no build step. Pure logic (queue, LRC, search, backup format) lives in dependency-free modules tested with `node --test`. Browser modules (IndexedDB, audio, canvas, UI) are covered by a Playwright smoke test against a local static server. A service worker caches the app shell for offline use.

**Tech Stack:** HTML/CSS/JS modules; IndexedDB; `<audio>` + Media Session; Canvas 2D; Service Worker; vendored `jsmediatags` 3.9.7 (tags); Node test runner; Playwright (pre-installed, Chromium).

**Spec:** `docs/superpowers/specs/2026-12-03-ascii-player-design.md`

## Global Constraints

- No framework, no build step, no CDN at runtime: everything the app loads is in the repo (fonts included or system monospace fallback).
- No network requests except loading the app itself and the lrclib.net lyrics lookup (switchable, default on).
- Palette: black `#040405`, text `#eceef4`, dim `#6b6f7e`, accent red `#ff2b3d`; green only on the rose stem/leaves. No green text.
- Interface: art screen (canvas, mode menu, one now-playing line) and a separate plain library screen. No banners, suggestions, pop-ups.
- Background playback on iOS outranks visuals: audio analysis must never be on the playback path on iOS (SIGNAL falls back to simulated there).
- App updates never touch the library database; DB schema is versioned (`DB_VERSION = 1`).
- All paths relative (app is served from `/ascii-player/` on GitHub Pages).
- Targets: iOS 26 Safari installed web app; Chrome/Edge on PC. Must-play formats: MP3, M4A/AAC, FLAC, WAV.
- Visual renderers are ported from `/home/user/ascii-player-demo/index.html`.

## Review Focus

1. File with no tags and an awkward name (`03 - track (1).mp3`, `.MP3`) → imported with a readable title from the file name, artist "Unknown artist".
2. Same file imported twice → one library entry, reported as "already in library".
3. File the browser cannot decode (or a non-audio file) → listed by name in the import report, nothing stored.
4. Deleting the song that is playing, or the last song in the queue → playback moves on or stops cleanly; no dead entries in queue or playlists.
5. Lyrics lookup offline, failing, or without a match → lyrics view says "No lyrics found", playback unaffected, retried on a later online play.

---

## File Structure

```
index.html                 app shell: #art screen, #library screen, #lyrics panel
manifest.webmanifest, sw.js, icons/
css/app.css
js/queue.js                pure: queue, shuffle, repeat
js/lrc.js                  pure: LRC parsing, active line
js/meta.js                 pure: filename fallback, search, song key, sorting/grouping
js/backup.js               pure: export/import format for playlists + likes
js/db.js                   IndexedDB wrapper
js/importer.js             files -> tags -> duration -> db, import report
js/player.js               audio element, Media Session, events
js/lyrics.js               embedded / sidecar / lrclib, cache
js/visuals/engine.js       canvas grid, frame loop, mode registry
js/visuals/{rose,signal,rain,void,cover}.js
js/ui/{art,library,lyricsview}.js
js/app.js                  wiring, persisted settings
vendor/jsmediatags.min.js
tests/unit/*.test.js       node --test
tests/e2e/smoke.spec.js    Playwright; tests/e2e/serve.js static server; tests/e2e/fixtures.js makes WAV files
```

---

### Task 1: Pure logic — queue, LRC, metadata helpers, backup format

**Files:** Create `package.json` (`"type":"module"`, scripts `test:unit` = `node --test tests/unit/`), `js/queue.js`, `js/lrc.js`, `js/meta.js`, `js/backup.js`, `tests/unit/{queue,lrc,meta,backup}.test.js`.

**Interfaces (Produces):**
- `queue.js`: `createQueue()` → `{ set(ids, startIndex), current(), next({auto}), prev(), add(id), remove(id), setShuffle(bool, rng=Math.random), setRepeat('off'|'all'|'one'), state() }`. `current()` returns id or `null`. `next({auto:true})` honours repeat `'one'` (same id); manual `next()` always advances. At the end with repeat `'off'` → `null`. `state()` → `{ids, index, shuffle, repeat}`; `ids` is play order. Turning shuffle on keeps the current song first and shuffles the rest; turning it off restores original order at the current song.
- `lrc.js`: `parseLrc(text)` → `{synced: boolean, lines: [{t: seconds|null, text}]}` (handles `[mm:ss.xx]`, multiple timestamps per line, `[ar:]`-style metadata lines skipped, plain text → `synced:false`); `activeLine(lines, t)` → index or `-1`.
- `meta.js`: `titleFromFilename(name)` (strip extension, leading track numbers, ` (1)` copy suffixes, underscores→spaces); `songKey({name,size,lastModified})` → string; `normalize(s)` (lowercase, strip diacritics); `searchSongs(songs, query)` (all query words must match title/artist/album, normalized); `groupBy(songs, 'album'|'artist')` → sorted `[{name, songs}]` with album songs ordered by track number then title; `baseName(name)`.
- `backup.js`: `exportBackup({songs, playlists, liked})` → JSON string `{app:'ascii-player', v:1, playlists:[{name, tracks:[{title,artist,album,duration}]}], liked:[…]}`; `importBackup(json, songs)` → `{playlists:[{name, songIds}], liked:[ids], missing: number}` matching by normalized title+artist (album as tie-breaker); throws `Error('Not an ASCII Player backup')` on a foreign file.

- [ ] Step 1: Write the four test files. Must include: queue end-of-list with each repeat mode; shuffle on/off keeps current; `remove` of current song advances to the following one, removing the only song leaves `current() === null` (Review Focus 4); LRC with `[00:12.50][01:02.00]Line`, metadata lines, plain text; `titleFromFilename('03 - My_Song (1).MP3') === 'My Song'` (Review Focus 1); `searchSongs` diacritics (`'beyonce'` finds `'Beyoncé'`); backup round trip and foreign-file rejection.
- [ ] Step 2: `npm run test:unit` → fails (modules missing).
- [ ] Step 3: Implement the four modules.
- [ ] Step 4: `npm run test:unit` → all pass.
- [ ] Step 5: Commit.

### Task 2: Storage and import

**Files:** Create `js/db.js`, `js/importer.js`, `vendor/jsmediatags.min.js` (from npm `jsmediatags@3.9.7/dist/`), minimal `index.html` + `js/app.js` exposing modules for the e2e test, `tests/e2e/{serve.js,fixtures.js,smoke.spec.js}`; add script `test:e2e`.

**Interfaces (Produces):**
- `db.js`: `openDb()`; stores `songs` (key `id`, record `{id, key, title, artist, album, track, duration, size, addedAt, hasCover, lyricsState}`), `audio` (`id` → Blob), `covers` (`id` → Blob), `lyrics` (`id` → `{source, text}`), `playlists` (`{id, name, songIds}`), `kv` (settings, `liked` array). Functions: `allSongs()`, `getAudio(id)`, `getCover(id)`, `putSong(rec, audioBlob, coverBlob?)`, `updateSong(id, patch)`, `deleteSong(id)` (also removes audio/cover/lyrics and the id from every playlist and from liked), `playlists()`, `savePlaylist(p)`, `deletePlaylist(id)`, `kvGet(k, dflt)`, `kvSet(k, v)`, `getLyrics(id)`, `putLyrics(id, rec)`, `storageEstimate()` → `{usage, quota}`.
- `importer.js`: `importFiles(fileList, onProgress)` → `{added: [song], duplicates: [name], failed: [{name, reason}], lyricsAttached: number}`. Pipeline per audio file: duplicate check by `songKey`; quota check (`size` > `quota - usage - 20MB` → failed "Not enough space", and stop importing further files); decode check by loading into a detached `<audio>` (error or no duration within 8 s → failed "Can't be played on this device"); tags via jsmediatags (title/artist/album/track/picture/lyrics), fallbacks `titleFromFilename`, `'Unknown artist'`, `'Unknown album'`; store. `.lrc`/`.txt` files in the same selection attach as lyrics (`source:'file'`) to the audio file with the same `baseName`. Calls `navigator.storage.persist()` once.

- [ ] Step 1: e2e harness: `serve.js` serves repo root on a free port; `fixtures.js` writes 1-second sine WAVs with given names to a temp dir; smoke test "import": select `a.wav`, `03 - My_Song (1).wav`, `notes.pdf` (garbage bytes) → report has 2 added, 1 failed naming `notes.pdf`; second import of `a.wav` → 1 duplicate (Review Focus 1–3); reload → `allSongs()` still length 2.
- [ ] Step 2: Run → fails.
- [ ] Step 3: Implement `db.js`, `importer.js`, minimal shell.
- [ ] Step 4: Run → passes. Commit.

### Task 3: Player and art screen

**Files:** Create `js/player.js`, `js/visuals/engine.js`, `js/visuals/{rose,signal,rain,void,cover}.js`, `js/ui/art.js`, `css/app.css`; extend `index.html`, `js/app.js`, smoke test.

**Interfaces:**
- Consumes: `createQueue`, db functions.
- Produces `player.js`: `createPlayer({db, queue})` → `{playIds(ids, startIndex), toggle(), next(), prev(), seek(sec), on(evt, fn), state()}`; events `'track'` (song|null), `'time'` ({pos, dur}), `'playing'` (bool). One `<audio>` element fed by `URL.createObjectURL(blob)` (revoke previous). `ended` → `queue.next({auto:true})`. Media Session: metadata (title, artist, album, cover as blob URL), handlers play/pause/previoustrack/nexttrack/seekto, `setPositionState`. If the current song's audio is missing/unplayable, skip to next (max one full cycle), then stop.
- Produces `engine.js`: `createEngine(canvas)` → `{setMode(name), modes(), setEnergy(0..1), setLevels(fn|null), setCover(ImageBitmap|null), start(), stop()}`. Mode module shape: `export default { name, render(grid, t, ctx) }` where `grid = {cols, rows, cw, ch, W, H, put(i, brightness, glyphIndex, tint)}` and `ctx = {energy, levels, cover}`. Loop pauses when `document.hidden`. Honour `prefers-reduced-motion` (static frame).
- `signal.js`: uses `ctx.levels()` (array 0..1) when provided, else the demo's simulated bars. `app.js` provides levels via Web Audio `AnalyserNode` only when not iOS (`/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform))` → no analyser).
- `cover.js`: downsample `ctx.cover` to the grid, glyph by luminance, tint red for the brightest band; no cover → falls back to rose.
- `art.js`: mode menu (ROSE, SIGNAL, RAIN, VOID, COVER; persisted in `kv` `mode`), now-playing line (title — artist, 2px red progress line that seeks on click/tap, prev/play/next), buttons to open Library and Lyrics, empty state when the library is empty: "No songs yet" + "Add songs" button.

- [ ] Step 1: Extend smoke test: after import, start playback from song 1 → `'playing'` true and `pos` advances; `next()` changes title; at end of last song with repeat off playback stops; mode menu click switches mode and survives reload; canvas has non-black pixels in every mode.
- [ ] Step 2: Run → fails. Step 3: Implement. Step 4: Run → passes. Commit.

### Task 4: Library screen

**Files:** Create `js/ui/library.js`; extend `index.html`, `css/app.css`, `js/app.js`, smoke test.

**Behaviour:** Tabs Songs / Albums / Artists / Playlists / Liked; search box filters the current tab's songs; tapping a song plays it with the visible list as the queue; row menu: Play next, Add to playlist…, Like/Unlike, Edit (title/artist/album), Delete (inline confirm row, not `confirm()`); Queue view with remove; shuffle and repeat toggles; "Add songs" (file input `multiple`, `accept="audio/*,.lrc,.txt,.flac,.m4a"`; on PC an extra "Add folder" using `webkitdirectory`); import report panel; footer line "N songs · X MB used of Y"; one-time note at first import: "Songs are copied into the app on this device. Deleting the app icon deletes these copies, so keep your original files."

- [ ] Step 1: Extend smoke test: search narrows list; create playlist, add song, it appears; like shows in Liked; edit title persists after reload; delete the playing song → player moves to next song, song gone from playlist and Liked (Review Focus 4).
- [ ] Step 2–4: fail → implement → pass. Commit.

### Task 5: Lyrics

**Files:** Create `js/lyrics.js`, `js/ui/lyricsview.js`; extend smoke test.

**Interfaces:** `lyricsFor(song, {online: navigator.onLine, enabled})` → `{source: 'embedded'|'file'|'lrclib'|'none', parsed}`. Order: cached `lyrics` record → embedded tag text (stored at import) → if enabled and online, `GET https://lrclib.net/api/get?track_name=&artist_name=&album_name=&duration=` (prefer `syncedLyrics`, else `plainLyrics`; on 404 retry `/api/search?track_name=&artist_name=` first hit), cache result; failures and misses are **not** cached as permanent (`lyricsState: 'miss'` with timestamp, retried after 24 h online). View: full-screen panel over the art, current line white, others dim, auto-scroll for synced lyrics, tap a line to seek; "No lyrics found" otherwise. Setting "Look up lyrics online" in the library footer (kv `lyricsOnline`, default `true`).

- [ ] Step 1: Unit test for the lrclib response chooser (synced preferred). Smoke test: import `a.wav` + `a.lrc` → lyrics view shows lines and the active line changes during playback; with route to lrclib aborted → "No lyrics found" and playback continues (Review Focus 5); with a mocked lrclib response → lines shown and cached (second open makes no request).
- [ ] Step 2–4: fail → implement → pass. Commit.

### Task 6: Backup, PWA shell, offline

**Files:** Create `manifest.webmanifest`, `sw.js`, `icons/` (192, 512, apple-touch 180; ASCII rose on black, rendered once with Playwright from the rose renderer); extend library UI with Export / Import buttons; extend smoke test.

**Details:** Manifest `display: standalone`, `background_color`/`theme_color` `#040405`, `start_url: "./"`, `scope: "./"`. `index.html` gets `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style: black-translucent`, apple-touch-icon, safe-area padding. `sw.js`: versioned cache `ascii-player-v<N>` precaching every app file (list in one array), cache-first for same-origin GETs, no caching of lrclib; on activate delete old caches; new worker takes over on next launch (no forced reload mid-song). Export downloads `ascii-player-backup.json` (via `<a download>` blob; on iOS falls back to `navigator.share` with a File); Import reads the file and reports "N playlists, M liked, K songs not on this device".

- [ ] Step 1: Smoke test: export then import on a fresh profile with the same songs restores playlist and likes; importing a random JSON shows "Not an ASCII Player backup"; with the service worker active, set the browser context offline and reload → app loads, library intact, a song plays.
- [ ] Step 2–4: fail → implement → pass. Commit.

### Task 7: Publish

- [ ] Add `README.md` (what it is, how to install on iPhone: Safari → Share → Add to Home Screen; on PC: Chrome/Edge install icon), `.nojekyll`.
- [ ] Push to the user's `ascii-player` repository, enable GitHub Pages from the default branch root, confirm `https://<username>.github.io/ascii-player/` loads and installs. Blocked until the user connects GitHub.
- [ ] Hand the user an iPhone test checklist: install, import from Files, play with screen locked, lock-screen controls, airplane mode, each visual mode, lyrics.
