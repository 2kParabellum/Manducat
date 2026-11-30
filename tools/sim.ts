// Bot tournament for balancing and for comparing AI models. Examples:
//   npm run sim -- --games 20 --a normal:miner --b normal:jack
//   npm run sim -- --games 40 --a hard:jack@b --b hard:jack@a          (model B vs model A)
//   npm run sim -- --games 40 --a hard:jack@b --b hard:jack@a --budget 300   (faster, shorter thinking)
//   npm run sim -- --a hard:jack@b --b hard:jack@a --tune b.ability=3,b.flipCost=1   (tuning experiment)
import { CHARACTER_IDS } from '@manducat/core';
import type { CharacterId } from '@manducat/core';
import { MODEL_IDS, STABLE_MODEL, playSeries, tune } from '@manducat/ai';
import type { Difficulty, ModelId, Side } from '@manducat/ai';

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

function side(spec: string): Side & { model: ModelId } {
  const [rest, model = STABLE_MODEL] = spec.split('@') as [string, ModelId?];
  const [difficulty, char] = rest.split(':') as [Difficulty, CharacterId];
  if (!CHARACTER_IDS.includes(char)) throw new Error(`unknown character ${char}`);
  if (!MODEL_IDS.includes(model)) throw new Error(`unknown model ${model}`);
  return { difficulty, char, model };
}

const games = Number(arg('games', '10'));
const a = side(arg('a', 'normal:jack'));
const b = side(arg('b', 'easy:jack'));
const seed = Number(arg('seed', '1'));
const budget = process.argv.includes('--budget') ? Number(arg('budget', '0')) : undefined;
for (const kv of process.argv.includes('--tune') ? arg('tune', '').split(',') : []) {
  const [k, v] = kv.split('=');
  const [model, key] = k.split('.') as [ModelId, string];
  tune(model, key, Number(v));
}
const name = (x: Side & { model: ModelId }) => `${x.difficulty}:${x.char}@${x.model}`;
const s = playSeries(games, a, b, seed, budget, (g, wa, wb) => process.stderr.write(`\r${g}/${games}  ${wa}:${wb}  `));
process.stderr.write('\n');
console.log(`${name(a)} vs ${name(b)} — ${s.winsA}:${s.winsB}` + (s.unfinished ? ` (unfinished ${s.unfinished})` : ''));
console.log(JSON.stringify({ reasons: s.reasons, abilities: s.abilities, avgMoves: s.avgMoves, avgMs: s.avgMs, maxMs: s.maxMs }));
