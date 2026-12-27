# OpenMusic

Lightweight, mobile-first **Android PWA** + resolver backend that imports public playlists from Spotify, YouTube / YouTube Music, Apple Music, and JioSaavn (plus CSV / plain-text paste for Amazon Music or large playlists) and plays audio ad-free inside the app with lock-screen & background controls.

## Architecture

- **`frontend/` (Netlify)** — Vite + Preact + TypeScript + `vite-plugin-pwa`. Local-first IndexedDB storage, persistent `<audio>` element, Media Session API, Audio Session API, automatic next-track prefetching.
- **`backend/` (Render)** — Hono + Node TypeScript API (Dockerized with optional `yt-dlp`). Imports public playlist metadata, resolves playable streams (JioSaavn 320 kbps primary + `yt-dlp` fallback), caches resolved matches in memory, and provides a Range-safe `/api/stream` proxy with SSRF protection.

## Local Development

### 1. Backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
# Runs on http://localhost:3001
```

### 2. Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
# Runs on http://localhost:5173
```

## Deploy to Cloud

### Backend → Render
1. Push this repository to GitHub.
2. In Render, click **New + → Blueprint** (uses `render.yaml`) or **New + → Web Service** with:
   - **Root Directory:** `backend`
   - **Runtime:** Docker
   - **Health Check Path:** `/api/health`
3. Environment variables:
   - `PORT=3001`
   - `CORS_ORIGIN=*` (or lock to your Netlify URL: `https://your-site.netlify.app`)
   - `YTDLP_ENABLED=true`
4. Copy your deployed Render URL (e.g. `https://openmusic-api.onrender.com`).

> **Note:** On Render's free tier, the service sleeps after inactivity (first request takes ~30–50s to wake up). Also, cloud datacenter IPs are frequently rate-limited by YouTube — JioSaavn resolution works reliably on Render.

### Frontend → Netlify
1. In Netlify, click **Add new site → Import an existing project**.
2. `netlify.toml` auto-configures:
   - **Base directory:** `frontend`
   - **Build command:** `npm ci && npm run build`
   - **Publish directory:** `frontend/dist`
3. Add environment variable:
   - `VITE_API_URL=https://openmusic-api.onrender.com` (your Render URL, no trailing slash)
4. Deploy! You can also change or test the backend URL anytime inside the app under **Settings**.

## Android PWA Install & Background Playback
1. Open your Netlify URL in **Chrome on Android**.
2. Tap **⋮ → Add to Home screen / Install app** (or use the Install button in Settings).
3. For uninterrupted background playback on aggressive battery-saving phones (Xiaomi, OnePlus, Realme, Samsung), set OpenMusic / Chrome battery usage to **Unrestricted**.
4. Locking the screen or switching apps keeps music playing with full lock-screen & Bluetooth controls. Swiping the app away from Recents stops playback (Android OS limitation for all PWAs).

## Personal Use Note
OpenMusic does not host or redistribute copyrighted audio. Keep deployments private and personal.
