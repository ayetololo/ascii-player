# ASCII Player — handoff

Last updated: 2026-12-03 (end of the first working day). Read this first, then
`docs/superpowers/specs/2026-12-03-ascii-player-design.md` for the original design.
This file is in a public repository: keep personal details out of it.

## What this is

A personal music player for one person, on their iPhone (most important) and
Windows PC. Black screen, animated ASCII art, red accents. It is an installable
web app (PWA): static files, plain JavaScript modules, no build step, no server.

- Live app: https://ayetololo.github.io/ascii-player/ — **this address must never change**
  (a new address means an empty library on every device).
- Repository: `ayetololo/ascii-player`, public.
  - `main` = what GitHub Pages serves: a flat, single-folder copy of the app. Never edit it by hand.
  - `source` = the real project (this branch). Work here.
- Publishing: `tools/publish.sh "message"` (tests, builds the flat copy, commits it onto `main`, pushes).
  Bump `CACHE` in `sw.js` on every publish or installed apps keep old files.
  After publishing, compare the live files with the build (GitHub Pages takes about a minute).

## The person

- Not technical. Works from an iPhone (iOS 26.6); also has a Windows PC with Edge. Has Spotify Premium.
- Wants plain language, concrete steps ("tap this, then that"), and to see results rather than plans.
- Taste: mostly black, "hackerish" but **never green text**, futuristic, a little red. Loves ASCII art,
  the rose most of all (red bloom, green stem). Interface must stay simple: no promo clutter.
- Feedback so far: first library was "a bit too much" (fixed: three tabs + settings panel); bottom controls
  were too small (fixed); wanted "way way better" and more detailed art (done); liked the sun-and-mountains
  scene but said it "completely changed the concept" of SIGNAL, so it became its own mode (HORIZON) and
  SIGNAL went back to mirrored bars, improved.
- Offline playback is mandatory for their own files. They would like the app to replace Spotify.
- They were disappointed that it is a web app ("I thought it was an actual app, it takes a lot of memory").
  Explained: native iPhone app needs a Mac and a paid Apple account; a packaged PC program uses the same engine.
  Offer made: make it lighter (for example a slower animation rate) if they report a number. No answer yet.

## What exists (all published)

- Own song files: import (files; folders on PC), IndexedDB storage, offline shell (service worker),
  lock-screen controls, queue/shuffle/repeat, playlists, likes, export/import of playlists and likes.
- Library: search, SONGS / ARTISTS / PLAYLISTS (liked songs are the first playlist), PLAY and SHUFFLE,
  per-song menu (play next, add to playlist, edit name, delete), settings panel.
- Now playing: big drawn controls, like button, progress bar with times, lyrics panel.
- Lyrics: embedded, sidecar `.lrc/.txt`, or lrclib.net (looked up quietly when a song starts, cached).
  "Artist - Title" file names are split into artist and title.
- Art modes: ROSE, SIGNAL (mirrored spectrum), HORIZON (sun, mountains, road), RAIN, VOID, COVER.
  Glyph-sheet renderer (`js/visuals/engine.js`), small cells, 70-step ramp, frame skipping on slow devices.
- Visuals follow the real music: each stored song is decoded once off the playback path
  (`js/analyze.js`, `js/spectrum.js`) into a 24-band, 30 fps table kept in IndexedDB. A guard switches
  measuring off if the app was killed twice while measuring (`measuring` counter in the kv store).
- Install help: an INSTALL APP button (top of the art screen and in settings), shown only in a browser tab.
- Spotify section (online only): the person pastes their own Spotify Client ID in settings, logs in (PKCE,
  no secret), then searches songs/artists/albums under LIBRARY → SPOTIFY. Playback tries Spotify's in-browser
  player first (`js/spotifyplayer.js`); if that is unavailable it remote-controls an open Spotify app.
  `deck` in `js/app.js` merges the two sources (device songs, Spotify) for the screens.

## Verified, and not verified

Verified here (desktop Chromium, automated): `npm test` = 43 unit tests + 9 browser sections, including a
simulated Spotify (login redirect, token exchange, search, in-app playback, fallback to a remote device).
Upgrade from the first published version keeps songs and likes (`tools/dev/upgrade.mjs`).
Live files matched the tested build after the last publish.

