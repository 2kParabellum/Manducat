# Manducat architecture

## Principles

1. **Rules are separate from everything else.** The `@manducat/core` package is pure functions with no browser, no network and no randomness "out of thin air". The same code runs in the browser, on a server, in tests and in AI simulations.
2. **One truth, many views.** The real game state (`GameState`) knows everything: face-down cards, all mines. A player only sees a `PlayerView`, where face-down cards have no identity and enemy mines are hidden. The UI draws **only the view**, the AI thinks **only from the view**. So online play won't require UI changes, and cheating through developer tools is impossible.
3. **The UI talks to a game only through a session** (`GameSession`): it submits actions and receives updates. Today there is a local session; a network session with the same interface will join it later.
4. **Everything is serializable.** State, actions (`Action`) and events (`GameEvent`) are plain JSON data: they can be sent over the network, saved and replayed.
5. **Determinism.** The layout depends only on the seed, so games can be replayed, debugged and used as fixed levels.

## Structure

```
packages/
  core/      game rules
    types.ts         types: cards, actions, events, state, rule settings
    board.ts         6×6 board geometry
    pieces.ts        strength, points, "who beats whom"
    abilities.ts     characters and abilities (registry; one-cell, two-cell, area and no-target abilities);
                     currentAbility() — the ability a player can use now (the Jester's changes, see GameCore.jester)
    enter.ts         shared helpers: a piece entering a cell (mines), attacking a cell (shield, poison, Kamikaze),
                     a piece leaving the game (graveyard), a Kamikaze destroying itself
    rules.ts         legal actions, action validation, Rule of Three Repeats ban
    engine.ts        game creation, applying actions, final countdown, game end
    view.ts          player view and event filtering
    series.ts        decks and best-of-N series
    record.ts        game records (id, layout, rules, every move + the AI's thinking), replay, readable JSON
    rules-config.ts  default rule numbers (39 points, cooldown 15, etc.)
  ai/        artificial intelligence
    knowledge.ts     what the bot knows beyond the view: peeked cards, likely mines; an expired enemy mine (public `mineGone` event) is crossed out (shared by all models)
    belief.ts        the position as the bot sees it, fast simulations (shared by all models)
    bot.ts           the Bot interface, createBot (picks a model; the stable one by default)
    models/          AI models side by side: index.ts (registry, STABLE_MODEL, tune)
      a/             model A — the original fixed-depth expectimax (frozen)
      b/             model B — iterative deepening alpha-beta + quiescence, effect-aware evaluation (frozen)
      c/             model C — model B made ~9× faster: pruning through flips, flip outcome classes, transposition table
    arena.ts         bot vs bot matches (any model against any model)
  protocol/  online play: client ↔ server messages, room info, the move time, room codes, nickname rules
apps/
  server/    the online server (Node.js, `ws`): src/hub.ts (guest identities, rooms by code, the open games list),
             src/room.ts (two seats, a series, the game's truth, the move clock), src/main.ts (HTTP /health + WebSocket /ws);
             test/hub.test.ts drives the hub with fake connections. Bundled by esbuild into one file (Dockerfile, render.yaml)
  client/    web client (Vite)
    src/session/     sessions: types.ts (interface), local.ts (AI and hot-seat, fixed layouts, scripted bot moves),
                     online.ts (a game on the server: moves go out, this player's view comes back),
                     bot-proxy.ts + bot-worker.ts (the AI runs in a Web Worker, falls back to the page thread)
    src/flow/        match.ts: one game or a series, a session + game screen per game
                     tutorial.ts: the tutorial script → a Scenario (layout, bot script, guide)
                     online.ts: the Online screen, the waiting room, a room's games and the result screen between them
    src/online/      client.ts (the connection: guest identity, reconnection), config.ts (server URL, invite links)
    src/ui/          screens: game, setup, campaign map, deck, dialogs; guide.ts: the coach interface
                     art.ts: card SVG art, the Serpent's moods, effect icons (port of design/art.js; shared
                     <defs> installed once by installArtDefs); cards.ts: card/back/peek elements with effects
                     game-screen.ts: the Serpent zone on top, the players header (labels from flow/match.ts),
                     the board sized in layout() (--cw)
    src/content/     texts and data: characters, event messages, campaign levels, the tutorial script
  client/test/       tests for client content (the tutorial script is legal and complete)
    src/meta/        settings, the player profile (unlocked characters, deck, campaign progress),
                     history.ts (game records in localStorage), github.ts (game records in a GitHub repo)
                     storage.ts (localStorage + a file copy of every key in the store apps, restored on start),
                     pwa.ts (service worker registration, persistent storage, the "Install app" button),
                     native.ts (store apps: system bars, Android back button, splash, haptics; no-ops on the web)
    public/          copied as is into the build: manifest.webmanifest, sw.js (offline cache), icons/ (made by tools/make-icons.mjs)
    capacitor.config.ts  the store apps (Capacitor): app id, web dir, system bars, splash
    android/, ios/   native projects (Gradle; Xcode with Swift Package Manager); the web build is copied in by `cap sync`
    assets/          icon and splash sources for the store apps (made by tools/make-icons.mjs, cut by `npm run cap:assets`)
    src/flow/archive.ts  saves every played game, uploads finished ones to GitHub when enabled
    src/ui/history-screen.ts, replay-screen.ts  game history list and the replay viewer
design/             art direction work (not part of the build): art.js (card SVG art, source of ui/art.ts), mockup.html, screens/
tools/
  sim.ts            bot tournament for balancing
  balance.py        overnight character balance on your own computer: round robin of sim.ts runs in parallel, resumable, writes balance-results.jsonl and a balance-report.md table
  first-move.ts     first-move advantage: bot self-play on paired deals (owners swapped), one JSON line per game
  replay.ts         a game record in the terminal; re-asks the AI at any position (--at N --think)
  inline-build.mjs  single-file build (GitHub Pages, embedded viewers) + the files of client/public next to it
  make-icons.mjs    app icons from the game art (the Serpent's head) → client/public/icons, client/assets (needs Playwright)
.github/workflows/mobile.yml   Android debug APK (a GitHub Release, releases/latest/download/manducat.apk) and an iOS simulator build on every push to main
```

