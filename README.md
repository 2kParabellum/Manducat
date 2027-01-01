# Manducat

A turn-based card game for two on a 6×6 board: flips, rook-like captures, characters with abilities.
Modes: campaign, quick game vs AI (single game, Bo3, Bo5; 3 difficulty levels) and hot-seat (debug mode, everything is visible).

## Running

```
npm install
npm run dev       # http://localhost:5173
```

Build: `npm run build` → `apps/client/dist` (static files for a web server). `npm run build:single` → `apps/client/dist-single/index.html`, everything in one file.

## GitHub Pages

The game is published from the root of the `main` branch: the root `index.html` is a single-file build.
After code changes rebuild it with `npm run pages` and commit `index.html` (and the PWA files it copies next to it: `manifest.webmanifest`, `sw.js`, `icons/`).

The game is an installable web app (PWA): on Android Chrome "Install app" / Menu → Install app, on iPhone Safari Share → Add to Home Screen. Once opened it works offline (games against the AI, campaign, history).

## Online play

`apps/server` is the game server (Node.js + WebSocket). Locally:

```
npm run dev -w @manducat/server   # ws://localhost:2567/ws, health: http://localhost:2567/health
npm run dev                       # the client in dev mode connects to it by itself
```

Menu → Online: your name, "Invite a friend" (a private game with a code and a share link), "Open game" (listed for everyone), join by code, the open games list. 60 seconds per move.

**Hosting.** The root `Dockerfile` builds the server image (any Docker host; `PORT` from the environment, default 8080); `render.yaml` sets it up on Render (Starter plan; live at `https://manducat-server.onrender.com`, auto-deployed from `main`). Then build the client with the server's address — `VITE_SERVER_URL=wss://<host>/ws` (`apps/client/.env.production`) — or set it on a phone in Settings → Online server for a test.

## Mobile apps (Android, iOS)

The client is wrapped with [Capacitor](https://capacitorjs.com) (needs **Node.js 24+**): native projects in `apps/client/android` and `apps/client/ios`.

- **Android APK without Android Studio:** every push to `main` builds a debug APK on GitHub Actions and publishes it as a GitHub Release (`v0.1.<run>`, with the commits since the previous one). The newest one is always at **https://github.com/2kParabellum/Manducat/releases/latest/download/manducat.apk** — open it on the phone and install (allow installing from this source). Each new APK installs over the previous one and keeps the progress: all debug builds share one signing key (`android/app/debug.keystore`) and the version number grows with every run; the installed version is shown at the bottom of Settings.
- `npm run cap:sync` — build the client and copy it into both native projects (after every client change).
- `npm run apk` — a debug APK locally (needs JDK 21 and the Android SDK) → `apps/client/android/app/build/outputs/apk/debug/`.
- `npm run android -w @manducat/client` / `npm run ios -w @manducat/client` — open the project in Android Studio / Xcode (iOS builds need a Mac).
- `npx tsx tools/make-icons.mjs && npm run cap:assets` — redraw the icons and splash and cut every native size.

App id: `com.manducat.game` (`apps/client/capacitor.config.ts`) — it can't change once the app is published.

## Development

- `npm test` — tests for rules, player views, series and bots
- `npm run typecheck` — type checking
- `npm run sim -- --games 20 --a normal:miner --b normal:jack` — bot tournament for balancing
- `npm run replay -- <game id | file> [--at N --think]` — a recorded game in the terminal; ask today's AI about any position

## Game history

Every game is saved on the device with an id (Menu → Game history): replay it move by move, see what the AI thought about each of its moves (search depth, value, best alternatives), export it as JSON. With a GitHub token (Settings → GitHub) finished games are uploaded to `games/<id>.json` in the repository.

Project structure and plans: [ARCHITECTURE.md](ARCHITECTURE.md). Visual style, lore and card art: [ART_DIRECTION.md](ART_DIRECTION.md).
