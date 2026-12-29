# Ellify for Android

A standalone, offline Android edition of Ellify. The app **bundles** the shared `../web` player into the APK; it does not open a hosted site. A small Java host serves the bundled ES modules at a private, intercepted HTTPS origin. It has no Internet permission, general filesystem API, JavaScript bridge or music-library permission.

## Use it

1. Install the release APK on Android 7.0 (API 24) or newer. Keep Android System WebView/Chrome updated: the interface uses modern WebView features.
2. Tap **Add music** and select audio files with Android's document picker. For multiple tracks, long-press one or use the picker's multi-select control.
3. Imported copies, favorites and playlists are stored in the application's private WebView storage. Your source files are not changed. Clearing application data or uninstalling deletes Ellify's local library (keep your originals).
4. Select a track to play. Format support depends on your device's codecs and WebView version. This first Android build is designed for foreground playback. A persistent Android background media service, Android Auto, USB DAC/exclusive output, and uninterrupted screen-off playback are not included.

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
