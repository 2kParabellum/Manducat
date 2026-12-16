# Current State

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
6. ☐ Ability playbook: for every ability its real use cases as evaluation features / root plans + puzzles
   (e.g. Defender: shield an 8 and flip the cards around it; Witch: curse to turn a threat around; Miner: mine the escape cell).
7. ☐ Model C: information set search (ISMCTS) with determinization, compare with B.