Dependencies go strictly one way: `client → ai → core`, `client → core`, `client → protocol → core`, `server → protocol → core`. The core knows nothing about the AI or the UI, the AI knows nothing about the UI. Browser types are not included in `core` and `ai`, so an accidental use of `window` or `document` won't compile.

## Data flow

```
 Human ──click──► GameScreen ──submit(Action)──► GameSession
                       ▲                              │
                       │                     isLegalAction → applyAction
                       │                              │  (GameState — the truth)
                       │                              ▼
                       └──── SessionUpdate ◄── getPlayerView + redactEvents
                         (view + events for this viewer)

 Bot: observe(view, events) → chooseAction(view) → the same submit
      (in the browser the bot lives in a Web Worker: BotProxy posts views/events, gets the action back)
```

`GameScreen` queues updates and plays them one by one: highlight the opponent's move → new view → event animations → next move.

`Match` sits above: it creates a session and a game screen for every game of a series, records results in a `SeriesState` (core) and reports each game's end to the result screen.

## Key concepts

| Concept | Where | What it is |
|---|---|---|
| `GameState` | core | the whole truth about a game |
| `PlayerView` | core | what a particular player knows |
| `Action` | core | a move: flip, move, capture, place M, ability |
| `GameEvent` | core | what happened during a move (for animations, the log, AI knowledge) |
| `RulesConfig` | core | rule numbers (campaign levels can change them) |
| `Deck`, `SeriesState` | core | a deck of 3 characters; a best-of-N series score |
| `GameSession` | client | the "UI ↔ game" channel |
| `Match` | client | one game or a series of games |
| `Profile` | client | unlocked characters, deck, campaign progress |
| `Bot` | ai | a bot that remembers what it saw and picks a move |

## Decks and series

