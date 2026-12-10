# Game records

Each file is one game: `<id>.json`, written by the game (Settings → GitHub, or ☁ in Game history) or exported by hand.
Format: `GameRecord` in `packages/core/src/record.ts` — layout, rules, every move and, for AI moves, the bot's thinking.

```
npm run replay -- <id>                     the game move by move with the AI's choices
npm run replay -- <id> --at 24 --think     the position before move 24 and what the AI would play there now
```
