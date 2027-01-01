// The hub: guest identities, connections, rooms by code and the open games list.
// It knows nothing about sockets: main.ts feeds it text messages, tests feed it fake connections.
import { CHARACTER_IDS, isValidDeck } from '@manducat/core';
import type { CharacterId } from '@manducat/core';
import { CODE_ALPHABET, CODE_LENGTH, PROTOCOL_VERSION, cleanName, isValidCode, normalizeCode } from '@manducat/protocol';
import type { BestOf, ClientMsg, ErrorCode, LobbyGame, ServerMsg } from '@manducat/protocol';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { Room } from './room';
import type { Member } from './room';

export interface Connection {
  send(text: string): void;
  close(): void;
}

export interface HubOptions {
  moveTimeMs?: number;
  idleMs?: number;
  /** How long changes of the player count are gathered before the lobby is sent again. */
  countDelayMs?: number;
}

/** A guest: an id + secret the device keeps; the secret proves it is the same device after a reconnect. */
class Player implements Member {
  conn: Connection | null = null;
  room: Room | null = null;
  watchingLobby = false;
  constructor(readonly id: string, readonly secretHash: Buffer, public name: string) {}
  get online(): boolean { return this.conn !== null; }
  send(msg: ServerMsg): void { this.conn?.send(JSON.stringify(msg)); }
}

const hash = (s: string): Buffer => createHash('sha256').update(s).digest();
const isId = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(s);
const BEST_OF: readonly number[] = [1, 3, 5];

