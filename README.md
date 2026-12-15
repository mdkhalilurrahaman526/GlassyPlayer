# GlassyPlayer — Glass Music Player

A glassmorphism (frosted-glass UI) music player for Android, built with
TypeScript + Vite + Capacitor.

## Features

- Frosted-glass interface with animated color blobs and a spinning disc
- Live audio visualizer (Web Audio analyser)
- 3 built-in demo tracks generated in-app (no downloads, no copyrighted audio)
- Add and play your own music files from your phone (file picker, multiple files)
- Playlist with search, favorites (saved on device), shuffle, repeat off/all/one
- Seek bar, volume control, next/previous

## Build the APK with GitHub Actions — no keystore needed

No signing keystore, keystore password, key alias, or signing secrets are
required or used anywhere in this project.

1. Push this project to the `main` branch of a GitHub repository.
2. GitHub Actions runs `.github/workflows/android.yml` automatically
   (or start it manually from the **Actions** tab → *Build Android APK* → *Run workflow*).
3. When the run finishes, download the **glass-music-player-apks** artifact. It contains:
   - `Glass-Music-Player-v1.0.0-build-N-debug.apk` — **installable** on Android
     (signed with Android's automatic debug key; for testing/personal use,
     not a Play Store production release)
   - `Glass-Music-Player-v1.0.0-build-N-release-unsigned.apk` — unsigned
     release build (cannot be installed until signed with a real keystore)
   - `SHA256SUMS.txt`

## Local development

```bash
npm install
npm run dev          # web preview
npm run build        # production web build into dist/
npx cap sync android # copy web build into the Android project
cd android && ./gradlew assembleDebug   # needs JDK 17 + Android SDK
```

## Project structure

- `src/main.ts` — player logic (playlist, controls, visualizer, demo-track synth)
- `src/style.css` — glassmorphism design system
- `android/` — Capacitor Android project (`com.tanvirchowdhury.glassmusicplayer`)
- `.github/workflows/android.yml` — automatic APK builds, no signing secrets
