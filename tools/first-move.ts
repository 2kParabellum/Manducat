// How much is moving first (Blue) worth? Bot self-play on paired deals: every layout is played twice,
// the second time with the owners of all cards swapped, so a lucky deal for one color cancels out.
// Prints one JSON line per game (aggregate them with any tool). Examples:
//   npx tsx tools/first-move.ts --pairs 50 --seed 1 --budget 500
//   npx tsx tools/first-move.ts --pairs 20 --side hard:jack@c
import { applyAction, createGame, getPlayerView, isLegalAction, mulberry32, redactEvents } from '@manducat/core';
import type { CardIdentity, CharacterId, Player } from '@manducat/core';
import { STABLE_MODEL, createBot } from '@manducat/ai';
import type { Difficulty, ModelId } from '@manducat/ai';

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

const pairs = Number(arg('pairs', '10'));
const seed0 = Number(arg('seed', '1'));
const budget = process.argv.includes('--budget') ? Number(arg('budget', '0')) : undefined;
const [rest, model = STABLE_MODEL] = arg('side', 'hard:jack').split('@') as [string, ModelId?];
const [difficulty, char] = rest.split(':') as [Difficulty, CharacterId];

function play(seed: number, layout: (CardIdentity | null)[], swapped: boolean): void {
  const state = createGame({ chars: { blue: char, red: char }, seed, layout });
  const bots = {
    blue: createBot('blue', difficulty, { model, budgetMs: budget, random: mulberry32(seed * 2 + 1) }),
    red: createBot('red', difficulty, { model, budgetMs: budget, random: mulberry32(seed * 2 + 2) }),
  };
  for (const p of ['blue', 'red'] as Player[]) bots[p].observe(getPlayerView(state, p), []);
  let moves = 0;
  while (!state.result && moves < 1000) {
    const p = state.turn;
    const a = bots[p].chooseAction(getPlayerView(state, p));
    if (!isLegalAction(state, p, a)) throw new Error(`illegal action by ${p}: ${JSON.stringify(a)}`);
    const events = applyAction(state, a);
    for (const q of ['blue', 'red'] as Player[]) bots[q].observe(getPlayerView(state, q), redactEvents(events, q));
    moves++;
  }
  console.log(JSON.stringify({
    seed, swapped, winner: state.result?.winner ?? null, reason: state.result?.reason ?? null,
    blue: state.scores.blue, red: state.scores.red, moves,
  }));
}

for (let k = 0; k < pairs; k++) {
  const seed = seed0 + k;
  const layout = createGame({ chars: { blue: char, red: char }, seed }).board
    .map(c => (c && 'value' in c ? { owner: c.owner, value: c.value } as CardIdentity : null));
  const mirrored = layout.map(c => (c && c.owner ? { owner: (c.owner === 'blue' ? 'red' : 'blue') as Player, value: c.value } : c));
  play(seed, layout, false);
  play(seed, mirrored, true);
}