A deck is 3 characters in a fixed order; Jack may appear several times, others at most once. Game 1 of a series is played with slot #1. After each game the winner keeps their character and the loser moves on to the next slot. Bo3 needs 2 wins, Bo5 needs 3; a deck of 3 is enough for both, because a side that lost 3 games has lost even a Bo5. This logic is in `core/series.ts`, so a server will be able to use the same code.

## Tutorial

The first campaign node. A Jack vs Jack game against the Easy AI on a fixed layout (`client/src/content/tutorial.ts`). The first 7 player actions are scripted (flip → gold → move → capture → find M → place M → capture an 8 with M), and so are the AI's answers in between; after that the game is played out freely. Any finished game (won, lost or surrendered after the script) completes the tutorial and opens Level 1.

How it is wired:
- `Scenario` (`flow/match.ts`) = fixed `layout` + `botScript` + a `Guide` factory. `Match` passes the layout and bot script to `LocalSession` (the bot's k-th turn plays `botScript[k]` if legal, then it thinks on its own) and the guide to `GameScreen`.
- `Guide` (`ui/guide.ts`) returns a `Coach` for the current view: the message above the board, an optional blocking button, and the only `expect`ed action. `GameScreen` highlights the expected piece/target, dims the rest of the board, rejects other actions with a shake of the message and hides Surrender while the game is scripted. The step is derived from `view.moveNumber`, so the guide keeps no game state of its own.
- The same mechanism can drive future scripted levels or puzzle challenges.

## Game history and replays

Every game gets an id (`20261210-153012-k3f9`: start date, time, random suffix — sortable and file-name safe) and a `GameRecord` (`core/record.ts`): players (human / AI model + difficulty), characters, seed, the full rules and the **full initial layout** (so a record replays the same even if defaults or the shuffle change), every move, the result. For AI moves the record also keeps the bot's thinking (`MoveThought`: depth, nodes, time, value of the choice, the 8 best root moves with values) — `Bot.lastThought()`, reported by models B and C, passed back from the Web Worker with the action. Series games share `series.id`.

- `LocalSession` builds the record as moves are played; `Match` hands it to `flow/archive.ts`, which saves it in localStorage (`meta/history.ts`, the 200 newest games; the oldest are dropped when storage is full) — finished games and games left midway.
- GitHub (`meta/github.ts`): Settings → GitHub (repo, branch, folder, token, auto upload). Records are written as `games/<id>.json` through the REST contents API with a fine-grained token (Contents: Read and write) kept in the browser only. Reading a public repo needs no token: History → GitHub lists and opens them; a game can also be opened by id.
- Automatic upload is on by default and starts working once a token is set. `syncPending` (`flow/archive.ts`) also sends the finished games that are not on GitHub yet — on app start, on leaving Settings and when auto upload is turned on. History → "☁ Upload all (n)" sends every game of the device that is not uploaded, unfinished ones too.
- Export from History: ⬇ opens the system share sheet where the browser can share files (iOS Safari ignores a download link to a blob: "Save to Files", a messenger, AirDrop), elsewhere it downloads the file; 📋 copies the record as JSON text.
- `replayRecord` replays a record with `createGame` + `applyAction` and returns every position and the events of every move. The replay viewer steps through it (buttons, slider, ← → Home End Space), shows the board as at a real table by default (face-down cards closed, mines secret), Blue's or Red's view (`getPlayerView`) or the full truth, and for the next move the AI's thinking; hovering an alternative highlights it on the board.
- Files use `recordToJson`: one key per line, one move per line — readable in diffs.
- `npm run replay -- <id|file> [--at N] [--think] [--model c] [--depth N]` prints a record; `--think` feeds a fresh bot every view and event the AI saw up to move N and asks what it would play now — to check whether a change to the AI fixes a bad decision, or to turn a position into a puzzle.

## Campaign

A level is data (`client/src/content/campaign.ts`): the opponent's deck, AI difficulty, format (Bo1/Bo3/Bo5). Reward nodes give a random character the player doesn't have yet. Progress lives in the `Profile` (`client/src/meta/profile.ts`, localStorage for now). Settings has "Reset campaign" and "Unlock everything".

## How a character is added

1. `core/src/types.ts`: add the id to `CharacterId` (and to `AbilityId` if the ability is new). Always ask for a player's ability with `currentAbility(g, p)`, never `abilityOf(g.chars[p])`: the Jester holds a random ability of another character (`GameCore.jester`, rolled after the Jester's own move in `engine.ts` `jesterTurnEnd` from the seed and move number, public `jester` event). A new character's ability automatically joins the Jester's pool (`JESTER_ABILITIES`).
2. `core/src/abilities.ts`: describe the ability (`targets` and `apply`) and add an entry to `CHARACTERS`. Two-cell abilities (swap) also define `partners`; abilities without a target set `noTarget` and use `NO_TARGET`. Effects that change movement or captures go into `moveTargets` / `attackTargets` in `rules.ts`; timed effects count down in `engine.ts`.
3. `client/src/content/characters.ts`: name, icon, description, hint.
4. If the ability has special value for the AI (like scouting or mines), teach the stable model (`ai/src/models/<id>/evaluate.ts` and `search.ts`; frozen models are left alone). Abilities with many targets are root-only in the search (`tacticalAbility`). If it moves face-down cards or adds cards, update `ai/src/knowledge.ts` / `belief.ts`.
5. Tests in `core/test/rules.test.ts` / `characters.test.ts`, balance with `npm run sim`.

