// Online play: the Online screen (name, new game, join by code, open games), the waiting room,
// the games of a room (an OnlineSession + GameScreen each) and the result screen between them.
// The server runs the room; this flow only shows what it says and sends what the player does.
import { otherSide, seriesWinner, winsNeeded } from '@manducat/core';
import type { GameRecord, Player, PlayerView, Side } from '@manducat/core';
import { normalizeCode } from '@manducat/protocol';
import type { BestOf, GameUpdate, LobbyGame, RoomInfo, ServerMsg } from '@manducat/protocol';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { OnlineClient } from '../online/client';
import type { Status } from '../online/client';
import { inviteLink, serverUrl } from '../online/config';
import { OnlineSession } from '../session/online';
import { GameScreen } from '../ui/game-screen';
import type { GameOverInfo, PanelLabel } from '../ui/game-screen';
import { $, askConfirm, escapeHtml, showScreen, showToast } from '../ui/dom';
import { describeResult } from '../content/describe';
import { charLabel } from '../content/characters';
import type { Profile } from '../meta/profile';
import { store } from '../meta/storage';
import { archiveGame } from './archive';

export interface OnlineDeps {
  profile: Profile;
  /** Opens a game record in the replay viewer; back returns here. */
  replay(record: GameRecord, back: () => void): void;
  toMenu(): void;
}

/** The room this device is in, so a restarted app goes back to it. */
const ROOM_KEY = 'manducat.online.room';
const FORMAT_KEY = 'manducat.online.format';

export class OnlineFlow {
  readonly client = new OnlineClient();
  private room: RoomInfo | null = null;
  private session: OnlineSession | null = null;
  private screen: GameScreen | null = null;
  private lastRecord: GameRecord | null = null;
  private showingResult = false;
  private bestOf: BestOf = (Number(store.get(FORMAT_KEY)) || 1) as BestOf;
  private games: LobbyGame[] = [];
  private onlineCount = 0;

  constructor(private readonly deps: OnlineDeps) {
    this.client.on(m => this.onMessage(m));
    this.client.onStatus(s => this.onStatus(s));
    this.initScreens();
  }

  /** In a room (waiting, playing or between games). */
  get active(): boolean { return this.room !== null; }

  // ---------- entering ----------

  open(): void {
    this.renderOnlineScreen();
    showScreen('online');
    this.goOnline();
  }

  /** Connects and follows the lobby: done as the app starts, so the menu shows who is online and a game
   *  can start at once. Back in a room after a restart, the server sends the room and the lobby is left. */
  goOnline(): void {
    if (!serverUrl()) { this.renderPresence(); return; }
    this.client.start();
    if (!this.room) this.client.send({ t: 'lobby', watch: true });
  }

  /** An invite link was opened: join that room. */
  openJoin(raw: string): void {
    const code = normalizeCode(raw);
    this.open();
    $<HTMLInputElement>('online-code').value = code;
    if (code && serverUrl()) this.join(code);
  }

  private create(open: boolean): void {
    this.client.send({ t: 'create', bestOf: this.bestOf, open, deck: [...this.deps.profile.deck] });
  }

  private join(code: string): void {
    this.client.send({ t: 'join', code, deck: [...this.deps.profile.deck] });
  }

  /** Leaves the room (a game in progress is lost). */
  leave(): void {
    this.client.send({ t: 'leave' });
    this.reset();
    this.open();
  }

  /** "Leave to menu" in a game. */
  leaveGame(): void {
    askConfirm('Leave the game? You will lose it.', () => this.leave());
  }

  private closeOnline(): void {
    this.deps.toMenu();
  }

  // ---------- server messages ----------

  private onMessage(m: ServerMsg): void {
    switch (m.t) {
      case 'error':
        if (m.code === 'auth' || m.code === 'version') store.remove(ROOM_KEY);
        showToast(m.message);
        return;
      case 'lobby':
        this.games = m.games;
        if (m.online !== undefined) this.onlineCount = m.online;
        this.renderPresence();
        return this.renderLobby(m.games);
      case 'room': return this.onRoom(m.room);
      case 'closed':
        if (m.reason === 'expired' && this.room) showToast('The game was closed');
        if (this.room) { this.reset(); this.open(); }
        return;
      case 'game': return this.onGame(m.u);
      case 'clock': this.session?.clock(m.turn, m.left); return;
      case 'record': return this.onRecord(m.record);
      default: return;
    }
  }

