# Ellify
**A private listening room for Windows, Android and the web.**

[Open the web player](https://ahmadalisaim.github.io/Ellify/) · [Downloads](https://github.com/ahmadalisaim/Ellify/releases)

Bring your own authorized audio files. Ellify does not require an account, upload your tracks, or include a music catalogue. Add a few files, play one, and use the track menu to queue it or save it to a playlist.

## Listening
- Search your library, create playlists, mark favorites, and rearrange your Up next queue.
- Play/pause, seek, skip, shuffle, repeat one or all. A desktop sleep timer pauses playback after a chosen interval. Compatible browsers expose system playback controls.
- Windows: a Tauri 2 shell with a native Rust player (Rodio/Symphonia and the Windows audio device), native multi-file/folder picker, and Lofty tag extraction. Reads supported MP3, FLAC, WAV and other supported containers from their existing locations without copying the recordings. The index lives in the app data directory. Moving a file may require reimporting it.
- Web: responsive local player backed by browser audio and IndexedDB. Selected files are copied into this browser's storage to support playback after refresh. Browser imports accept up to 256 MiB per track (use the native version for larger files). Basic ID3 and FLAC tags are read locally; other files use their names. Codec support and storage quota depend on the browser; clearing site data removes imported copies and preferences. Storage may be evicted by the browser. The Windows Playwright WebKit test engine rejects local Blob audio URLs even outside Ellify: library management works, but use Edge/Chrome or the native app if your browser reports playback unsupported. Physical Safari playback has not been verified. The hosted web UI requires connectivity to load on a fresh visit.
- Android: offline app containing the same web interface and Android's document picker. See [Android build and storage details](android/README.md).
- “Remove from library” never deletes the source recording. Queue, favorites, playlist names and settings stay on the device. No telemetry or media-fetching service.

## Build
Web: serve the contents of `web/` with any static HTTPS server, or use `npx http-server web` for local development. No runtime npm libraries, no external scripts, fonts or embedded music.
Windows: install the Tauri 2 Windows prerequisites (Rust MSVC, Visual Studio C++ Build Tools, WebView2) and Node 22+, then run:
```sh
npm ci
npm test
npm run desktop
```
The installer is built in `src-tauri/target/release/bundle/nsis/`. The standalone installer is not Authenticode-signed. To run locally with a Windows window without installing: `npm exec tauri dev`.
Browser tests: `npx playwright install chromium webkit`, then `node tests/browser.mjs`. They use generated **silent** WAV data, not recorded music. Never commit your audio, private library, credentials or signing keys.
Windows licenses: see `notices/`. Rust and JS versions are recorded in Cargo.lock and package-lock.json.

## Origin and scope
[1-wave](https://github.com/xskysharma/1-wave) by Aakash Sharma (GPL-3.0) is the user-requested feature reference. Ellify has its own code, artwork and UI; this repository does not redistribute 1-wave binaries, media or service integrations. This is a local-library player, not a feature-complete port: no third-party catalogue scraping or downloads, cloud playlists, radio catalogue, USB-DAC exclusive mode, crossfade, external lyrics or equalizer in this release. Native player uses the system's chosen playback device and normal mixer. No bit-perfect output claim.

Code is distributed under GPL-3.0-only; see [LICENSE](LICENSE). Third-party software retains its applicable licenses.
