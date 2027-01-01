// The connection to the online server: a guest identity kept on the device, one WebSocket,
// automatic reconnection (phones drop connections when the app goes to the background).
import { PROTOCOL_VERSION, cleanName } from '@manducat/protocol';
import type { ClientMsg, ServerMsg } from '@manducat/protocol';
import { store } from '../meta/storage';
import { serverUrl } from './config';

export type Status = 'off' | 'connecting' | 'online' | 'offline' | 'outdated';
/** Why the connection fails: no internet at all; the server's address does not answer from this network
 *  (blocked by the operator, a VPN / private DNS, an ad blocker); the server answers over HTTPS but the
 *  WebSocket does not get through (a proxy or antivirus). */
export type Problem = 'no-network' | 'unreachable' | 'blocked';

interface Identity { id: string; secret: string; name: string }

const KEY = 'manducat.online.v1';
const RETRY_MS = [1000, 2000, 4000, 8000, 15000];
const PONG_WAIT_MS = 5000;
/** A connection that has not been welcomed by then is dropped and tried again. */
const CONNECT_TIMEOUT_MS = 10000;
const PROBE_TIMEOUT_MS = 8000;

function randomToken(len: number): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, b => abc[b % abc.length]).join('');
}

function loadIdentity(): Identity {
  try {
    const raw = store.get(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Identity;
      if (v.id && v.secret) return v;
    }
  } catch { /* a new identity below */ }
  const v = { id: randomToken(20), secret: randomToken(32), name: '' };
  store.set(KEY, JSON.stringify(v));
  return v;
}

export class OnlineClient {
  status: Status = 'off';
  /** Set while offline once a check found why; null when it is not known (or online). */
  problem: Problem | null = null;
  private probing = false;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly me = loadIdentity();
  private ws: WebSocket | null = null;
  private wanted = false;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pongTimer: ReturnType<typeof setTimeout> | null = null;
  /** Messages sent while connecting go out after the server's welcome. */
  private queue: ClientMsg[] = [];
  private readonly listeners = new Set<(m: ServerMsg) => void>();
  private readonly statusListeners = new Set<(s: Status) => void>();

  constructor() {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.check(); });
    window.addEventListener('online', () => this.check());
  }

  get name(): string { return this.me.name; }
  set name(raw: string) {
    const name = raw.trim() ? cleanName(raw) : '';
    if (name === this.me.name) return;
    this.me.name = name;
    store.set(KEY, JSON.stringify(this.me));
    if (this.status === 'online') this.send({ t: 'name', name: name || 'Player' });
  }

  on(l: (m: ServerMsg) => void): () => void { this.listeners.add(l); return () => this.listeners.delete(l); }
  onStatus(l: (s: Status) => void): () => void { this.statusListeners.add(l); return () => this.statusListeners.delete(l); }

  /** Connects (and keeps reconnecting) until stop(). */
  start(): void {
    this.wanted = true;
    if (!this.ws) this.open();
  }

  stop(): void {
    this.wanted = false;
    this.queue = [];
    this.clearTimers();
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.setStatus('off');
  }

  send(m: ClientMsg): void {
    if (this.status === 'online' && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
    else { this.queue.push(m); this.start(); }
  }

  private open(): void {
    const url = serverUrl();
    if (!url) { this.setStatus('offline'); return; }
    this.clearTimers();
    this.setStatus('connecting');
    let ws: WebSocket;
    try { ws = new WebSocket(url); } catch { this.retry(); return; }
    this.ws = ws;
    this.connectTimer = setTimeout(() => {
      this.connectTimer = null;
      if (this.ws !== ws || this.status === 'online') return;
      ws.onclose = null;
      ws.close();
      this.ws = null;
      this.retry();
    }, CONNECT_TIMEOUT_MS);
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, id: this.me.id, secret: this.me.secret, name: this.me.name || 'Player' } satisfies ClientMsg));
    };
    ws.onmessage = e => {
      let m: ServerMsg;
      try { m = JSON.parse(String(e.data)) as ServerMsg; } catch { return; }
      if (m.t === 'pong') { if (this.pongTimer) clearTimeout(this.pongTimer); this.pongTimer = null; return; }
      if (m.t === 'welcome') {
        this.attempt = 0;
        if (this.connectTimer) clearTimeout(this.connectTimer);
        this.connectTimer = null;
        this.problem = null;
        this.setStatus('online');
        const q = this.queue;
        this.queue = [];
        for (const x of q) ws.send(JSON.stringify(x));
      }
      if (m.t === 'error' && m.code === 'version') { this.wanted = false; this.setStatus('outdated'); }
      for (const l of this.listeners) l(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.connectTimer) clearTimeout(this.connectTimer);
      this.connectTimer = null;
      if (this.wanted) this.retry(); else this.setStatus('off');
    };
  }

  private retry(): void {
    this.setStatus('offline');
    void this.probe();
    if (!this.wanted || this.retryTimer) return;
    const wait = RETRY_MS[Math.min(this.attempt++, RETRY_MS.length - 1)];
    this.retryTimer = setTimeout(() => { this.retryTimer = null; if (this.wanted && !this.ws) this.open(); }, wait);
  }

  /** Back from the background or the network: reconnect now, or make sure the connection still answers. */
  private check(): void {
    if (!this.wanted) return;
    if (!this.ws) { this.attempt = 0; if (this.retryTimer) clearTimeout(this.retryTimer); this.retryTimer = null; this.open(); return; }
    if (this.status !== 'online' || this.pongTimer) return;
    this.ws.send(JSON.stringify({ t: 'ping' } satisfies ClientMsg));
    const ws = this.ws;
    this.pongTimer = setTimeout(() => {
      this.pongTimer = null;
      if (this.ws !== ws) return;
      // A dead connection may take long to report its close: drop it and connect afresh
      ws.onclose = null;
      ws.close();
      this.ws = null;
      this.attempt = 0;
      this.open();
    }, PONG_WAIT_MS);
  }

  /** Finds out why connecting fails: is there internet, does the server's address answer over HTTPS? */
  private async probe(): Promise<void> {
    if (this.probing) return;
    this.probing = true;
    let found: Problem;
    if (!navigator.onLine) found = 'no-network';
    else {
      const health = serverUrl().replace(/^ws/, 'http').replace(/\/ws$/, '/health');
      try {
        // An opaque answer is enough: it means the address is reachable from this network
        await fetch(health, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
        found = 'blocked';
      } catch {
        found = navigator.onLine ? 'unreachable' : 'no-network';
      }
    }
    this.probing = false;
    if (this.status === 'online' || found === this.problem) return;
    this.problem = found;
    for (const l of this.statusListeners) l(this.status);
  }

  private clearTimers(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.pongTimer) clearTimeout(this.pongTimer);
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.retryTimer = this.pongTimer = this.connectTimer = null;
  }

  private setStatus(s: Status): void {
    if (s === this.status) return;
    this.status = s;
    if (s === 'online' || s === 'off') this.problem = null;
    for (const l of this.statusListeners) l(s);
  }
}