Reported working by the person on the iPhone (first version only): playback, auto-advance, locked-screen
playback and controls, airplane mode.

**Not verified by anyone yet — ask the person:**

1. iPhone, version 2: does music keep playing with the screen locked, especially in the first seconds of a
   song never played before (that is when the song is measured)?
2. iPhone: do lyrics show up now?
3. iPhone: is the art smooth, mainly SIGNAL and HORIZON?
4. Spotify with the real service has never run. Unknowns on iPhone: does the login return to the installed
   app or get stuck in Safari; does sound start inside the app; does it survive the screen locking.
   They had not yet created the Spotify developer app when we stopped (steps are in the app: SETTINGS → Spotify → HOW).
5. PC: they could not find Edge's install menu. The site passes Chromium's install checks; the in-app
   button was added for this. Whether Edge on their PC installs it is unknown (a managed PC can block it).

## Next steps, in order

1. Collect the answers above and fix what they show. Likely follow-ups: if Spotify in-app playback fails or
   stops on lock on iPhone, improve the remote-control path (device picker, clearer messages).
2. Their open wish: syncing songs/playlists between phone and PC ("stage 2" in the design; not started;
   they use no cloud storage).
3. Possibly: lighter mode for memory/CPU; a packaged PC program only if they still want it after the explanation.
4. Small known gaps: unmatched `.lrc/.txt` files are not reported at import; duplicate detection relies on a
   stable `lastModified` on iOS; lock-screen artwork via blob URL may not show; `importing` flag in
   `js/app.js` is not reset if an import throws.

## Rules that apply to this project

- Never build anything that rips or downloads music, or gets around Spotify's protection. Offline Spotify is
  not possible legally; say so plainly when it comes up.
- Spotify developer rules: do not alter album covers (COVER mode must never ASCII-fy Spotify artwork), link
  tracks back to Spotify, personal non-commercial use only. One grey area was disclosed to the person: the
  policy forbids synchronising recordings with "visual media"; the art does not follow Spotify audio.
- No Web Audio on the playback path on iPhone (it can stop playback when the screen locks). Offline decoding
  for measuring is separate and guarded.
- The person must never be asked to send passwords, tokens or a Spotify client secret in chat.
- Do not put model identifiers in commits or files. Do not open pull requests unless asked.

## Working here

- `npm test` runs everything; `node tests/e2e/smoke.spec.js <section>` runs one browser section
  (import, player, library, lyrics, backup, offline, review, v2, spotify).
- Write a failing test first for behaviour changes; look at screenshots for anything visual:
  - `node tools/dev/art.mjs <out-dir> rose,signal,horizon,rain,void` — art modes on phone and PC sizes, with fps.
  - `node tools/dev/ui.mjs <out-dir>` — every library/now-playing screen.
  - `node tools/dev/sp.mjs <out-dir>` — Spotify screens against a simulated Spotify.
  - `node tools/dev/checkflat.mjs <flat-dir>` — the flat copy loads, imports, plays offline.
  - `node tools/dev/upgrade.mjs <v1-flat-dir> <new-flat-dir> <scratch-dir>` — upgrade keeps the library
    (build the v1 flat copy from the commit "tools: write a single-folder copy…" with `tools/flat.mjs`).
  - `node tools/dev/install.mjs <url>` — Chromium's installability verdict; `livebtn.mjs` checks the live button.
- Everything was tested in Chromium only. Nothing has run on WebKit; the person is the iPhone tester.
- Cloud-session notes from the first day: pushing to this repository works once the Claude GitHub App is
  installed on it (it is). `ayetololo.github.io` and `raw.githubusercontent.com` were reachable;
  `developer.spotify.com`, `api.spotify.com` and `accounts.spotify.com` were not, so Spotify facts came from
  web search and must be re-checked against the official pages when in doubt.

## Spotify facts gathered (December 2026, from web search; re-verify before relying on them)

- The Web Playback SDK docs list iOS Safari as supported (Premium required); community reports about
  background/locked playback on iPhone conflict.
- Development Mode since February 2026: app owner needs Premium, at most 5 allowlisted users, search limit
  max 10, several browse/bulk endpoints removed. Player endpoints were not confirmed either way.
- Spotify's native iOS toolkit controls the installed Spotify app, so a native app would not remove the need
  for Spotify on the phone.