export class Hub {
  private readonly players = new Map<string, Player>();
  private readonly rooms = new Map<string, Room>();
  private lobbyQueued = false;
  private countTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly opts: HubOptions = {}) {}

  get stats() { return { players: this.players.size, online: [...this.players.values()].filter(p => p.online).length, rooms: this.rooms.size }; }

  /** A new connection; returns what to call with its messages and when it closes. */
  connect(conn: Connection): { message(text: string): void; close(): void } {
    let me: Player | null = null;
    const fail = (code: ErrorCode, message: string) => conn.send(JSON.stringify({ t: 'error', code, message } satisfies ServerMsg));
    return {
      message: text => {
        let msg: ClientMsg;
        try { msg = JSON.parse(text) as ClientMsg; } catch { return fail('bad', 'Not JSON'); }
        if (!msg || typeof msg !== 'object') return fail('bad', 'Not a message');
        try {
          if (!me) {
            if (msg.t !== 'hello') return fail('bad', 'Say hello first');
            me = this.hello(conn, msg, fail);
            return;
          }
          this.handle(me, msg, fail);
        } catch (e) {
          fail('bad', `Server error: ${(e as Error).message}`);
        }
      },
      close: () => {
        if (!me || me.conn !== conn) return;
        me.conn = null;
        if (me.watchingLobby) me.watchingLobby = false;
        me.room?.detach();
        this.forgetIfIdle(me);
        this.countChanged();
      },
    };
  }

  private hello(conn: Connection, msg: Extract<ClientMsg, { t: 'hello' }>, fail: (c: ErrorCode, m: string) => void): Player | null {
    if (msg.v !== PROTOCOL_VERSION) { fail('version', 'Please update the game to play online'); return null; }
    if (!isId(msg.id) || typeof msg.secret !== 'string' || msg.secret.length < 16 || msg.secret.length > 128) {
      fail('auth', 'Bad guest identity'); return null;
    }
    let p = this.players.get(msg.id);
    const h = hash(msg.secret);
    if (p && !timingSafeEqual(p.secretHash, h)) { fail('auth', 'This guest id belongs to another device'); return null; }
    if (!p) {
      p = new Player(msg.id, h, cleanName(String(msg.name ?? '')));
      this.players.set(p.id, p);
    } else {
      p.name = cleanName(String(msg.name ?? p.name));
      // The same device connected again: the old connection is replaced
      const old = p.conn;
      p.conn = null;
      old?.close();
    }
    p.conn = conn;
    p.send({ t: 'welcome', name: p.name });
    p.room?.attach(p);
    this.countChanged();
    return p;
  }

  private handle(me: Player, msg: ClientMsg, fail: (c: ErrorCode, m: string) => void): void {
    switch (msg.t) {
      case 'ping': return me.send({ t: 'pong' });
      case 'name':
        me.name = cleanName(String(msg.name ?? ''));
        me.send({ t: 'welcome', name: me.name });
        return me.room?.renamed();
      case 'lobby':
        me.watchingLobby = !!msg.watch;
        if (me.watchingLobby) me.send(this.lobbyMsg());
        return;
      case 'create': {
        if (me.room) return fail('in-room', 'You are in a game already');
        if (!BEST_OF.includes(msg.bestOf)) return fail('bad', 'Bad format');
        const deck = this.deck(msg.deck);
        if (!deck) return fail('bad', 'Bad deck');
        const room = new Room(this.newCode(), msg.bestOf as BestOf, !!msg.open, me, deck, {
          lobbyChanged: () => this.lobbyChanged(),
          closed: r => this.roomClosed(r),
        }, this.opts.moveTimeMs, this.opts.idleMs);
        this.rooms.set(room.code, room);
        me.room = room;
        room.attach(me);
        return;
      }
      case 'join': {
        if (me.room) return fail('in-room', 'You are in a game already');
        const code = normalizeCode(String(msg.code ?? ''));
        const room = isValidCode(code) ? this.rooms.get(code) : undefined;
        if (!room) return fail('not-found', `No game with code ${code || '?'}`);
        if (room.phase !== 'waiting' || room.seats.b) return fail('full', 'This game has started already');
        if (room.seats.a!.member === me) return fail('bad', 'This is your own game');
        const deck = this.deck(msg.deck);
        if (!deck) return fail('bad', 'Bad deck');
        me.room = room;
        room.join(me, deck);
        return;
      }
      case 'leave': {
        const room = me.room;
        me.room = null;
        room?.leave(me);
        me.send({ t: 'closed', reason: 'left' });
        return;
      }
      case 'act': return me.room?.act(me, msg.a, msg.n);
      case 'visibility': return me.room?.setOpen(me, !!msg.open);
      case 'resign': return me.room?.resign(me);
      case 'next': return me.room?.next(me);
      default: return fail('bad', 'Unknown message');
    }
  }

  private deck(raw: unknown): CharacterId[] | null {
    if (!Array.isArray(raw)) return null;
    const list = raw.map(String);
    return isValidDeck(list, CHARACTER_IDS) ? (list as CharacterId[]) : null;
  }

  private newCode(): string {
    for (;;) {
      let code = '';
      for (let k = 0; k < CODE_LENGTH; k++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
  }

  private roomClosed(room: Room): void {
    this.rooms.delete(room.code);
    for (const s of ['a', 'b'] as const) {
      const p = room.seats[s]?.member as Player | undefined;
      if (p && p.room === room) { p.room = null; this.forgetIfIdle(p); }
    }
  }

  /** A guest with no connection and no room is forgotten (their id works again as a new guest). */
  private forgetIfIdle(p: Player): void {
    if (!p.conn && !p.room) this.players.delete(p.id);
  }

  lobby(): LobbyGame[] {
    const now = Date.now();
    return [...this.rooms.values()].filter(r => r.listed)
      .sort((x, y) => x.createdAt - y.createdAt)
      .map(r => ({ code: r.code, host: r.hostName, bestOf: r.bestOf, waitS: Math.round((now - r.createdAt) / 1000) }));
  }

  private lobbyMsg(): ServerMsg {
    return { t: 'lobby', games: this.lobby(), online: this.stats.online };
  }

  /** Someone connected or left: the count goes out with the next lobby message, at most once per countDelayMs. */
  private countChanged(): void {
    if (this.countTimer) return;
    this.countTimer = setTimeout(() => { this.countTimer = null; this.lobbyChanged(); }, this.opts.countDelayMs ?? 2000);
    this.countTimer.unref?.();
  }

  /** Sends the open games list to everyone watching it, once per tick however many rooms changed. */
  private lobbyChanged(): void {
    if (this.lobbyQueued) return;
    this.lobbyQueued = true;
    queueMicrotask(() => {
      this.lobbyQueued = false;
      const msg = this.lobbyMsg();
      for (const p of this.players.values()) if (p.watchingLobby && p.online) p.send(msg);
    });
  }
}
