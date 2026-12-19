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

## Development

- `npm test` — tests for rules, player views, series and bots
- `npm run typecheck` — type checking
- `npm run sim -- --games 20 --a normal:miner --b normal:jack` — bot tournament for balancing
- `npm run replay -- <game id | file> [--at N --think]` — a recorded game in the terminal; ask today's AI about any position

## Game history

Every game is saved on the device with an id (Menu → Game history): replay it move by move, see what the AI thought about each of its moves (search depth, value, best alternatives), export it as JSON. With a GitHub token (Settings → GitHub) finished games are uploaded to `games/<id>.json` in the repository.

Project structure and plans: [ARCHITECTURE.md](ARCHITECTURE.md). Visual style, lore and card art: [ART_DIRECTION.md](ART_DIRECTION.md).