## AI models

Several AI models live side by side in `packages/ai/src/models/`, each in its own folder (`a/`, `b/`, …) with its own evaluation and search; `knowledge.ts` and `belief.ts` are shared. Rules for models:

- A model is **frozen** once a newer one exists: a new idea goes into a new model, not into an old one, so the old one stays a fixed yardstick.
- A new model becomes `STABLE_MODEL` only after it beats the current stable one in a tournament (`npm run sim -- --a hard:jack@b --b hard:jack@a`, colors alternate).
- The campaign and the default quick game use `STABLE_MODEL`. Settings → "AI model" lets the player pick a specific model for quick games.
- The difficulty (Easy/Normal/Hard) is a separate knob of each model. The focus is the strongest Hard; Easy/Normal are restricted versions of it (less depth, noise).
- `packages/ai/test/puzzles.test.ts` is a puzzle suite (positions with a right or a forbidden move) run on the stable model at a fixed depth; record puzzles replay a game from `games/` to a move and feed the bot everything it saw there.

**Model A** — fixed-depth expectimax: 2 plies, Hard searches the 8 best candidates one ply deeper when few cards are face down.

**Model B** — iterative deepening alpha-beta over an expectimax tree, Hard thinks up to 2 s:
- my moves are max nodes, the opponent's min nodes; a flip of an unknown card is a chance node (average over the card pool);
- inside the tree a flip costs two plies of depth and only "contact" flips (that see a face-up card along a line) plus two quiet representatives are searched, so the depth goes into forcing lines;
- quiescence search at the horizon plays out captures (a hanging piece, or an attack pushed past the horizon by a delaying move, is seen);
- killer moves and MVV-LVA ordering, the previous iteration orders the root;
- evaluation: threats against pieces that can't run away (or hit back) and forks are counted separately; a shield is a delay, not immunity; a ready ability is worth more (cooldown); in the final countdown the score lead and the tie rule dominate towards its end.

