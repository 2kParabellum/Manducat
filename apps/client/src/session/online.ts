// A game played on the server: moves go there, the server's updates (this player's view only) come back.
import { opponent } from '@manducat/core';
import type { Action, Player, PlayerView } from '@manducat/core';
import type { GameUpdate } from '@manducat/protocol';
import type { OnlineClient } from '../online/client';
import type { GameSession, SessionInfo, SessionUpdate } from './types';

export class OnlineSession implements GameSession {
  readonly info: SessionInfo;
  private view: PlayerView;
  /** A move was sent and its update has not come back yet. */
  private waiting = false;
  private started = false;
  private buffered: SessionUpdate[] = [];
  private readonly listeners = new Set<(u: SessionUpdate) => void>();
  private disposed = false;

  constructor(private readonly client: OnlineClient, readonly color: Player, names: Record<Player, string>, start: PlayerView) {
    this.info = { mode: 'online', localSeats: [color], botSeat: null, names };
    this.view = start;
  }

  get currentView(): PlayerView { return this.view; }

  subscribe(listener: (u: SessionUpdate) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(): void {
    this.started = true;
    this.emit({ kind: 'start', view: this.view });
    this.thinking();
    const b = this.buffered;
    this.buffered = [];
    for (const u of b) this.emit(u);
  }

  /** An update from the server. */
  push(u: GameUpdate): void {
    this.view = u.view;
    this.waiting = false;
    this.deliver(u);
    if (u.kind === 'action') this.thinking();
  }

  /** The move clock from the server: `left` ms for the player to move. */
  clock(player: Player, left: number): void {
    this.deliver({ kind: 'clock', player, deadline: Date.now() + left });
  }

  submit(action: Action): boolean {
    const v = this.view;
    if (this.disposed || this.waiting || v.result || v.turn !== this.color) return false;
    this.waiting = true;
    this.client.send({ t: 'act', a: action, n: v.moveNumber });
    return true;
  }

  resign(): void {
    if (!this.disposed && !this.view.result) this.client.send({ t: 'resign' });
  }

  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
  }

  /** The opponent's dots while they think. */
  private thinking(): void {
    const v = this.view;
    if (!v.result && v.turn !== this.color) this.deliver({ kind: 'thinking', player: opponent(this.color) });
  }

  private deliver(u: SessionUpdate): void {
    if (this.started) this.emit(u); else this.buffered.push(u);
  }

  private emit(u: SessionUpdate): void {
    if (this.disposed) return;
    for (const l of this.listeners) l(u);
  }
}
