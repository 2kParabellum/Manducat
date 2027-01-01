// A room: two seats, a best-of-N series, the current game's truth and the move clock.
// The room never trusts a client: moves are checked with isLegalAction, every player gets only their own view.
import {
  applyAction, createGame, createSeries, getPlayerView, listActions, newGameId, opponent, randomSeed, recordGame, redactAction,
  redactEvents, resign, seriesChars, seriesWinner, startRecord, syncRecord,
} from '@manducat/core';
import type { Action, CharacterId, GameEvent, GameRecord, GameState, Player, SeriesState, Side } from '@manducat/core';
import { MOVE_TIME_MS } from '@manducat/protocol';
import type { BestOf, RoomInfo, RoomPhase, ServerMsg } from '@manducat/protocol';

/** A player as the room sees them (owned by the hub). */
export interface Member {
  id: string;
  name: string;
  send(msg: ServerMsg): void;
  readonly online: boolean;
}

interface Seat {
  member: Member;
  deck: CharacterId[];
  ready: boolean;
  left: boolean;
}

export interface RoomHooks {
  /** The open games list may have changed. */
  lobbyChanged(): void;
  /** The room is empty for good: the hub forgets it. */
  closed(room: Room): void;
}

const SIDES: readonly Side[] = ['a', 'b'];
/** A room nobody is connected to is dropped after this long (a game in progress first runs out its clock). */
export const ROOM_IDLE_MS = 5 * 60_000;
const other = (s: Side): Side => (s === 'a' ? 'b' : 'a');

export class Room {
  phase: RoomPhase = 'waiting';
  readonly seats: Partial<Record<Side, Seat>> = {};
  private series: SeriesState | null = null;
  private seriesId = '';
  private colors: Record<Side, Player> | null = null;
  private state: GameState | null = null;
  private record: GameRecord | null = null;
  private deadline = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private done = false;
  /** When the host started waiting (the lobby shows how long). */
  readonly createdAt = Date.now();

  constructor(
    readonly code: string,
    readonly bestOf: BestOf,
    public open: boolean,
    host: Member,
    deck: CharacterId[],
    private readonly hooks: RoomHooks,
    private readonly moveTimeMs = MOVE_TIME_MS,
    private readonly idleMs = ROOM_IDLE_MS,
  ) {
    this.seats.a = { member: host, deck, ready: false, left: false };
  }

  get hostName(): string { return this.seats.a!.member.name; }
  /** Shown in the lobby: open, waiting, the host is connected. */
  get listed(): boolean { return this.open && this.phase === 'waiting' && this.seats.a!.member.online; }

  /** The host shows the waiting game in the lobby or hides it. */
  setOpen(m: Member, open: boolean): void {
    if (this.sideOf(m) !== 'a' || this.phase !== 'waiting' || this.open === open) return;
    this.open = open;
    this.broadcastRoom();
    this.hooks.lobbyChanged();
  }

  sideOf(m: Member): Side | null {
    return SIDES.find(s => this.seats[s]?.member === m && !this.seats[s]!.left) ?? null;
  }

  // ---------- joining and leaving ----------

  join(m: Member, deck: CharacterId[]): void {
    this.seats.b = { member: m, deck, ready: false, left: false };
    this.series = createSeries(this.bestOf, { a: this.seats.a!.deck, b: deck });
    this.seriesId = newGameId();
    this.hooks.lobbyChanged();
    this.startGame();
  }

  /** A player comes back (reconnects) or opens the app again: everything they need to resume. */
  attach(m: Member): void {
    const side = this.sideOf(m);
    if (!side) return;
    this.clearIdle();
    m.send({ t: 'room', room: this.info(side) });
    if (this.state && this.colors) {
      const color = this.colors[side];
      m.send({ t: 'game', u: { kind: 'start', view: getPlayerView(this.state, color) } });
      if (this.phase === 'playing') m.send(this.clockMsg());
      else if (this.record) m.send({ t: 'record', record: this.record });
    }
    this.broadcastRoom();
    this.hooks.lobbyChanged();
  }

  /** The connection dropped: the seat is kept, the clock keeps running. */
  detach(): void {
    this.broadcastRoom();
    this.hooks.lobbyChanged();
    this.closeIfAbandoned();
  }

  leave(m: Member): void {
    const side = this.sideOf(m);
    if (!side) return;
    if (this.phase === 'waiting') return this.close();
    if (this.phase === 'playing') this.endByResign(this.colors![side], 'surrender');
    this.seats[side]!.left = true;
    this.phase = 'over';   // no next game or rematch without this player
    this.broadcastRoom();
    if (SIDES.every(s => this.seats[s]?.left)) this.close();
  }

  /** Nobody is connected any more: drop the room after a while (a game in progress is decided by its clock first). */
  closeIfAbandoned(): void {
    const present = SIDES.some(s => this.seats[s] && !this.seats[s]!.left && this.seats[s]!.member.online);
    if (present || this.phase === 'playing') return this.clearIdle();
    if (!this.idleTimer) this.idleTimer = setTimeout(() => { this.idleTimer = null; this.close(); }, this.idleMs);
  }

  private clearIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  close(): void {
    if (this.done) return;
    this.done = true;
    this.stopClock();
    this.clearIdle();
    for (const s of SIDES) {
      const seat = this.seats[s];
      if (seat && !seat.left) {
        seat.left = true;
        seat.member.send({ t: 'closed', reason: 'expired' });
      }
    }
    this.hooks.closed(this);
    this.hooks.lobbyChanged();
  }

  // ---------- playing ----------

