// Bot: remembers what it has seen and picks a move from its player view.
// The same bot works in the browser and (in the future) on a server.
// Several AI models live side by side (see models/index.ts); the difficulty is a separate knob of each model.
import type { Action, GameEvent, MoveThought, Player, PlayerView } from '@manducat/core';
import { MODELS, STABLE_MODEL } from './models';
import type { ModelId } from './models';

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface Bot {
  readonly player: Player;
  readonly difficulty: Difficulty;
  readonly model: ModelId;
  /** Tell the bot the new view and the events it saw. */
  observe(view: PlayerView, events: readonly GameEvent[]): void;
  /** Choose an action (call when it is the bot's turn). */
  chooseAction(view: PlayerView): Action;
  /** What the bot thought about its last chosen move (search statistics, best alternatives); models may not report it. */
  lastThought?(): MoveThought | null;
}

export interface BotOptions {
  random?: () => number;
  /** AI model; the latest stable one by default. */
  model?: ModelId;
  /** Override the thinking time budget, ms (models with a time-limited search). */
  budgetMs?: number;
  /** Search exactly this deep with no time limit (deterministic: tests, puzzles). */
  depth?: number;
}

export function createBot(player: Player, difficulty: Difficulty, opts: BotOptions = {}): Bot {
  return MODELS[opts.model ?? STABLE_MODEL].create(player, difficulty, opts);
}
