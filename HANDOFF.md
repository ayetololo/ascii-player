# ASCII Player — handoff

Last updated: 2026-12-04 (second working day, versions 3 and 4 published). Read this first, then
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
- Day 2 feedback: asked for more art modes "which are very very good", a library that is "way better and not
  as complicated" with "a bit of satisfaction", covers for Spotify songs, visuals that work on Spotify songs.
  Said do NOT change SIGNAL: the balanced version ("heavy sounds should feel heavy but not every beat should
  push it up all the way", "way way cooler") must be a separate mode (SIGNAL 2). HORIZON: the mountains
  "look glitchy" when they reach the camera, "black lines on the sun", and its music reactivity should be
  "crazier" (all three addressed). Still says they "can't download the actual apps" on either device.
- After version 3 (same day): "i dont like the ascii art getting bigger because of performance issues, it destroys
  the purpose" (automatic coarsening removed; LIGHT now only lowers the frame rate); SIGNAL 2 "a bit too bloated
  and too much" (slimmed to thin strokes); wants Spotify covers "also in ascii art" with a setting to switch
  (done, knowing Spotify's design rules say not to alter artwork: told plainly, their choice); the glow around
  the cover "not as aggressive" and matching the song "way way more"; "i cant like spotify songs"; Spotify search
  should be "the main thing and local songs the second option"; more results, artist and album pages "basically
  like spotify but in our style". Repeated twice: SIGNAL on Spotify songs "doesnt work at all like the local
  songs" — this matters most to them (see the real-beat route below; a full match is impossible on iPhone).
- Offline playback is mandatory for their own files. They would like the app to replace Spotify.
- They were disappointed that it is a web app ("I thought it was an actual app, it takes a lot of memory").
  Explained: native iPhone app needs a Mac and a paid Apple account; a packaged PC program uses the same engine.
  Offer made: make it lighter (for example a slower animation rate) if they report a number. No answer yet.

## What exists (all published)

- Own song files: import (files; folders on PC), IndexedDB storage, offline shell (service worker),
  lock-screen controls, queue/shuffle/repeat, playlists, likes, export/import of playlists and likes.
- Library (redesigned on day 2, Spotify-first since version 4): search, one row of chips. With Spotify
  connected it opens on SPOTIFY and reads SPOTIFY, LIKED, MY SONGS, ARTISTS, playlists, + PLAYLIST (offline it
  opens on MY SONGS); not connected: ALL, LIKED, ARTISTS as before. Big PLAY and SHUFFLE, only the list scrolls.
  The top-left button of the library is CLOSE (the Spotify pages have their own < BACK). A song's ··· opens a sheet
  that slides up (play next, add to playlist, new playlist, edit name, delete). Small pleasures: dancing bars
  on the playing row, heart pop, rows gliding in, title that types itself in, ASCII import progress bar.
- Now playing: big drawn controls, like button, progress bar with times, small cover picture, lyrics panel
  (lines fade out before the controls; the panel scrolls only itself, never the page).
- Lyrics: embedded, sidecar `.lrc/.txt`, or lrclib.net (looked up quietly when a song starts, cached).
  "Artist - Title" file names are split into artist and title.
- Art modes: ROSE, SIGNAL (mirrored spectrum, left as the person likes it), SIGNAL 2 (mirrored up and down,
  echoes, squared dynamics: only heavy hits reach the edge, turn red and send a shockwave), HORIZON (sun,
  mountains, road; beats travel down the road), PULSAR (stacked ridgelines), FLAME, HEART, RAIN, VOID, COVER.
  Glyph-sheet renderer (`js/visuals/engine.js`), small cells, 70-step ramp, frame skipping on slow devices.
  The engine gives every mode `ctx.level(p)`, `ctx.bass`, `ctx.kick` (hard low hit), `ctx.loud`.
- Visuals follow the real music: each stored song is decoded once off the playback path
  (`js/analyze.js`, `js/spectrum.js`) into a 24-band, 30 fps table kept in IndexedDB. A guard switches
  measuring off if the app was killed twice while measuring (`measuring` counter in the kv store).
- Spotify songs: the art tries three ways to follow the real music, in this order (`prepareSpotifyEnvelope`
  in `js/app.js`; the result is shown under SETTINGS → Spotify, `#spArtNote`):
  1. the same song exists as an own, measured file (`sameSong` in `js/meta.js`: title, first artist, length
     within 4 s) → its stored table is used;
  2. Spotify's audio-analysis data (`js/spanalysis.js` turns it into the same table). Spotify refuses this
     (403) to apps registered since 2024-11-27, so for this person it will almost certainly say no;
  3. the song's real beat times from the open databases MusicBrainz + AcousticBrainz (`js/beats.js`): found
     by ISRC (`external_ids.isrc`) or by title/artist/length, then the pattern's drum lands on every real beat
     and the loudness tilt comes from the measurement. Both APIs were alive and browser-readable (CORS) on
     2026-12-04; AcousticBrainz stopped collecting in 2022, so newer songs are missing. Results (also misses)
     are kept in kv `spBeats` (last 120 songs). Sections/quiet parts are still invented;
  4. otherwise a music-like pattern from `js/synth.js` (tempo, drums, sections derived from the track id).
     It is not the real sound.
  On computers only: SETTINGS → "Art listens to Spotify songs" uses the microphone (`createMicLevels` in
  `js/levels.js`) so the art follows what the speakers play. Not offered on iPhone (the microphone changes
  the audio session there and is cut off when the app is in the background).
- Performance: the engine measures its own draw cost and skips frames (every 2nd or 3rd) when a mode is too
  slow. It never makes the characters bigger (the person rejected that). SETTINGS → "Art detail" FULL / LIGHT
  (LIGHT = half frame rate, same characters; kv key `detail`).
- Spotify covers: small untouched pictures next to the title and in lists. COVER mode draws the cover as
  characters by default (SETTINGS → "Spotify covers" ASCII / PICTURE, kv `coverAscii`; the picture is read from
  i.scdn.co, which allows it) with a calm, smoothed glow around it; PICTURE lays the untouched picture on top.
  Dark covers are stretched to the full character range (`engine.setCover`). Songs link to Spotify either way.
- Install help: an INSTALL APP button (top of the art screen and in settings), shown only in a browser tab.
- Spotify browsing (`js/ui/spotifyview.js`, `js/splists.js`): home = RECENT (last 30 played here, kv
  `spRecent`); search results with MORE SONGS / ARTISTS / ALBUMS (10 per request with `offset`, the limit for
  development-mode apps); artist page (songs via search `artist:"name"` because the top-tracks endpoint is gone,
  albums and singles with year); album page (cover, PLAY, numbered tracks). Hearts on every Spotify row and on
  the now-playing bar; liked Spotify songs live in kv `spLiked` (not in Spotify's own library), show first
  under LIKED, and travel in the backup file (`spotifyLiked`). PLAY on LIKED starts the Spotify likes when
  there are any and there is internet. Not done: Spotify songs in playlists.
- Spotify section (online only): the person pastes their own Spotify Client ID in settings, logs in (PKCE,
  no secret), then searches songs/artists/albums under LIBRARY → SPOTIFY (searching your own songs also offers the same search on Spotify). Playback tries Spotify's in-browser
  player first (`js/spotifyplayer.js`); if that is unavailable it remote-controls an open Spotify app.
  `deck` in `js/app.js` merges the two sources (device songs, Spotify) for the screens.

## Verified, and not verified

Verified here (desktop Chromium, automated): `npm test` = 71 unit tests + 9 browser sections, including a
simulated Spotify (login redirect, token exchange, search, in-app playback, fallback to a remote device).
Upgrade from the first published version keeps songs and likes (`tools/dev/upgrade.mjs`).
Live files matched the tested build after the last publish.

Reported working by the person on the iPhone: playback, auto-advance, airplane mode, locked-screen playback
and controls (also in version 2), Spotify connected and working at least by remote control (a song tapped in
the Spotify app shows up in ASCII Player).

**Not verified by anyone yet — ask the person:**

1. Installing: they say they still cannot get "the actual app" on iPhone or PC. Unknown what they see. Ask
   exactly what happens after tapping INSTALL APP on each device (does a list of steps open, or a browser
   prompt?) and which app the page is open in. The help now warns when the page is inside another app's
   browser and offers COPY LINK.
2. iPhone: do lyrics show up now, and do they stay clear of the play controls? (They overlapped on phone and
   PC; could not be reproduced in Chromium, fixed on suspicion: `scrollIntoView` replaced, fade masks added.)
3. iPhone: are the new modes smooth (ROSE, SIGNAL 2 and HORIZON are the heaviest)? Does LIGHT help?
4. Spotify on iPhone: does sound play inside the app, or only through the Spotify app? Do covers show?
5. Version 4: do ASCII covers appear for Spotify songs; does the art move on the beat for songs the note under
   SETTINGS → Spotify calls "real beat" (with remote control the position is polled every 2.5 s and eased, so
   it may sit slightly early or late); do MORE SONGS and the artist/album pages work against the real Spotify
   (search `offset`, `artist:"name"` search and `/albums/{id}/tracks` paging were only tested against a
   simulated Spotify).

## Next steps, in order

1. Collect the answers above and fix what they show. Likely follow-ups: installing; if Spotify in-app
   playback fails on iPhone, improve the remote-control path (device picker, clearer messages).
2. Their open wish: syncing songs/playlists between phone and PC ("stage 2" in the design; not started;
   they use no cloud storage).
3. Possibly: lighter mode for memory/CPU; a packaged PC program only if they still want it after the explanation.
4. Small known gaps: unmatched `.lrc/.txt` files are not reported at import; duplicate detection relies on a
   stable `lastModified` on iOS; lock-screen artwork via blob URL may not show; `importing` flag in
   `js/app.js` is not reset if an import throws.

## Rules that apply to this project

- Never build anything that rips or downloads music, or gets around Spotify's protection. Offline Spotify is
  not possible legally; say so plainly when it comes up.
- Spotify developer rules: link tracks back to Spotify, personal non-commercial use only. Their design rules also
  say not to alter album covers; the person explicitly asked for ASCII covers anyway and was told about the
  rule (the PICTURE setting is the compliant form). Do not remove the setting or the link. One grey area was disclosed to the person: the
  policy forbids synchronising recordings with "visual media"; by default the art moves to a generated
  pattern (`js/synth.js`), and can follow the person's own copy of the song or the microphone (see above).
- SIGNAL stays as it is unless the person asks otherwise; experiments go into separate modes.
- No Web Audio on the playback path on iPhone (it can stop playback when the screen locks). Offline decoding
  for measuring is separate and guarded.
- The person must never be asked to send passwords, tokens or a Spotify client secret in chat.
- Do not put model identifiers in commits or files. Do not open pull requests unless asked.

## Working here

- `npm test` runs everything; `node tests/e2e/smoke.spec.js <section>` runs one browser section
  (import, player, library, lyrics, backup, offline, review, v2, spotify).
- Write a failing test first for behaviour changes; look at screenshots for anything visual:
  - `node tools/dev/art.mjs <out-dir> rose,signal,horizon,rain,void` — art modes inside the app with a measured
    test song, phone and PC sizes, with fps.
  - `node tools/dev/mode.mjs <mode> <out-dir> 3,6,9 [idle]` — one mode by itself, fed by the music-like pattern
    (what Spotify songs get), with draw cost per frame.
  - `node tools/dev/ui.mjs <out-dir>` — every library/now-playing screen.
  - `node tools/dev/sp.mjs <out-dir>` — Spotify screens against a simulated Spotify.
  - `node tools/dev/browse.mjs <out-dir> [phone|pc|narrow]` — Spotify home, results, artist, album, LIKED; warns
    about anything sticking out of the screen or too small to tap.
  - `node tools/dev/checkflat.mjs <flat-dir>` — the flat copy loads, imports, plays offline.
  - `node tools/dev/upgrade.mjs <v1-flat-dir> <new-flat-dir> <scratch-dir>` — upgrade keeps the library
    (build the v1 flat copy from the commit "tools: write a single-folder copy…" with `tools/flat.mjs`).
  - `node tools/dev/install.mjs <url>` — Chromium's installability verdict; `livebtn.mjs` checks the live button.
- Everything was tested in Chromium only. Nothing has run on WebKit; the person is the iPhone tester.
- Cloud environment "ascii-player" (made on day 2) additionally allows musicbrainz.org, acousticbrainz.org and
  i.scdn.co, so the beat lookup and real covers can be tried from here (`curl`; node's fetch does not use the
  proxy).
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
