import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listActions } from '@manducat/core';
import type { Player, PlayerView } from '@manducat/core';
import { PROTOCOL_VERSION } from '@manducat/protocol';
import type { ClientMsg, RoomInfo, ServerMsg } from '@manducat/protocol';
import { Hub } from '../src/hub';

const DECK = ['jack', 'jack', 'jack'];

/** A fake device: its connection, the messages it got, helpers. */
class Device {
  got: ServerMsg[] = [];
  closed = false;
  private link: { message(t: string): void; close(): void } | null = null;
  constructor(private readonly hub: Hub, readonly id: string, readonly secret = `${id}-secret-0123456789`) {}
  connect(name = this.id): this {
    this.closed = false;
    this.link = this.hub.connect({ send: t => this.got.push(JSON.parse(t) as ServerMsg), close: () => { this.closed = true; } });
    this.send({ t: 'hello', v: PROTOCOL_VERSION, id: this.id, secret: this.secret, name });
    return this;
  }
  drop(): void { this.link?.close(); this.link = null; }
  send(m: ClientMsg): void { this.link!.message(JSON.stringify(m)); }
  last<T extends ServerMsg['t']>(t: T): Extract<ServerMsg, { t: T }> | undefined {
    return [...this.got].reverse().find(m => m.t === t) as Extract<ServerMsg, { t: T }> | undefined;
  }
  get room(): RoomInfo { return this.last('room')!.room; }
  get view(): PlayerView { return this.last('game')!.u.view; }
  get color(): Player { return this.room.colors![this.room.you]; }
}

async function flush(): Promise<void> { await Promise.resolve(); }

function startGame(hub: Hub, bestOf: 1 | 3 | 5 = 1) {
  const host = new Device(hub, 'host-device').connect('Ana');
  host.send({ t: 'create', bestOf, open: true, deck: [...DECK] as never });
  const code = host.room.code;
  const guest = new Device(hub, 'guest-device').connect('Bo');
  guest.send({ t: 'join', code: code.toLowerCase(), deck: [...DECK] as never });
  return { host, guest, code };
}

/** The device whose move it is plays its first legal move. */
function playOne(a: Device, b: Device): void {
  const mover = a.view.turn === a.color ? a : b;
  const v = mover.view;
  mover.send({ t: 'act', a: listActions(v as never, v.turn)[0], n: v.moveNumber });
}

