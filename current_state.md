# Current State

## Mobile apps and online play (in progress)

Goal: the game in the App Store and Google Play, with online games against people: a public lobby and direct invites.
The ground is ready: `core` runs anywhere, players only ever get `getPlayerView` + `redactEvents`, the UI talks to a game
only through `GameSession`, the build uses relative paths (see ARCHITECTURE.md → How future features fit in).

Order: PWA → Capacitor apps → online play (server, invites, lobby) → store release → rating, friends, push.

**Phase 1 — PWA**
1. ✅ Installable web app: manifest, icons (the Serpent's head, `tools/make-icons.mjs`), service worker (offline play),
   safe areas for notches, an "Install app" button (Android prompt / iOS "Add to Home Screen" hint), persistent storage.
   Checked in Chromium (offline start + a game vs the AI, notch insets simulated). ⏳ Check on a real iPhone and Android
   phone once it is on GitHub Pages.

**Phase 2 — Capacitor (Android / iOS)**
2. ✅ Capacitor 9 in `apps/client` (`capacitor.config.ts`, `android/`, `ios/` with Swift Package Manager), app id
   `com.manducat.game`; `npm run cap:sync`, `npm run apk`; GitHub Actions builds a debug APK and an iOS simulator build.
   APKs install over each other (fixed debug key in the repo, `versionCode` = CI run number; version shown in Settings).
   Each build is a GitHub Release; the newest: `releases/latest/download/manducat.apk`.
   Animations made smooth on Android (own GPU layers for the board's cards and the background, no `box-shadow`
   animations) — ⏳ confirm on the phone.
3. ✅ Native polish: edge to edge with light bar icons (`SystemBars`), portrait on phones, splash, Android back button,
   haptics on captures / blasts / the result. Icons and splash from `tools/make-icons.mjs` → `npm run cap:assets`.
4. ✅ Storage: `meta/storage.ts` mirrors every key into the app's files and restores lost keys on start.
5. ⏳ Test on real phones: install the APK from Actions; iOS needs a Mac with Xcode (or a cloud Mac) and, for a device,
   an Apple Developer account. Check the Hard AI time budget on a slow phone.
6. ☐ Release build: hide debug things (GitHub token, hot-seat with open cards, "Unlock everything"); privacy policy page;
   signing (Android upload key, iOS certificates) and release builds in CI.

**Phase 3 — online play**
7. ✅ `apps/server` (Node.js + `ws`, not Colyseus — see ARCHITECTURE.md → Online play) and `packages/protocol`:
   rooms by code, the server keeps the truth and sends each player their own view; `core` got `redactAction` and the
   'timeout' result reason.
8. ✅ `OnlineSession` + `flow/online.ts`: the Online screen, the waiting room, the game screen with the opponent's name,
   thinking dots and the move clock; the result screen with Next game / Rematch / Leave / Watch replay.
9. ✅ 60 s per move, loss on timeout; reconnection (backoff, at once on returning to the app, ping check), the seat is
   kept, a restarted app goes back to its room; empty rooms dropped after 5 min.
10. ✅ Series and rematch on the server; both players get the record (mode 'online', nicknames) in their history.
11. ✅ Hosting: Render Starter ($7/month, always on) from `render.yaml` + `Dockerfile`, auto-deploys from `main`:
    `https://manducat-server.onrender.com` (`/health`). Its address is in `apps/client/.env.production`
    (`VITE_SERVER_URL=wss://manducat-server.onrender.com/ws`), so GitHub Pages and the APK connect to it.
    The two-browser test passed against it (room, lobby, invite link, moves, reload, resign, Bo3, leave, history).
    ⏳ Play on two real phones. ☐ Before the stores: an own domain (the server can move without an app update) and
    restarts that keep running games (a deploy now ends them).
12. ✅ Guests: a random id + secret on the device, a nickname. ☐ Later: Sign in with Apple + Google.
13. ✅ Invites: a 5-letter code, "Invite…" (share sheet / Web Share / clipboard), `?join=CODE` links open the web version
    and join. ☐ Universal Links / App Links to open the installed app (needs files on the site's root domain).
14. ✅ Lobby: open games list (live updates), join with one tap.
    Online screens (as in chess apps): Create game (public/private, format) / Join game (code or the open games list,
    one tap, how long each waits) / Invite a friend (private room + share in one tap) / Ranked (soon). The waiting
    host can switch public/private. Rematch: "X wants a rematch" → "Accept rematch"; colors swap every game.
    The app is online from the start: the menu shows players online and open games, the Online button a badge;
    when it cannot connect, the Online screen says why (no internet / server not reachable from this network /
    WebSocket blocked). ⏳ One Android phone never connects (app and browser) while a PC and an iPhone do — the
    code works in Android Chrome emulation, so it looks like that phone's network; waiting for the new diagnosis.
    Tested: `apps/server/test/hub.test.ts` (8 tests) and two browsers end to end against a local server
    (code, invite link, lobby, moves, reload mid-game, resign, Bo3 next game, leave, history).

**Phase 4 — stores**
15. ☐ Google Play ($25 once; a new personal account needs a closed test with ~12 testers for 14 days — start early),
    App Store ($99/year, Xcode on a Mac or a cloud build; TestFlight first).

**Later:** Ranked (the tile is there): quick match queue, rating (Elo/Glicko on the server), friends, push invites (FCM/APNs), achievements.

## Art direction (in progress)

See [ART_DIRECTION.md](ART_DIRECTION.md). Mockup: `design/mockup.html`, art: `design/art.js`.

1. ✅ Lore, style, palette (Apollo), card anatomy, effects language, mobile battle screen layout.
2. ✅ Card art v0.1: 1 Frog, 2 Mask, 3 Priestess, 5 Jaguar, 8 Eagle, M Skull, G Sun, back = Serpent scale; red and blue.
3. ✅ v0.2 after feedback: 2 ↔ 3 swapped (2 Priestess, 3 Mask), 5 = sly leopard in 3/4, less detail, less literal Aztec;
   one header for both players + board only (fits 390×664 without scrolling); the Serpent's stone face with 3 moods.
4. ✅ v0.3 after feedback: angular style (polygons, sharp joins), a moderate Aztec flavor back, the cat redrawn
   (heavy-jowled sly jaguar), the Serpent moved to the top above the players, Teotihuacan-like stone head on a lintel.
5. ✅ v0.3 art in the client (`apps/client/src/ui/art.ts`, a port of `design/art.js`): 3:4 portrait cards with the
   number plaque, effect overlays/badges/timers, the new game screen (the Serpent on a lintel on top with its
   3 moods, both players in a header, the board sized to fit the screen without scrolling).
6. ✅ Header v2 after playing: no caption/turn strips (the Serpent's pill speaks only for hints and moods);
   panels show "You" / "AI · Hard" (Blue/Red in hot-seat) as a tab, series pips, a big score, the M in hand and a
   big ability button with the ability's name (gold and pulsing when it can be tapped, a cooldown number, pink while choosing).
7. ✅ Panels in the team colors of the cards (card background, team band; the active one lit in its color);
   the ability button in stone, gold only when it can be tapped; card backs are plain Serpent scales (no diamond).
8. ⏳ Feedback.
9. ☐ Character portraits, menus and other screens (setup, campaign, replay) in the same style.

## AI improvement plan (in progress)

Goal: a smart Hard AI that is interesting to play against. Models are versioned (see ARCHITECTURE.md → AI models).

1. ✅ Model versioning: models/a (frozen original), models/b, registry, STABLE_MODEL, Settings → AI model, `sim ... @model`, `--tune`.
2. ✅ Model B search: iterative deepening alpha-beta, quiescence, flip reductions, killer moves; 2 s on Hard; AI in a Web Worker.
3. ✅ Model B evaluation: trapped threats and forks, shield = delay, ability cooldown value, final countdown.
4. ✅ Puzzle suite (`packages/ai/test/puzzles.test.ts`).
5. ⏳ Tuning B weights by self-play against A. Results (Jack vs Jack, Hard, 40 games, colors alternate):
   - B (2 s/move) vs A: **30:10**; B (0.5 s/move) vs A: 26:14.
   - At 0.5 s, 40 games: flipCost=1 27:13, ability=1.5 21:19, trapped=0.6 28:12, quietFlips=4 22:18 — all within noise, defaults kept.
     More games per experiment are needed to tune finer (~200+).
5b. ✅ Model C (stable): model B made ~9× faster — bounds through chance nodes (Star1/Star2 with stand-pat bounds
   at the horizon), flip outcome classes, transposition table. Depth 4 in ~1–2 s instead of 20–60 s.
   C vs B (Hard, 2 s/move, 40 games): **25:15**. Same move as B at a fixed depth in 32/35 test positions
   (the differences come from the classes; without them 34/35).
   Fix after a real game (an M placed where a red 8 took it for free): M in hand is worth more than an M on the
   board (handM 2.5 → 3.5) and a refuted root move never ties the best. C vs B after it: **27:13**.
   Fix after a second game (an M given away: 5×M, 8×5 and the 8 is trapped by a 1 stepping up): quiet threats at the
   first quiescence ply (`qThreats`, on). C vs B, 80 games on two seed sets: baseline 53:27, qThreats 53:27,
   qThreats + safe escape 46:34 → safe escape (`safeEscape`) is off. The puzzle is solved at depth 4, not at depth 3.
   Fix after game reviews (the horizon effect: a 1 walked next to an enemy 8, an M placed where it is taken for nothing,
   each to push a loss past the horizon): a root check of sacrifices (`sacCheck`, on, Hard only) — when the chosen move
   gives a piece away, the 3 best moves and the best one that gives nothing away are searched one ply deeper.
   Solves both positions (puzzles from the records in games/) and the old M puzzle that was marked as failing.
   C with the check vs C without (Hard, 1 s/move, 80 games, paired deals): **39:41** (noise); the check runs on ~5% of
   moves, changes ~1%, +3% time. The thought's depth now says when the move came from a cut-short deeper iteration.
   Depth 3 in a game (Jumper vs Swapper) was not the new characters (same time with Jack): mid-game positions with many
   face-up cards need ~3 s for depth 4 on a desktop, a phone is slower, so Hard stays at depth 3 there. ☐ Speed.
6. ☐ Ability playbook: for every ability its real use cases as evaluation features / root plans + puzzles
   (e.g. Defender: shield an 8 and flip the cards around it; Witch: curse to turn a threat around; Miner: mine the escape cell).
7. ☐ Model C: information set search (ISMCTS) with determinization, compare with B.
