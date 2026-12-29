# Ellify

A local-first music player for Windows, Android and the web. Bring your own authorized audio files or connect to a personal music server. Discover immediately shows real music metadata from a small starter selection and explicit online metadata search where available. To play music, import authorized local files, connect your own server, or open official provider webpages; catalog entries are not media files. No streaming catalogue, account or advertising is bundled.

**[Open the web player](https://ahmadalisaim.github.io/Ellify/) · [Get the Windows installer and Android APK](https://github.com/ahmadalisaim/Ellify/releases/latest) · [Feature and platform comparison](FEATURES.md)**

Choose **Add music**, select local audio, then pick a track. The **Tools** menu contains Sound Studio, Explore, lyrics/artwork, playlist files, sleep timer, personal server access, output selection (Windows), and official music/radio website references. Discovery is based on your library. Windows and supported browsers can crossfade tracks and run the ten-band EQ; Android uses its own device-supported effects.

- **Windows:** Tauri 2 and Rust, native file/folder selection and playback; local tracks referenced in place. The x64 NSIS installer is not Authenticode-signed. Releases starting at v0.3.0 carry Ellify-specific updater signatures; install this version manually once, then use Tools → Check for updates and explicitly confirm an available update. A missing WebView2 runtime can require network access during setup.
- **Web:** static responsive player, no runtime npm dependencies. Selected tracks are copied into browser storage (256 MiB/track limit, quota dependent). Clear site data only if you no longer need these local copies. Compatible secure browsers can cache the app shell for offline reopening after the first visit.
- **Android:** Android 7+, native audio service with media session, file picker and private music copies, home-screen playback widgets and bundled offline user interface. Review [Android details](android/README.md). No physical device testing is implied.
- **Optional network:** local files do not leave the device. Source connections are explicit and use your own HTTPS server. Windows/web can also check public GitHub release information on request. The Android native app does not request internet access.

## Build and test

For the web, serve `web/` at an HTTPS origin or localhost. For Windows, install Tauri 2 Windows prerequisites (Rust MSVC, Visual Studio C++ Build Tools, WebView2) and Node 22+, then:

```sh
npm ci
npm test
cargo test --release --locked --manifest-path src-tauri/Cargo.toml
npm run desktop
```

The installer is built in `src-tauri/target/release/bundle/nsis/`. For a desktop development session use `npm exec tauri dev`. For browser tests install Playwright Chromium/WebKit and run `node tests/browser.mjs`; focused module browser tests are under `tests/`. Tests do not download music. See `notices/` for dependency licenses.

## Origin

[1-wave](https://github.com/xskysharma/1-wave) by Aakash Sharma is the GPL-3.0 feature reference. Ellify is an independent implementation with original code and artwork, not a feature-complete fork. It does not redistribute upstream binaries or audio. See [FEATURES.md](FEATURES.md) for what differs, including online catalogues and direct USB DAC output. Ellify code is [GPL-3.0-only](LICENSE); third-party software retains its applicable licenses.
