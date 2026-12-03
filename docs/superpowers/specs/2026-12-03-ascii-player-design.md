# ASCII Player — design

Date: 2026-12-03. Status: draft for approval.

## Intent

A personal music player for one person, on their iPhone (most important) and
Windows/desktop PC, that plays **their own song files fully offline** and looks
like nothing else: black screen, animated ASCII art (a rotating red rose with a
green stem is the signature), red accents, almost no interface.

Why: they wanted "a custom Spotify" that is far cooler visually and free of
promotional clutter. Offline playback turned out to be the hard requirement,
and Spotify does not allow that in third-party apps, so the project became a
player for files the user owns.

## Goals

- Installable on iPhone home screen and on PC without any app store; own icon,
  full-screen, no browser bar.
- Works with no internet once installed and once songs are added.
- Add song files (single, multiple, and on PC whole folders). The app keeps its
  own copy per device.
- Library: songs, albums, artists, playlists, liked songs, search, queue,
  shuffle, repeat.
- Lyrics, time-synced where available.
- Visual modes chosen inside the app: ROSE, SIGNAL, RAIN, VOID, plus COVER
  (the current song's embedded cover art rendered as ASCII). The choice is
  remembered. SIGNAL reacts to the real audio where the platform allows.
- Lock-screen / headphone / media-key controls.
- Costs nothing to run.

## Non-goals

- Spotify or any streaming service; downloading music from anywhere.
- Playing DRM-protected files.
- Recommendations, radio, social features, podcasts.
- Automatic sync between devices (stage 2, designed separately; see below).
- Accounts or logins of any kind.

## Anti-goals (would make it a failure even if it works)

- Clutter: banners, suggestions, pop-ups, settings sprawl. The demo's
  simplicity is the bar: art, one mode menu, one now-playing line; the library
  is a separate plain screen.
- Green-on-black "matrix" look. Palette is black, cold white/grey, red accent;
  green only on the rose's stem and leaves.
- Background playback breaking on iPhone (screen locked, app in background).
  This outranks every visual feature.
- Losing the user's imported library on an app update.

## Constraints

- iPhone means an installed web app (PWA) in Safari/WebKit; no App Store, no Mac.
- Needs HTTPS hosting to be installable and offline-capable. Host: GitHub Pages
  from a public repository on the user's (to-be-created) free GitHub account.
  The repository contains only app code; music never leaves the device.
- No backend server. Everything runs in the browser.
- Formats: whatever the device's browser decodes. Must work: MP3, M4A/AAC,
  FLAC, WAV. Files that cannot be decoded are reported per file on import,
  not silently dropped.
- The developer cannot test on a physical iPhone. The user is the iPhone
  tester; build order must put an installable, playing version in their hands
  early.
- User is non-technical: no setup steps beyond "open link, add to home screen,
  add songs".

## Approaches considered

1. **Installable web app (PWA), static hosting — chosen.** One codebase for
   iPhone and PC, free, no store, updates itself. Trade-off: lives within iOS
   web-app limits (storage managed by the browser, background-audio quirks).
2. **Native apps (Swift for iPhone, desktop app for PC).** Best platform
   integration, but an iPhone app cannot be installed without a Mac and a paid
   Apple developer account, and it doubles the work. Rejected.
3. **PC-only desktop program.** Simplest, but drops the phone, which the user
   ranked first. Rejected.

The user handed over the "how"; approach 1 is the developer's call, accepted
by the user in conversation as "an actual app, not necessarily in the store".

## Decided by the user

- Own files instead of Spotify; offline is mandatory.
- iPhone first; if phone proves impossible, PC only.
- Look: mostly black, hacker-ish but not green text, futuristic, red accents,
  rose as the home screen (red bloom, green stem), modes selectable in-app,
  simplistic interface. Demo approved as "about right":
  https://claude.ai/artifact/8QZSMAJzQJcF1RZdyYvXwK (source:
  `/home/user/ascii-player-demo/index.html` — reuse its renderers).
- Wants lyrics and, eventually, syncing between phone and PC.

## Developer's calls (not user decisions; open to correction)

- Plain HTML/CSS/JavaScript modules, no framework, no build step, so the repo
  is directly servable by GitHub Pages. Third-party code is vendored into the
  repo, not loaded from a CDN (offline requirement).
- Storage: IndexedDB — audio as blobs, metadata/playlists/lyrics as records.
  Request persistent storage on first import. Show used space in the library.
- Playback through a single `<audio>` element plus the Media Session API.
  Audio analysis for SIGNAL must never be wired in a way that stops background
  playback on iOS; if it conflicts, SIGNAL falls back to the simulated
  animation on iPhone.
- Tags (title, artist, album, track number, cover, embedded lyrics) read on
  import with a vendored tag-parsing library covering MP3, M4A and FLAC.
  Missing tags fall back to file name; the user can edit title/artist/album.
- Lyrics sources, in order: lyrics embedded in the file; an `.lrc`/`.txt` file
  imported with the same base name; when online, lookup at lrclib.net (free,
  no key) by title/artist/album/duration, cached for offline. The online lookup
  sends song title and artist to that service, so it has an on/off switch
  (default on) and is the only network request the app makes besides loading
  itself.
- Playlists and likes can be exported to and imported from one file. This is
  the manual stand-in for sync in stage 1.
- Service worker caches the app shell; a new version activates on next launch
  and never touches the library database. Database schema is versioned.
- Automated tests: unit tests for pure logic (queue/shuffle/repeat, LRC
  parsing, search, tag fallback) and a browser smoke test (import a generated
  audio file, play, next, mode switch, reload keeps library).

- Library size target: up to a few thousand compressed songs (MP3/M4A), a few
  GB. The user currently owns no song files, so the library starts small.
  Import checks free quota first and refuses, with a clear message, rather
  than half-importing. Large lossless collections are out of scope.
- Library loss: iOS deletes an installed web app's data when its home-screen
  icon is deleted, and may reclaim storage in rare cases. This is accepted,
  because the original files stay on the PC / in Files and can be re-imported.
  The app says so once, at first import. The playlist/likes export file is the
  backup for everything that is not a song file.
- iPhone target: the current iOS release; the user is asked to update. Older
  versions are not tested or worked around.
- PC target: Chrome or Edge, installed as an app. Firefox is not supported.
- No gapless playback or crossfade; a short gap between tracks is accepted.
- Deployment: the developer prepares the repository; the user creates the
  GitHub account and connects it. The app's address is fixed once as
  `https://<username>.github.io/ascii-player/` and must not change afterwards,
  because a new address means an empty library. The developer pushes updates.

## Stage 2 (not in this build): sync

The user wants phone/PC sync and uses no cloud storage. Options to decide
later, after stage 1 is in use: direct device-to-device transfer on the home
network, or a free cloud storage account as the meeting point. Until then,
files reach the iPhone through the Files app (iCloud Drive, which every iPhone
has, or a cable) and are imported from there.

## Left to the builder

- Screen layout of the library and lyrics views, within the anti-goals.
- Exact tag library, module boundaries, database schema.
- How COVER mode maps image brightness/colour to characters.
- Icon and splash art (ASCII rose motif).