  private onStatus(s: Status): void {
    this.renderStatus(s);
    this.renderPresence();
    if (s === 'offline' && this.room) showToast('Connection lost — reconnecting…');
    if (s === 'outdated') showToast('Please update the game to play online');
  }

  private onRoom(room: RoomInfo): void {
    const first = !this.room;
    this.room = room;
    store.set(ROOM_KEY, room.code);
    if (first) this.client.send({ t: 'lobby', watch: false });
    if (room.phase === 'waiting') {
      this.renderRoomScreen();
      showScreen('room');
      return;
    }
    this.screen?.relabel(this.labels());
    if (this.showingResult) this.renderResult();
  }

  private onGame(u: GameUpdate): void {
    const room = this.room;
    if (!room?.colors) return;
    if (u.kind === 'action') { this.session?.push(u); return; }
    // A game starts, or a reconnect brings back the position
    if (room.phase !== 'playing' && u.view.result) {
      if (!this.showingResult && !(this.screen && !this.screen.isOver)) this.showResult(this.overInfo(u.view));
      return;
    }
    this.stopGame();
    this.showingResult = false;
    const color = room.colors[room.you];
    this.session = new OnlineSession(this.client, color, this.names(), u.view);
    this.screen = new GameScreen(this.session, info => this.showResult(info), undefined, this.labels());
    showScreen('game');
    this.session.start();
  }

  private onRecord(record: GameRecord): void {
    const room = this.room;
    if (room?.colors) record.me = room.colors[room.you];
    this.lastRecord = record;
    archiveGame(record, true);
  }

  // ---------- helpers ----------

  private get you(): Side { return this.room!.you; }
  private get opp(): Side { return otherSide(this.room!.you); }
  private oppName(): string { return this.room?.players[this.opp]?.name ?? 'Opponent'; }

  private names(): Record<Player, string> {
    const room = this.room!;
    const c = room.colors!;
    return { [c[this.you]]: 'You', [c[this.opp]]: this.oppName() } as Record<Player, string>;
  }

  private labels(): Record<Player, PanelLabel> {
    const room = this.room!;
    const c = room.colors ?? { a: 'blue', b: 'red' } as Record<Side, Player>;
    const s = room.series;
    const need = room.bestOf > 1 ? winsNeeded(room.bestOf) : 0;
    const opp = room.players[this.opp];
    const status = opp?.left ? ' · left' : opp && !opp.online ? ' · offline' : '';
    const label = (side: Side, name: string): PanelLabel => ({ name, wins: need && s ? [s.wins[side], need] : undefined });
    return { [c[this.you]]: label(this.you, 'You'), [c[this.opp]]: label(this.opp, this.oppName() + status) } as Record<Player, PanelLabel>;
  }

  /** A result screen for a finished game we did not watch end (reconnected after it). */
  private overInfo(view: PlayerView): GameOverInfo {
    const r = view.result!;
    const mine = this.room!.colors![this.you];
    const name = (p: Player) => (p === mine ? 'You' : this.oppName());
    return {
      title: r.winner === mine ? 'Victory!' : `${this.oppName()} wins`,
      titleClass: r.winner === mine ? 'win' : 'lose',
      reason: describeResult(r, view, name), view, result: r,
    };
  }

  private stopGame(): void {
    this.screen?.dispose();
    this.session?.dispose();
    this.screen = null;
    this.session = null;
  }

  private reset(): void {
    this.stopGame();
    this.room = null;
    this.lastRecord = null;
    this.showingResult = false;
    store.remove(ROOM_KEY);
    // Out of the room: follow the lobby again
    if (serverUrl()) this.client.send({ t: 'lobby', watch: true });
  }

  // ---------- the result screen ----------

  private lastInfo: GameOverInfo | null = null;

  private showResult(info: GameOverInfo): void {
    this.lastInfo = info;
    this.showingResult = true;
    this.renderResult();
    showScreen('victory');
  }

