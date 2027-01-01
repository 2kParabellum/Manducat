// Online play: the messages between the client and the server (JSON over one WebSocket).
// The server keeps the truth (GameState) and sends every player only their own view and redacted events,
// in the same shape a local session gives the game screen (GameUpdate).
import type { Action, CharacterId, GameEvent, GameRecord, Player, PlayerView, SeriesState, Side } from '@manducat/core';

/** Bumped on breaking changes: an older client is told to update. */
export const PROTOCOL_VERSION = 1;

/** Time for one move; a player who runs out of it loses the game. */
export const MOVE_TIME_MS = 60_000;
/** Room codes: no 0/O, 1/I/L — easy to read out and type. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;
export const NAME_MAX = 16;

export type BestOf = 1 | 3 | 5;

/** What a game screen gets: the game's start or a move (the same as a local session's updates). */
export type GameUpdate =
  | { kind: 'start'; view: PlayerView }
  /** action === null if the move is secret for this viewer. */
  | { kind: 'action'; view: PlayerView; events: GameEvent[]; actor: Player; action: Action | null };

export interface SeatInfo {
  name: string;
  /** Connected right now. */
  online: boolean;
  /** Pressed "Next game" / "Rematch". */
  ready?: boolean;
  /** Left the room for good. */
  left?: boolean;
}

export type RoomPhase =
  | 'waiting'   // the host waits for an opponent
  | 'playing'   // a game is on
  | 'between'   // a series game ended, the next one starts when both are ready
  | 'over';     // the series ended; a rematch starts when both are ready

export interface RoomInfo {
  code: string;
  bestOf: BestOf;
  /** Listed in the lobby. */
  open: boolean;
  /** This player's side: a = the host, b = the guest. */
  you: Side;
  players: Partial<Record<Side, SeatInfo>>;
  phase: RoomPhase;
  series: SeriesState | null;
  /** Colors of the current (or last) game. */
  colors: Record<Side, Player> | null;
}

export interface LobbyGame {
  code: string;
  host: string;
  bestOf: BestOf;
  /** How long the host has been waiting, in seconds, when the list was sent. */
  waitS?: number;
}

export type ClientMsg =
  /** First message. id + secret: a guest identity kept on the device (it lets a player come back to their seat). */
  | { t: 'hello'; v: number; id: string; secret: string; name: string }
  | { t: 'name'; name: string }
  | { t: 'create'; bestOf: BestOf; open: boolean; deck: CharacterId[] }
  | { t: 'join'; code: string; deck: CharacterId[] }
  | { t: 'leave' }
  /** The host, while waiting: show the game in the open games list or hide it (private: by link or code only). */
  | { t: 'visibility'; open: boolean }
  /** Receive the list of open games (and its changes) or stop. */
  | { t: 'lobby'; watch: boolean }
  /** n: the move number the client saw; a stale action is ignored. */
  | { t: 'act'; a: Action; n: number }
  | { t: 'resign' }
  /** Ready for the next game of the series, or for a rematch. */
  | { t: 'next' }
  | { t: 'ping' };

export type ErrorCode = 'version' | 'auth' | 'not-found' | 'full' | 'started' | 'bad' | 'in-room';

export type ServerMsg =
  | { t: 'welcome'; name: string }
  | { t: 'error'; code: ErrorCode; message: string }
  | { t: 'room'; room: RoomInfo }
  /** This player is no longer in a room (left, or it closed). */
  | { t: 'closed'; reason: 'left' | 'expired' }
  /** Open games, and how many players are connected (the menu shows both). */
  | { t: 'lobby'; games: LobbyGame[]; online?: number }
  | { t: 'game'; u: GameUpdate }
  /** Whose move it is and how long they have left (ms, measured when the message was sent). */
  | { t: 'clock'; turn: Player; left: number }
  /** A finished game's full record, for the history. */
  | { t: 'record'; record: GameRecord }
  | { t: 'pong' };

export function isValidCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every(c => CODE_ALPHABET.includes(c));
}

/** Room codes are typed by people: upper case, spaces and dashes dropped. */
export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

/** A nickname: trimmed, single spaces, at most NAME_MAX characters; empty → "Player". */
export function cleanName(raw: string): string {
  const s = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  return s || 'Player';
}
