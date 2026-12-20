// The session is the only way the UI talks to a game.
// LocalSession (AI or hot-seat) and OnlineSession (a game on the server) implement it; the game UI is the same.
import type { Action, Player } from '@manducat/core';
import type { GameUpdate } from '@manducat/protocol';

export type SessionUpdate =
  | GameUpdate
  | { kind: 'thinking'; player: Player }
  /** Online: whose move it is and until when (local clock, ms since epoch). */
  | { kind: 'clock'; player: Player; deadline: number };

export interface SessionInfo {
  mode: 'ai' | 'hotseat' | 'online';
  /** Which colors are played on this device. */
  localSeats: Player[];
  /** Bot's color (in a game against the AI). */
  botSeat: Player | null;
  /** Online: the players' nicknames. */
  names?: Partial<Record<Player, string>>;
}

export interface GameSession {
  readonly info: SessionInfo;
  subscribe(listener: (u: SessionUpdate) => void): () => void;
  start(): void;
  /** Submit an action. false — the action was rejected. */
  submit(action: Action): boolean;
  resign(player: Player): void;
  dispose(): void;
}
