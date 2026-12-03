# ASCII Player

An offline music player for your own song files, drawn in ASCII art.
Works as an installed app on iPhone and on PC (Chrome or Edge). No account, no server:
your music stays on your device.

## Install

- **iPhone:** open the app's address in Safari, tap Share, then "Add to Home Screen". Open it from the new icon.
- **PC:** open the address in Chrome or Edge and click the install icon in the address bar.

## Use

- **LIBRARY → + ADD SONGS** copies music files (MP3, M4A, FLAC, WAV) into the app. A `.lrc` or `.txt` file with the same name as a song is attached as its lyrics.
- The menu in the top-right corner switches the art: ROSE, SIGNAL, RAIN, VOID, COVER.
- **LYR** shows lyrics. With "look up lyrics online" switched on, the app asks lrclib.net for lyrics (it sends the song title and artist) and keeps them for offline.
- **EXPORT PLAYLISTS + LIKES** saves a small file you can import on your other device.

Deleting the app icon on an iPhone deletes the app's song copies. Keep your original files.

## Develop

    npm test          # unit tests + browser smoke test (needs Playwright)

No build step. When any app file changes, bump `CACHE` in `sw.js`, otherwise installed apps keep the old files.