  private renderResult(): void {
    const room = this.room, info = this.lastInfo;
    if (!room || !info) return;
    const s = room.series;
    const series = room.bestOf > 1 && s;
    const over = room.phase === 'over';
    const mine = room.colors?.[this.you];
    let title = info.title, cls = mine ? (info.result.winner === mine ? 'win' : 'lose') : info.titleClass;
    if (series && over && seriesWinner(s)) {
      const won = seriesWinner(s) === this.you;
      title = won ? 'You win the series!' : `${this.oppName()} wins the series`;
      cls = won ? 'win' : 'lose';
    }
    $('victory-kicker').textContent = series
      ? `Game ${s.games.length} · Best of ${room.bestOf} · You ${s.wins[this.you]} – ${s.wins[this.opp]} ${this.oppName()}` : 'Online game';
    const t = $('victory-title');
    t.className = cls;
    t.textContent = title;
    $('victory-reason').textContent = info.reason;
    $('final-blue').textContent = String(info.view.scores.blue);
    $('final-red').textContent = String(info.view.scores.red);
    const opp = room.players[this.opp];
    const me = room.players[this.you];
    let note = '';
    if (opp?.left) note = `${escapeHtml(this.oppName())} left the game.`;
    else if (opp && !opp.online) note = `${escapeHtml(this.oppName())} is offline.`;
    else if (opp?.ready && !me?.ready) note = `${escapeHtml(this.oppName())} is ready.`;
    else if (series && !over) {
      const youNext = s.decks[this.you][s.slot[this.you]];
      if (youNext) note = `Next game you play ${charLabel(youNext)}.`;
    }
    $('series-result').innerHTML = note ? `<p class="hint">${note}</p>` : '';

    const box = $('victory-buttons');
    box.innerHTML = '';
    const add = (label: string, onClick: () => void, opts: { primary?: boolean; back?: boolean; disabled?: boolean } = {}) => {
      const el = document.createElement('button');
      el.className = 'btn' + (opts.primary ? ' primary' : '');
      el.textContent = label;
      el.disabled = !!opts.disabled;
      if (opts.back) el.dataset.back = '';
      el.onclick = onClick;
      box.appendChild(el);
    };
    if (!opp?.left) {
      const label = over ? 'Rematch' : 'Next game';
      if (me?.ready) add(`Waiting for ${this.oppName()}…`, () => {}, { disabled: true });
      else add(label, () => this.client.send({ t: 'next' }), { primary: true });
    }
    add('Leave', () => (over || opp?.left ? this.leave() : askConfirm('Leave the series? It ends here.', () => this.leave())), { back: true });
    const rec = this.lastRecord;
    if (rec) add('Watch replay', () => this.deps.replay(rec, () => showScreen('victory')));
  }

  // ---------- the Online screen ----------

