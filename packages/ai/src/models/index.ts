// AI models registry. A model is frozen once a newer one is added: a new idea goes into a new model,
// is compared with the previous one by `npm run sim -- --a hard:jack@b --b hard:jack@a`,
// and becomes STABLE_MODEL only when it wins.
import type { Player } from '@manducat/core';
import type { Bot, BotOptions, Difficulty } from '../bot';
import { createBotA } from './a/bot';
import { createBotB } from './b/bot';
import { W as WB } from './b/evaluate';
import { SEARCH as SB } from './b/search';
import { createBotC } from './c/bot';
import { W as WC } from './c/evaluate';
import { SEARCH as SC } from './c/search';

export type ModelId = 'a' | 'b' | 'c';

export interface ModelDef {
  readonly id: ModelId;
  readonly name: string;
  readonly description: string;
  create(player: Player, difficulty: Difficulty, opts: BotOptions): Bot;
  /** Tunable numbers (evaluation weights, search parameters) — for tuning experiments only. */
  readonly params?: Record<string, unknown>[];
}

export const MODELS: Readonly<Record<ModelId, ModelDef>> = {
  a: {
    id: 'a',
    name: 'Model A',
    description: 'The original AI: fixed-depth expectimax (2 plies, Hard looks 3 plies at the best candidates).',
    create: createBotA,
  },
  b: {
    id: 'b',
    name: 'Model B',
    description: 'Iterative deepening alpha-beta with quiescence, effect-aware evaluation, Hard thinks up to 2 s.',
    create: createBotB,
    params: [WB, SB],
  },
  c: {
    id: 'c',
    name: 'Model C',
    description: 'Model B made faster, so it sees deeper in the same 2 s: pruning through flips, flip outcomes grouped into classes, a transposition table.',
    create: createBotC,
    params: [WC, SC, WC.power],   // power: tune c.8=4 sets the value of a face-up 8
  },
};

export const MODEL_IDS = Object.keys(MODELS) as ModelId[];

/** The model used by the campaign and by default. */
export const STABLE_MODEL: ModelId = 'c';

/** Tuning: set a model's numeric parameter by name, e.g. tune('b', 'ability', 3). */
export function tune(model: ModelId, key: string, value: number): void {
  const holder = MODELS[model].params?.find(p => key in p && typeof p[key] === 'number');
  if (!holder) throw new Error(`model ${model} has no numeric parameter ${key}`);
  holder[key] = value;
}
