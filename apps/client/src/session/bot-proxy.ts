// The AI opponent as seen by a local session: runs in a Web Worker when possible,
// falls back to the page's own thread (e.g. an embedded viewer that forbids workers).
import { createBot } from '@manducat/ai';
import type { Bot, Difficulty, ModelId } from '@manducat/ai';
import type { Action, GameEvent, MoveThought, Player, PlayerView } from '@manducat/core';
import BotWorker from './bot-worker?worker&inline';

export type BotRequest =
  | { type: 'init'; player: Player; difficulty: Difficulty; model?: ModelId }
  | { type: 'observe'; view: PlayerView; events: readonly GameEvent[] }
  | { type: 'choose'; id: number; view: PlayerView };

export type BotReply = { type: 'action'; id: number; action: Action; thought: MoveThought | null };

/** The bot's move and what it thought about it. */
export interface BotMove { action: Action; thought: MoveThought | null }

const moveOf = (bot: Bot, view: PlayerView): BotMove => {
  const action = bot.chooseAction(view);
  return { action, thought: bot.lastThought?.() ?? null };
};

export class BotProxy {
  private worker: Worker | null = null;
  private local: Bot | null = null;
  private nextId = 1;
  private pending = new Map<number, (m: BotMove) => void>();

  constructor(readonly player: Player, difficulty: Difficulty, model?: ModelId) {
    try {
      this.worker = new BotWorker();
      this.worker.onmessage = (e: MessageEvent<BotReply>) => {
        const done = this.pending.get(e.data.id);
        this.pending.delete(e.data.id);
        done?.({ action: e.data.action, thought: e.data.thought });
      };
      this.worker.onerror = () => this.fallback(difficulty, model);
      this.post({ type: 'init', player, difficulty, model });
    } catch {
      this.fallback(difficulty, model);
    }
  }

  observe(view: PlayerView, events: readonly GameEvent[]): void {
    this.history.push({ view, events });
    if (this.local) this.local.observe(view, events);
    else this.post({ type: 'observe', view, events });
  }

  chooseAction(view: PlayerView): Promise<BotMove> {
    if (this.local) {
      const bot = this.local;
      // Let the page paint the "thinking" state before the search blocks it
      return new Promise(res => setTimeout(() => res(moveOf(bot, view)), 0));
    }
    const id = this.nextId++;
    return new Promise(res => {
      this.pending.set(id, res);
      this.post({ type: 'choose', id, view });
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
  }

  /** Everything observed so far: replayed into an in-page bot if the worker fails. */
  private history: { view: PlayerView; events: readonly GameEvent[] }[] = [];

  private post(m: BotRequest): void {
    this.worker!.postMessage(m);
  }

  private fallback(difficulty: Difficulty, model?: ModelId): void {
    if (this.local) return;
    this.worker?.terminate();
    this.worker = null;
    const bot = createBot(this.player, difficulty, { model });
    for (const h of this.history) bot.observe(h.view, h.events);
    this.local = bot;
    // Requests that were waiting for the worker are answered here
    const waiting = [...this.pending.values()];
    this.pending.clear();
    if (waiting.length) {
      const view = this.history[this.history.length - 1]?.view;
      if (view) for (const res of waiting) setTimeout(() => res(moveOf(bot, view)), 0);
    }
  }
}