  private initScreens(): void {
    $('btn-online-back').onclick = () => this.closeOnline();
    const nameEl = $<HTMLInputElement>('online-name');
    nameEl.onchange = () => { this.client.name = nameEl.value; nameEl.value = this.client.name; };
    for (const b of $('online-format').querySelectorAll<HTMLButtonElement>('.opt')) {
      b.onclick = () => {
        this.bestOf = Number(b.dataset.value) as BestOf;
        store.set(FORMAT_KEY, String(this.bestOf));
        this.renderOnlineScreen();
      };
    }
    const ready = (): boolean => {
      this.client.name = nameEl.value;
      if (!serverUrl()) { showToast('Online play is not set up yet'); return false; }
      return true;
    };
    $('btn-online-invite').onclick = () => { if (ready()) this.create(false); };
    $('btn-online-open').onclick = () => { if (ready()) this.create(true); };
    const codeEl = $<HTMLInputElement>('online-code');
    const joinTyped = () => {
      const code = normalizeCode(codeEl.value);
      if (!code) return showToast('Type the code of the game');
      if (ready()) this.join(code);
    };
    $('btn-online-join').onclick = joinTyped;
    codeEl.onkeydown = e => { if (e.key === 'Enter') joinTyped(); };
    $('lobby-list').onclick = e => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-code]');
      if (b && ready()) this.join(b.dataset.code!);
    };
    $('btn-room-invite').onclick = () => void this.invite();
    $('btn-room-copy').onclick = () => void this.copy(this.room?.code ?? '', 'Code copied');
    $('btn-room-cancel').onclick = () => this.leave();
  }

  private renderOnlineScreen(): void {
    const has = !!serverUrl();
    $('online-noserver').hidden = has;
    $<HTMLInputElement>('online-name').value = this.client.name;
    for (const b of $('online-format').querySelectorAll<HTMLButtonElement>('.opt')) b.classList.toggle('active', Number(b.dataset.value) === this.bestOf);
    $('online-deck').textContent = this.deps.profile.deck.map(charLabel).join(', ');
    for (const id of ['btn-online-invite', 'btn-online-open', 'btn-online-join']) $<HTMLButtonElement>(id).disabled = !has;
    this.renderStatus(this.client.status);
    if (!has) this.renderLobby([]);
  }

  private renderStatus(s: Status): void {
    const text: Record<Status, string> = { off: '', connecting: 'Connecting…', online: '● Online', offline: 'Offline', outdated: 'Update needed' };
    const el = $('online-status');
    el.textContent = serverUrl() ? text[s] : 'No server';
    el.classList.toggle('ok', s === 'online');
    const problem = s === 'offline' ? this.problemText() : '';
    $('online-problem').hidden = !problem;
    $('online-problem').textContent = problem;
  }

  /** Why there is no connection, in words a player can act on. */
  private problemText(): string {
    const host = serverUrl().replace(/^wss?:\/\//, '').replace(/\/.*$/, '');
    switch (this.client.problem) {
      case 'no-network': return 'No internet connection. The game keeps trying and connects as soon as the phone is online.';
      case 'unreachable': return `The game server (${host}) does not answer from this network. It may be blocked by the mobile operator or the Wi-Fi network, a VPN, a private DNS or an ad blocker. Try another network (Wi-Fi ↔ mobile data). The game keeps trying.`;
      case 'blocked': return `The game server (${host}) answers, but the live connection does not get through this network (a proxy, VPN or antivirus may block it). Try another network. The game keeps trying.`;
      default: return 'Connecting to the game server… it keeps trying.';
    }
  }

  /** The main menu's line: online and how many players / open games, or why not. */
  private renderPresence(): void {
    const line = $<HTMLButtonElement>('menu-online');
    const badge = $('online-badge');
    const s = this.client.status;
    if (!serverUrl() || s === 'off') { line.hidden = true; badge.hidden = true; return; }
    const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const open = this.games.length;
    line.hidden = false;
    line.className = 'menu-online ' + s;
    line.textContent = s === 'online'
      ? `● Online · ${plural(this.onlineCount, 'player')}${open ? ` · ${plural(open, 'open game')}` : ''}`
      : s === 'connecting' ? '◌ Connecting…'
      : s === 'outdated' ? 'Update the game to play online'
      : '○ Offline · tap to see why';
    badge.hidden = !(s === 'online' && open);
    badge.textContent = String(open);
  }

  private renderLobby(games: LobbyGame[]): void {
    const fmt = (n: number) => (n === 1 ? 'single game' : `best of ${n}`);
    $('lobby-list').innerHTML = games.length
      ? games.map(g => `<div class="lobby-row"><span class="who">${escapeHtml(g.host)}<small>${fmt(g.bestOf)}</small></span>` +
        `<button class="btn small primary" data-code="${escapeHtml(g.code)}">Play</button></div>`).join('')
      : `<p class="hint">${serverUrl() ? 'No open games right now. Open one — others see it here.' : ''}</p>`;
  }

  // ---------- the waiting room ----------

  private renderRoomScreen(): void {
    const room = this.room!;
    $('room-code').textContent = room.code;
    $('room-kicker').textContent = room.bestOf === 1 ? 'Single game' : `Best of ${room.bestOf}`;
    $('room-hint').textContent = room.open
      ? 'Your game is in the open games list. You can also send the code or a link to a friend.'
      : 'Send the code or a link to a friend: they open it, or type the code in Online → Join by code.';
  }

  private async invite(): Promise<void> {
    const code = this.room?.code;
    if (!code) return;
    const url = inviteLink(code);
    const text = `Play Manducat with me! Code ${code}`;
    try {
      if (Capacitor.isNativePlatform()) await Share.share({ title: 'Manducat', text, url, dialogTitle: 'Invite a friend' });
      else if (navigator.share) await navigator.share({ title: 'Manducat', text, url });
      else await this.copy(`${text}: ${url}`, 'Invite link copied');
    } catch { /* the share sheet was closed */ }
  }

  private async copy(text: string, done: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      showToast(done);
    } catch {
      showToast(text);
    }
  }
}