**Model C** — model B's search and evaluation, made faster so that the same 2 s reach one ply deeper (depth 3 is ~9× faster than B, depth 4 takes ~1–2 s instead of 20–60 s):
- *Why it was slow.* A flip is not one move but up to 13 (one per card that may lie there), and alpha-beta can't cut an average halfway, so under every flip everything was searched with an open window; 99.9% of the time went into evaluations at the horizon.
- *Bounds through chance nodes (Star1/Star2).* At the horizon the side to move may always "stand pat", so the static evaluation of each flip outcome bounds its value from one side (from below on my move, from above on the opponent's). Summed with the probabilities, this often proves that a flip can't beat the best move found so far before anything is searched. Children that are searched get real alpha-beta windows derived from the average. Inside the tree one move of a child is probed to get such a bound (Star2).
- *Flip outcome classes.* Right after a flip only two things matter: whose card it is, and who beats whom with the cards that see the cell along a line (the first face-up card in each direction). G, my M and the enemy's M are classes of their own: the cell empties and a line may open through it. Cards of one class are searched once (the most frequent one); the others get a correction for their value (combat value, and the capture's worth if the card can be taken at once). Typically 13 outcomes become 4–6.
- *Transposition table* (typed arrays, hash of the position): flips commute, so the same position is reached in many orders; the stored best move is tried first in the next iteration.
- *Allocation-free hot paths* (integer move codes, inline line scans). The quiescence search is kept as deep as in B (captures to depth 6).
- *Quiet threats in quiescence* (`qThreats`): at the first quiescence ply the side to move may also step a cheaper piece to hit a more valuable one (a 1 stepping next to an 8, at most `qThreatMax` such moves); the reply is searched with captures. So a recapture that walks a piece into a trap is seen even when the trap closes past the horizon.
- *Safe escape* (`safeEscape`, evaluation): a threatened piece gets away only to an empty neighbor that no other enemy piece hits, or by capturing the attacker without being taken back; otherwise it counts as trapped (an 8 between two enemy 8s). **Off by default**: it slows the search (~30%) and lost games in the tournament.
- *Root check of sacrifices* (`sacCheck`, Hard only): when the chosen move gives a piece away (after it the opponent can capture a piece of mine it couldn't before; flips and captures are not checked), the `sacMoves` (3) best root moves and the best move that gives nothing away are searched again `sacPlies` (1) deeper, within one more time budget at most; the deeper result decides (no time: the move stands). Against the horizon effect: a piece given away with tempo pushes a loss past the horizon and then looks best by a hair. The thought's `depth` is the depth the chosen move's value comes from (a cut-short deeper iteration or the check counts).
- Switches for experiments: `--tune c.classes=0`, `c.tt=0`, `c.probe=0`, `c.exactCorr=1`, `c.qThreats=0`, `c.safeEscape=1`, `c.sacCheck=0`; piece values by card: `c.8=4` (value of a face-up 8 on top of its points), `c.1=…`, `c.5=…`.
- Known face-down cards (scouted, or turned face down by the Gravedigger — everybody saw them; such a card keeps its effects in `Concealed.effects`, public in views, counting down in `applyRaw`; `knowledge.ts` records them from the event) count a share of their combat value (`concealed`); the Gravedigger's area ability is root-only. A blessed card is worth `bless` more. The search does not model the Jester's future ability changes: it plays the current one.
- A Kamikaze card is counted as a sure loss of its points (the opponent scores it either way), its threats as usual; capturing one gains nothing. Escapes are root-only and simulated roughly (the card becomes one more unknown face-down card: `simApply` puts it back into the pool). Jumps are searched at inner nodes (few targets), not in the quiescence search.
- Randomness of the real game (the Escaper's random face-down card) comes from `ApplyContext.rng`, seeded in `applyAction` by the seed and the move number (so records replay exactly); AI simulations have no rng.
- Rule-specific evaluation: a ready Avenger strike is worth little (`strikeReady`), so the bot takes the +3 points while behind instead of saving it; an own mine is worth less as it nears the end of its lifetime (`mineTurns`).

**Next ideas.** Ability playbook (use cases of each ability as evaluation features and root plans, with puzzles); a cheaper (incremental) evaluation — it is now the main cost; information set search (ISMCTS) with determinization; weight tuning by self-play (`--tune`).

The `Bot` interface stays the same for every model.

## How future features fit in

**Online play.** `apps/server` keeps every game's `GameState`: a client sends an `Action` with the move number it saw, the room applies the matching action from `listActions` (never the client's object), records it and sends each player `getPlayerView` + `redactEvents` + `redactAction` (core) in the same `GameUpdate` shape a local session gives the game screen. `OnlineSession` implements `GameSession`, so the game screen is the same; it adds the opponent's nickname, their "thinking" dots and the move clock in the panel tab.
- **Why plain WebSockets, not Colyseus.** Colyseus syncs one shared state to all clients, but here every player must get a different view; a two-player turn-based room, codes and reconnection are a few hundred lines with `ws`, and the client needs no SDK (the browser's WebSocket).
- **Guests.** The device makes a random id + secret (`online/client.ts`, stored like the profile); the server keeps a hash of the secret, so only that device gets the seat back. Rooms and guests live in memory: a server restart ends the games in progress.
- **Rooms.** A 5-letter code (no look-alike letters). Public rooms are listed in the lobby while the host waits and is connected (oldest first, with how long they wait); the waiting host can switch a room between public and private (`visibility`). Phases: waiting → playing → between (series games; the next starts when both press Next) → over (a rematch when both are ready: the first press shows the other player "X wants a rematch" and "Accept rematch"). The first game's colors are drawn, then they swap every game of the room, as in chess; series use `core/series.ts` with the players' decks (validated with `isValidDeck`; unlocks are not checked — fine for friends' games, ranked play needs server profiles).
- **The clock.** 60 s per move (`MOVE_TIME_MS`); running out loses the game (`ResultReason` 'timeout').
- **Disconnects.** A dropped player keeps the seat; the clock keeps running, so an abandoned game ends by itself. The client reconnects with backoff, at once when the app comes back to the foreground (and checks with a ping that a connection that looks open still answers); the server answers a returning device with the room, the current position and the clock. The server pings every 25 s and cuts silent connections. A room nobody is connected to is dropped after 5 minutes (after a game in progress ends). The app remembers the room code, so a restarted app goes back to its game.
- **Leaving** a game resigns it and ends the series; leaving a waiting room closes it.
- **Screens.** Online is a choice: Create game (public or private, the format — both remembered), Join game (a code, or the open games: one tap on a row joins; the tile shows how many are open), Invite a friend (a private room and the share sheet in one tap), Ranked (later: matchmaking and rating). The waiting room shows the code (tap to copy), Invite / Copy link and the public switch. The menu's online line opens Join game when games are open.
- **Online from the start.** The app connects as it starts (`OnlineFlow.goOnline`) and follows the lobby whenever it is not in a room, so the main menu shows "● Online · N players · M open games" and the Online button a badge with the open games; the Online screen opens with the list already there. The lobby message carries the number of connected players (`online`); the server sends changes of the count at most every 2 s.
- **Why it does not connect.** A connection not welcomed in 10 s is dropped and tried again. After a failure the client checks the server's `/health` with a `no-cors` fetch and names the cause on the Online screen (the menu says "Offline · tap to see why"): no internet; the address does not answer from this network (blocked by the operator, a VPN / private DNS, an ad blocker); or HTTPS answers but the WebSocket does not get through (a proxy, antivirus).
- **Invites.** `…/Manducat/?join=CODE` (the web version) opens the room; in the app "Invite…" opens the share sheet (`@capacitor/share`), on the web the Web Share API or the clipboard. Opening such links in the installed app (Universal Links / App Links) needs files on the site's root domain — later.
- **Records.** At each game's end the server sends both players the full `GameRecord` (mode 'online', nicknames); the client marks its own color (`me`) and saves it in the history.
- **Server URL.** Built in at build time (`VITE_SERVER_URL` in `apps/client/.env.production`, now the Render service `wss://manducat-server.onrender.com/ws`; `online/config.ts`); Settings → Online server overrides it for testing; the dev build uses `ws://<host>:2567/ws`.

**Matchmaking.** A rating-based queue would be one more hub feature over the same rooms. The core doesn't change.

**Rating.** Elo or Glicko computed on the server from `GameResult` (or series results). The client receives rating as profile data.

**Campaign.** Levels can also get their own `rules` and a fixed `layout` via `GameSetup`, plus special win conditions. Progress will move from localStorage to the server profile.

**Paid content.** What is available (characters, cosmetics) is a set of entitlements in the profile. Online, the server checks them when creating a game: an unavailable character can't be picked. In the apps purchases go through the App Store and Google Play.

**Achievements.** Listeners of events (`GameEvent`) and game results: "capture an 8 with a 1", "win by blowing up 3 mines", etc. Locally they can be counted in the client; online, on the server so they can't be faked.

**Mobile app.** The client builds into plain static files with relative paths: one script (`codeSplitting: false`, so the Pages build can inline it), served from GitHub Pages as a PWA and wrapped with Capacitor for the App Store and Google Play (`apps/client/android`, `apps/client/ios`; the plan is in current_state.md). The same build runs in both; `meta/native.ts` (`isNative`) switches on what only the apps have:
- **Edge to edge.** `SystemBars` (Capacitor core) with `insetsHandling: 'native'`: the WebView draws under the system bars and `env(safe-area-inset-*)` works as in Safari, so the PWA's safe-area padding covers the apps too (old Android WebViews get native padding and zero insets instead). Light bar icons on the night sky.
- **Android back button:** closes a dialog, else presses the active screen's `[data-back]` button (screen back buttons, the result screen's way out), opens/closes the game menu in a game, sends the app to the background from the main menu.
- **Storage.** The client reads and writes synchronously through `meta/storage.ts`. In the apps every key is also written to a file in the app's data folder (writes of one key are chained so the last value wins); `main.ts` awaits `restoreStorage()` before reading anything, which puts back keys iOS cleared from the WebView.
- **Haptics** on captures, mine blasts and the game result. Portrait only on phones (iPad keeps all orientations). The splash hides once the menu is drawn (3 s at most).
- The service worker and the install button are web only.
- **Updates over the old APK.** Android installs an APK over an installed one only if it is signed with the same key and its `versionCode` is higher. Debug builds are signed with `android/app/debug.keystore`, a fixed debug key kept in the repo (public passwords; it does not protect anything and is not for store releases), and CI sets `versionCode` to the workflow run number (`VERSION_CODE`, `VERSION_NAME`, and `VITE_APP_VERSION`, shown at the bottom of Settings). Store releases will be signed with a private key from CI secrets.
- **Smooth on phones.** Android WebViews are slow to re-raster, so the game screen keeps what does not change in its own GPU layers (`will-change: transform` on the background, the board, the serpent zone and every board card: a card's art is rastered once, and a highlight or a move does not redraw its neighbours), and endless animations change only `transform` / `opacity` (glows and rings are pseudo-elements that fade, not animated `box-shadow`). Measured in Chromium on five moves: raster work 1.8 s → 0.1 s. Keep new animations to `transform` / `opacity`.

**PWA.** `public/manifest.webmanifest` (standalone, portrait, icons) and `public/sw.js`: the page is network first with a 3.5 s timeout (a new version arrives on the next online start, offline the cached copy opens), the app's other files are cache first and refreshed in the background, other sites (the GitHub API) are not touched; bump `VERSION` in `sw.js` to drop old caches. The worker is registered only by production builds over http(s) (`meta/pwa.ts`). The AI's Web Worker is inlined into the script, so games against the AI work offline. The page draws under the status bar of an installed app (`viewport-fit=cover`): screens are padded by the safe-area insets (`--sat/--sar/--sab/--sal` in `styles.css`), the game screen too, so the board is sized inside them. The Capacitor apps will not register the service worker (the app bundles its files).

## Commands

```
npm install        install dependencies
npm run dev        client in development mode
npm run build      build the client into apps/client/dist
npm run pages      single-file build into the root index.html (GitHub Pages)
npm test           tests (rules, player view, series, bots)
npm run typecheck  type check all packages
npm run sim -- --games 20 --a hard:miner --b normal:jack    bot tournament (stable model)
npm run sim -- --games 40 --a hard:jack@b --b hard:jack@a --budget 500    model B vs model A, 0.5 s per move
npm run sim -- --a hard:jack@b --b hard:jack@a --tune b.ability=3          tuning experiment
npx tsx tools/first-move.ts --pairs 40 --seed 1 --budget 1000             first-move advantage (Hard self-play)
npm run replay -- 20261210-153012-k3f9 --at 24 --think                      what the AI would play now at move 24 of a recorded game
```
