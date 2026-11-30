# Current State

## AI improvement plan (in progress)

Goal: a smart Hard AI that is interesting to play against. Models are versioned (see ARCHITECTURE.md → AI models).

1. ✅ Model versioning: models/a (frozen original), models/b, registry, STABLE_MODEL, Settings → AI model, `sim ... @model`, `--tune`.
2. ✅ Model B search: iterative deepening alpha-beta, quiescence, flip reductions, killer moves; 2 s on Hard; AI in a Web Worker.
3. ✅ Model B evaluation: trapped threats and forks, shield = delay, ability cooldown value, final countdown.
4. ✅ Puzzle suite (`packages/ai/test/puzzles.test.ts`).
5. ⏳ Tuning B weights by self-play against A.
6. ☐ Ability playbook: for every ability its real use cases as evaluation features / root plans + puzzles
   (e.g. Defender: shield an 8 and flip the cards around it; Witch: curse to turn a threat around; Miner: mine the escape cell).
7. ☐ Model C: information set search (ISMCTS) with determinization, compare with B.