describe('online hub', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('tells lobby watchers how many players are online, gathering changes', async () => {
    const hub = new Hub({ countDelayMs: 1000 });
    const watcher = new Device(hub, 'watcher-device').connect();
    watcher.send({ t: 'lobby', watch: true });
    expect(watcher.last('lobby')!.online).toBe(1);
    const a = new Device(hub, 'a-device').connect();
    new Device(hub, 'b-device').connect();
    const before = watcher.got.length;
    vi.advanceTimersByTime(999); await flush();
    expect(watcher.got.length).toBe(before);
    vi.advanceTimersByTime(1); await flush();
    expect(watcher.last('lobby')!.online).toBe(3);
    expect(watcher.got.length).toBe(before + 1);
    a.drop();
    vi.advanceTimersByTime(1000); await flush();
    expect(watcher.last('lobby')!.online).toBe(2);
  });

  it('lets the waiting host make the game public or private, and tells how long it waits', async () => {
    const hub = new Hub();
    const watcher = new Device(hub, 'watcher-device').connect();
    watcher.send({ t: 'lobby', watch: true });
    const host = new Device(hub, 'host-device').connect('Ana');
    host.send({ t: 'create', bestOf: 1, open: false, deck: [...DECK] as never });
    await flush();
    expect(hub.lobby()).toEqual([]);
    vi.advanceTimersByTime(65_000);
    host.send({ t: 'visibility', open: true });
    await flush();
    expect(host.room.open).toBe(true);
    expect(watcher.last('lobby')!.games).toEqual([{ code: host.room.code, host: 'Ana', bestOf: 1, waitS: 65 }]);
    // Only the host, only while waiting
    const guest = new Device(hub, 'guest-device').connect('Bo');
    guest.send({ t: 'visibility', open: false });
    expect(hub.lobby()).toHaveLength(1);
    host.send({ t: 'visibility', open: false });
    await flush();
    expect(watcher.last('lobby')!.games).toEqual([]);
  });

  it('swaps colors every game of a room (series and rematch)', () => {
    const hub = new Hub();
    const { host, guest } = startGame(hub, 3);
    const first = host.color;
    host.send({ t: 'resign' });
    host.send({ t: 'next' }); guest.send({ t: 'next' });
    expect(host.room.phase).toBe('playing');
    expect(host.color).not.toBe(first);
    guest.send({ t: 'resign' });
    host.send({ t: 'next' }); guest.send({ t: 'next' });
    expect(host.color).toBe(first);
  });

  it('creates a room, lists it in the lobby, starts a game when someone joins', async () => {
    const hub = new Hub();
    const watcher = new Device(hub, 'watcher-device').connect();
    watcher.send({ t: 'lobby', watch: true });
    const host = new Device(hub, 'host-device').connect('Ana');
    host.send({ t: 'create', bestOf: 3, open: true, deck: ['miner', 'jack', 'witch'] });
    expect(host.room.phase).toBe('waiting');
    await flush();
    expect(watcher.last('lobby')!.games).toEqual([{ code: host.room.code, host: 'Ana', bestOf: 3, waitS: 0 }]);

    const guest = new Device(hub, 'guest-device').connect('Bo');
    guest.send({ t: 'join', code: host.room.code, deck: [...DECK] as never });
    await flush();
    expect(watcher.last('lobby')!.games).toEqual([]);
    for (const d of [host, guest]) {
      expect(d.room.phase).toBe('playing');
      expect(d.room.players.a!.name).toBe('Ana');
      expect(d.room.players.b!.name).toBe('Bo');
      expect(d.last('clock')!.left).toBe(60_000);
    }
    expect(host.color).not.toBe(guest.color);
    expect(host.view.chars[host.color]).toBe('miner');
    // Each player sees only their own view: no face-down identities, no seed
    expect(host.view.board.every(c => c === null || c.faceUp === false)).toBe(true);
    expect(JSON.stringify(host.got)).not.toContain('"seed"');
  });

  it('applies only legal moves of the player whose turn it is', () => {
    const hub = new Hub();
    const { host, guest } = startGame(hub);
    const waiting = host.view.turn === host.color ? guest : host;
    const mover = waiting === host ? guest : host;
    const before = mover.got.length;
    const v = mover.view;
    waiting.send({ t: 'act', a: listActions(v as never, v.turn)[0], n: v.moveNumber });   // not their turn
    mover.send({ t: 'act', a: { type: 'flip', i: 999 } as never, n: v.moveNumber });       // illegal
    mover.send({ t: 'act', a: listActions(v as never, v.turn)[0], n: v.moveNumber + 5 });  // stale move number
    expect(mover.got.length).toBe(before);
    playOne(host, guest);
    expect(host.view.moveNumber).toBe(v.moveNumber + 1);
    expect(guest.view.moveNumber).toBe(v.moveNumber + 1);
    expect(host.last('game')!.u.kind).toBe('action');
  });

  it('a player who runs out of time loses; both get the record', () => {
    const hub = new Hub({ moveTimeMs: 1000 });
    const { host, guest } = startGame(hub);
    const slow = host.view.turn;
    vi.advanceTimersByTime(1001);
    for (const d of [host, guest]) {
      expect(d.view.result).toMatchObject({ reason: 'timeout', mover: slow });
      expect(d.room.phase).toBe('over');
      const rec = d.last('record')!.record;
      expect(rec.mode).toBe('online');
      expect(rec.result?.reason).toBe('timeout');
      expect(Object.values(rec.players).map(p => p.name).sort()).toEqual(['Ana', 'Bo']);
    }
  });

  it('a reconnecting device gets its seat, the position and the clock back; another device can not take it', () => {
    const hub = new Hub();
    const { host, guest } = startGame(hub);
    playOne(host, guest);
    guest.drop();
    expect(host.room.players.b!.online).toBe(false);
    const thief = new Device(hub, 'guest-device', 'some-other-secret-123456').connect();
    expect(thief.last('error')!.code).toBe('auth');
    guest.got = [];
    guest.connect('Bo');
    expect(guest.room.phase).toBe('playing');
    expect(guest.last('game')!.u.kind).toBe('start');
    expect(guest.view.moveNumber).toBe(host.view.moveNumber);
    expect(guest.last('clock')).toBeDefined();
    expect(host.room.players.b!.online).toBe(true);
  });

  it('a best-of-3 series: next game when both are ready, a rematch after the series', () => {
    const hub = new Hub();
    const { host, guest } = startGame(hub, 3);
    host.send({ t: 'resign' });
    expect(host.room.phase).toBe('between');
    host.send({ t: 'next' });
    expect(guest.room.players.a!.ready).toBe(true);
    expect(guest.room.phase).toBe('between');
    guest.send({ t: 'next' });
    expect(host.room.phase).toBe('playing');
    host.send({ t: 'resign' });
    expect(host.room.phase).toBe('over');
    expect(host.room.series!.wins).toEqual({ a: 0, b: 2 });
    host.send({ t: 'next' });
    guest.send({ t: 'next' });
    expect(host.room.phase).toBe('playing');
    expect(host.room.series!.wins).toEqual({ a: 0, b: 0 });
  });

  it('leaving: a waiting room closes; leaving a game resigns it and ends the series', async () => {
    const hub = new Hub();
    const host = new Device(hub, 'host-device').connect();
    host.send({ t: 'create', bestOf: 1, open: true, deck: [...DECK] as never });
    host.send({ t: 'leave' });
    expect(host.last('closed')!.reason).toBe('left');
    expect(hub.lobby()).toEqual([]);

    const { host: h2, guest: g2 } = startGame(hub, 5);
    h2.send({ t: 'leave' });
    expect(g2.view.result?.reason).toBe('surrender');
    expect(g2.room.phase).toBe('over');
    expect(g2.room.players.a!.left).toBe(true);
    g2.send({ t: 'next' });
    expect(g2.room.phase).toBe('over');
    g2.send({ t: 'leave' });
    expect(hub.stats.rooms).toBe(0);
  });

  it('a room nobody comes back to is dropped after the idle time', () => {
    const hub = new Hub({ idleMs: 5000 });
    const host = new Device(hub, 'host-device').connect();
    host.send({ t: 'create', bestOf: 1, open: false, deck: [...DECK] as never });
    host.drop();
    vi.advanceTimersByTime(4000);
    expect(hub.stats.rooms).toBe(1);
    host.connect();
    expect(host.room.phase).toBe('waiting');   // came back in time: the room is still there
    host.drop();
    vi.advanceTimersByTime(5001);
    expect(hub.stats.rooms).toBe(0);
  });

  it('rejects bad input without crashing', () => {
    const hub = new Hub();
    const d = new Device(hub, 'some-device');
    const link = hub.connect({ send: t => d.got.push(JSON.parse(t) as ServerMsg), close: () => {} });
    link.message('not json');
    link.message(JSON.stringify({ t: 'create' }));
    link.message(JSON.stringify({ t: 'hello', v: 0, id: 'some-device', secret: 'x'.repeat(20), name: 'x' }));
    expect(d.got.map(m => m.t === 'error' && m.code)).toEqual(['bad', 'bad', 'version']);
    d.connect();
    d.send({ t: 'create', bestOf: 2 as never, open: true, deck: [...DECK] as never });
    d.send({ t: 'create', bestOf: 1, open: true, deck: ['witch', 'witch', 'jack'] });
    d.send({ t: 'join', code: 'ZZZZZ', deck: [...DECK] as never });
    expect(d.got.filter(m => m.t === 'error').map(m => m.t === 'error' && m.code)).toEqual(['bad', 'bad', 'version', 'bad', 'bad', 'not-found']);
  });
});
