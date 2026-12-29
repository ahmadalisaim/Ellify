# Ellify for Android

A standalone, offline Android edition of Ellify. The app **bundles** the shared `../web` player into the APK; it does not open a hosted site. A small Java host serves the bundled ES modules at a private, intercepted HTTPS origin. It has no Internet, broad storage or music-library permissions. A narrow, packaged-origin-only bridge imports explicit document-picker selections and controls the native player using opaque track UUIDs; it never exposes filesystem paths.

## Use it

1. Install the release APK on Android 7.0 (API 24) or newer. Keep Android System WebView/Chrome updated: the interface uses modern WebView features.
2. Tap **Add music** and select audio files with Android's document picker. For multiple tracks, long-press one or use the picker's multi-select control.
3. Imported audio is copied into private native app storage (up to 512 MiB per track); preferences and playlists remain in private WebView storage. Older imported copies can migrate through bounded chunks with original track IDs. Your source files are never changed. Clearing application data or uninstalling deletes Ellify's local library (keep your originals).
4. Select a track to play. Format support depends on Android MediaPlayer codecs. Playback now uses a native foreground media service and MediaSession with notification and system transport controls, native repeat/shuffle queue, audio focus, headset-disconnect pause, and sleep timer; the media service can outlive the Activity. Physical phone, Bluetooth/headset, screen-off, lockscreen and hardware controls have not been verified. Start a track before opening Android Sound Studio: it exposes the actual session EQ bands, bass boost, loudness gain and speed only where the device reports support. Effect settings are session-scoped, and audible effects have not been independently measured. Android Auto and bit-perfect/exclusive USB DAC output are not supported. Online server sources open the fixed public Ellify web page in the system browser when explicitly requested; the native app remains offline.

## Build from source

Requires Java 17+, Android SDK Platform 36 and Build Tools 36.0.0. From this directory set `JAVA_HOME` and `ANDROID_HOME`, then run:

```sh
./gradlew :app:assembleDebug       # Windows: gradlew.bat :app:assembleDebug
./gradlew :app:assembleRelease     # unsigned until signed with your own key
```

The Gradle wrapper (9.6.1) is distributed under its accompanying license/notice. The app uses the platform SDK without third-party Android runtime dependencies.

To sign a release with a keystore you control, use Android SDK `apksigner` on the release artifact (`app/build/outputs/apk/release/app-release-unsigned.apk`). Verify it using `apksigner verify --verbose --print-certs`. An existing installation can only be updated with the same application ID, a compatible version code, and the same signing identity. Never check a keystore or password into Git.

The local-origin routing test needs only the JDK:

```sh
mkdir -p build/policy-test
javac -d build/policy-test app/src/main/java/app/ellify/player/AssetPolicy.java tests/AssetPolicyTest.java
java -cp build/policy-test app.ellify.player.AssetPolicyTest
```