  act(m: Member, a: Action, n: number): void {
    const side = this.sideOf(m);
    const s = this.state;
    if (!side || !s || this.phase !== 'playing' || s.result || n !== s.moveNumber) return;
    const color = this.colors![side];
    if (s.turn !== color || typeof a !== 'object' || a === null) return;
    // Apply the server's own copy of the matching legal action, never the object the client sent
    const key = JSON.stringify(a);
    const legal = listActions(s, color).find(x => JSON.stringify(x) === key);
    if (!legal) return;
    const events = applyAction(s, legal);
    this.record!.moves.push({ p: color, a: legal });
    syncRecord(this.record!, s);
    this.broadcastMove(events, color, legal);
    if (s.result) this.finishGame();
    else this.startClock();
  }

  resign(m: Member): void {
    const side = this.sideOf(m);
    if (side && this.phase === 'playing') this.endByResign(this.colors![side], 'surrender');
  }

  /** "Next game" between series games, "Rematch" after the series. */
  next(m: Member): void {
    const side = this.sideOf(m);
    if (!side || (this.phase !== 'between' && this.phase !== 'over')) return;
    if (this.seats[other(side)]?.left) return;
    this.seats[side]!.ready = true;
    if (!SIDES.every(s => this.seats[s]?.ready)) return this.broadcastRoom();
    if (this.phase === 'over') {
      this.series = createSeries(this.bestOf, { a: this.seats.a!.deck, b: this.seats.b!.deck });
      this.seriesId = newGameId();
    }
    this.startGame();
  }

  renamed(): void { this.broadcastRoom(); this.hooks.lobbyChanged(); }

  private startGame(): void {
    const series = this.series!;
    const chars = seriesChars(series);
    // The first game's colors are drawn; after that they swap every game (the next series game and a rematch)
    const aColor: Player = this.colors ? this.colors.b : Math.random() < 0.5 ? 'blue' : 'red';
    this.colors = { a: aColor, b: opponent(aColor) };
    const byColor = { [aColor]: chars.a, [opponent(aColor)]: chars.b } as Record<Player, CharacterId>;
    this.state = createGame({ chars: byColor, seed: randomSeed() });
    const player = (side: Side) => ({ kind: 'human' as const, name: this.seats[side]!.member.name });
    const gameNo = series.games.length + 1;
    this.record = startRecord(this.state, {
      mode: 'online',
      players: { [aColor]: player('a'), [opponent(aColor)]: player('b') } as Record<Player, ReturnType<typeof player>>,
      title: this.bestOf === 1 ? 'Online game' : `Online · Best of ${this.bestOf}`,
      series: this.bestOf > 1 ? { id: this.seriesId, game: gameNo, bestOf: this.bestOf } : undefined,
    });
    this.phase = 'playing';
    for (const s of SIDES) this.seats[s]!.ready = false;
    this.broadcastRoom();
    for (const s of SIDES) {
      this.seats[s]!.member.send({ t: 'game', u: { kind: 'start', view: getPlayerView(this.state, this.colors[s]) } });
    }
    this.startClock();
  }

  private broadcastMove(events: GameEvent[], actor: Player, action: Action | null): void {
    for (const side of SIDES) {
      const color = this.colors![side];
      this.seats[side]!.member.send({
        t: 'game',
        u: {
          kind: 'action',
          view: getPlayerView(this.state!, color),
          events: redactEvents(events, color),
          actor,
          action: action && redactAction(action, actor, color),
        },
      });
    }
  }

  private endByResign(color: Player, reason: 'surrender' | 'timeout'): void {
    const s = this.state!;
    const events = resign(s, color, reason);
    if (!events.length) return;
    this.record!.moves.push({ p: color, resign: true });
    syncRecord(this.record!, s);
    this.broadcastMove(events, color, null);
    this.finishGame();
  }

  private finishGame(): void {
    this.stopClock();
    const r = this.state!.result!;
    const winner = SIDES.find(s => this.colors![s] === r.winner)!;
    recordGame(this.series!, winner);
    this.phase = seriesWinner(this.series!) ? 'over' : 'between';
    for (const s of SIDES) this.seats[s]!.member.send({ t: 'record', record: this.record! });
    this.broadcastRoom();
    this.closeIfAbandoned();
  }

  // ---------- the move clock ----------

  private startClock(): void {
    this.stopClock();
    this.deadline = Date.now() + this.moveTimeMs;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.phase === 'playing' && this.state && !this.state.result) this.endByResign(this.state.turn, 'timeout');
    }, this.moveTimeMs);
    const msg = this.clockMsg();
    for (const s of SIDES) this.seats[s]!.member.send(msg);
  }

  private stopClock(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private clockMsg(): ServerMsg {
    return { t: 'clock', turn: this.state!.turn, left: Math.max(0, this.deadline - Date.now()) };
  }

  // ---------- room info ----------

  info(you: Side): RoomInfo {
    const seat = (s: Side) => {
      const x = this.seats[s];
      return x && { name: x.member.name, online: x.member.online && !x.left, ready: x.ready, left: x.left };
    };
    const players: RoomInfo['players'] = {};
    for (const s of SIDES) { const x = seat(s); if (x) players[s] = x; }
    return {
      code: this.code, bestOf: this.bestOf, open: this.open, you, players, phase: this.phase,
      series: this.series, colors: this.colors,
    };
  }

  private broadcastRoom(): void {
    for (const s of SIDES) {
      const seat = this.seats[s];
      if (seat && !seat.left) seat.member.send({ t: 'room', room: this.info(s) });
    }
  }
}
