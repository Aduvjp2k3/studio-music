# YOUR MUSIC — Personal Music Player PWA

An anodized matte-black & solar-orange personal music console featuring a scratchable 60fps HTML5 Canvas vinyl turntable, 4 real-time audio-reactive visualizers, a 6-knob Web Audio DSP mastering rack, a 100% clean offline-persistent IndexedDB Browser Vault for your own tracks, and an optional local Node.js MP3 downloader backend (`yt-dlp` + `ffmpeg`).

**Live Mobile & Desktop Web App (GitHub Pages):**
https://aduvjp2k3.github.io/studio-music/

**Download Official Release Packages (GitHub Releases):**
https://github.com/Aduvjp2k3/studio-music/releases/latest
- **[YOUR-MUSIC-Android.apk](https://github.com/Aduvjp2k3/studio-music/releases/latest/download/YOUR-MUSIC-Android.apk)** — Evergreen signed, directly installable & in-place updatable Android `.APK` app (always points to the latest release!)
- **[YOUR-MUSIC-v1.0.0-App.zip](https://github.com/Aduvjp2k3/studio-music/releases/tag/v1.0.0)** — Standalone built PWA bundle + quick mobile install guide
- **[YOUR-MUSIC-v1.0.0-Full-Studio.zip](https://github.com/Aduvjp2k3/studio-music/releases/tag/v1.0.0)** — Complete source code + local Node.js YouTube/SoundCloud → 320kbps MP3 downloader server

---

## Install & Update on Your Phone

### Android Direct `.APK` Install & In-Place Updates
1. Download **[YOUR-MUSIC-Android.apk](https://github.com/Aduvjp2k3/studio-music/releases/latest/download/YOUR-MUSIC-Android.apk)** directly on your Android phone.
2. Tap the downloaded `.apk` file (if prompted, enable **Install unknown apps** for your browser/Files app).
3. Tap **Install** and launch **YOUR MUSIC** directly from your app drawer!
4. **Updating later:** Open **Settings → App Version & Updates** inside YOUR MUSIC and tap **Check for Updates**. Because every release from `v1.1.0+` is signed with the exact same persistent release keystore and strictly increasing `versionCode`, tapping a newer `.APK` updates the app **in place** without losing your scanned tracks or Browser Vault! *(Note: if upgrading once from the initial `v1.0.0` preview APK, uninstall `v1.0.0` first before installing `v1.1.0`; every future update after `v1.1.0` upgrades seamlessly in place.)*

### iPhone / iPad (Safari PWA)
1. Open **https://aduvjp2k3.github.io/studio-music/** in **Safari**.
2. Tap the **Share** button (`↑` inside a square) at the bottom bar.
3. Scroll down and tap **Add to Home Screen** → **Add**.

### Android (Chrome PWA Alternative)
1. Open **https://aduvjp2k3.github.io/studio-music/** in **Chrome**.
2. Tap the **Install App** pill in the YOUR MUSIC header (or tap `⋮` → **Install app**).
3. Launch **YOUR MUSIC** directly from your home screen in fullscreen standalone mode!

---

## Key Features

- **On-Device Android MP3 Downloader (`v1.3.0+`):** The Android `.APK` embeds `yt-dlp` + `ffmpeg` natively inside the app (`youtubedl-android`), so pasting **YouTube, YouTube Shorts, TikTok, SoundCloud, or direct audio links** extracts 320kbps MP3s with artwork directly on your phone — zero PC or external server required!
- **Device MP3 Scanner & Persistent Vault:** Tap **Scan Device MP3s** on Android to load music already stored on your phone via native `MediaStore`, or upload `.mp3`/`.wav`/`.m4a`/`.ogg`/`.flac` files into an offline-persistent IndexedDB Browser Vault.
- **Volume Boost FX (`100%–300%`) & Obsidian Black Theme:** Boost loudness up to 300% through a brickwall anti-clip limiter (`Max Boost` preset) and toggle between **Light Studio** and **Obsidian Black** themes with 1 tap.
- **Native Background Playback & System Dynamic Island:** Continues playing seamlessly while using other apps with Android `ForegroundService` (`mediaPlayback`) + `MediaSession` lock-screen & Dynamic Island controls.
- **Tactile Hardware Vinyl Turntable & 4 Visualizers (60fps):** `Vinyl Halo` (physics-inertia platter, articulated tonearm, pointer/touch scratching, 72-bar radial FFT), `Oscilloscope` (CRT waveform + Lissajous stereo knot), `3D Spectrum`, and `Orbital Synth` — plus fullscreen **Cinema Stage Mode**.
- **Real-Time Web Audio DSP Console:** Live 3-band mastering EQ (`LOW`, `MID`, `HIGH`), `REVERB` (stereo hall convolver), `WARMTH` (analog lowpass + soft tape saturation), `SPEED` (`0.55×–1.45×` pitch-synced for authentic *Slowed + Reverb*), `Vinyl Crackle`, and 5 presets (`Original`, `Slowed + Reverb`, `Club Bass`, `Lo-Fi Tape`, `Vocal Air`).
- **Universal Track Removal:** Right-click on desktop (or tap `⋮` / long-press on mobile) on any track to open the YOUR MUSIC action menu / mobile bottom sheet and play, favorite, export `.mp3`, or remove any track.

---

## Optional Companion Server (YouTube / SoundCloud → 320kbps MP3)

GitHub Pages hosts the static PWA client. To extract 320kbps MP3s with embedded cover art from YouTube, SoundCloud, Bandcamp, or TikTok links, run the included zero-dependency Node.js companion server locally (requires `yt-dlp` and `ffmpeg` on PATH or in `server/bin/`):

```bash
# 1. Install frontend dependencies
npm install

# 2. Start the local MP3 downloader API on http://127.0.0.1:3001
npm run server

# 3. Start the Vite dev server on http://localhost:5173 (auto-proxies /api -> :3001)
npm run dev
```

You can also point the hosted GitHub Pages app at any self-hosted companion server by entering its URL under **Settings → Companion MP3 Backend URL**.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Framer Motion, Lucide Icons, Web Audio API, HTML5 Canvas, IndexedDB, Service Worker PWA
- **Companion Backend (`server/`):** Pure Node.js ESM (`http`, HTTP `206` Range streaming, CORS, `yt-dlp` + `ffmpeg` extraction)
