# Ellify feature coverage

Compare the upstream [1-wave feature list](https://github.com/xskysharma/1-wave) with the independently written Ellify 0.2.0. Similar feature names do not imply identical engines or service access.

| Capability | Ellify 0.2.0 |
|---|---|
| Local music | Windows reads user-selected files/folders with Rust, Rodio, Symphonia and Lofty. Android imports selected files privately and plays through a native Android foreground media service. Web stores selected audio in IndexedDB. Decoding depends on platform and codec. |
| Library, discovery and queues | Local artist and album browsing, search, favorites, playlists, shuffle, repeat, rearrangeable Up next, and mixes built from the local library. No hosted recommendation catalogue or account. |
| Playlist portability | Import local M3U/M3U8, PLS, CSV and JSON lists and export playlist files. Matches unambiguous entries already in the library; skips unresolved and external-stream entries. No remote playlist scraping or fetching. |
| Covers and lyrics | Read supported local embedded tags, attach an image or LRC/plain lyrics from files, search lyrics, follow synced lines, and seek. No online lyric catalogue. Device-specific imports may require explicitly attaching extras. |
| EQ and effects | Web Audio and native Windows DSP: ten graphic bands, three parametric bands, presets, bass, clarity, room, width, balance, mono, center attenuation, orbit and preamp. Android exposes only supported, device-reported native EQ/bass/loudness/rate controls. No bundled measured headphone profile database or AI stem/vocal separation. |
| Listening modes | Two-deck timed crossfade on Windows and capable browsers. Speed, bypass and dynamic night leveling are supported where available. Bypass is not WASAPI exclusive / bit-perfect; dynamic leveling is not track-LUFS normalization. No guaranteed sample-perfect gapless playback. |
| Timers and system controls | Sleep timer; supported browser Media Session, compact player and document picture-in-picture where available. Android native background service, notification/media session and audio focus; real lock-screen/headset/hardware behavior has not been verified. No Android Auto, TV or Linux release. |
| Voice | Optional user-triggered browser voice search only if a local language pack and compatible implementation are already available. No voice sent to a cloud API by Ellify. Not verified on a physical mic. |
| Personal server | In Tools, connect to your authorized HTTPS Navidrome/Subsonic-compatible server with its own API key or credentials. Search and play selected audio transiently, with an 80 MiB bound. Requires server support and CORS. Android launches this in the external system browser. Only local mock-server responses were tested. |
| Catalogue, radio and transfers | No YouTube Music extraction, public radio or Internet Archive catalogue, playlist subscription sync, commercial catalogue downloads, DRM/entitlement bypass or service-independent offline copies. Local files can be saved as original copies on Windows/web. |
| Devices and updates | Uses selected system output; no direct USB-DAC driver, bit-perfect certification or native karaoke engine. Check for updates opens the official release for manual installation. No automatic installer verification/update service. |

User-selected files stay local during library playback. Opening the self-hosted server panel or checking release information uses the network explicitly. Android's native app has no INTERNET permission; external browser access uses the browser's own settings. Browser storage and disk space limits apply.

## Validation scope

All test audio is generated silence or brief synthetic nonmusical test signals. Automated checks cover parser output, DSP response, local mock-server authorization, local-library import, playback, queue and restart, responsive Chromium/WebKit UI and exact Windows payload behavior. Windows Playwright WebKit can manage a library but rejects Blob audio URLs in this environment; use Chromium or native playback if your browser reports an unsupported codec. Physical Android, headset, USB-DAC, microphone, system PiP and production self-hosted servers were not used as release tests.
