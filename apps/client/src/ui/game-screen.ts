// Game screen. Draws only the player view from the session and submits actions to it.
// Session updates are played one by one: first the move's animations, then the next move.
import {
  ABILITIES, BIT, CELLS, NO_TARGET, PLAYERS, abilityTargets, attackTargets, bannedAction, currentAbility, emptyCells, keyOf, moveTargets,
  scoutArea, scoutCorner,
} from '@manducat/core';
import type { Action, CardIdentity, GameEvent, GameResult, Piece, Player, PlayerView, ScoutCell } from '@manducat/core';
import { CHARACTER_INFO, abilityInfo } from '../content/characters';
import { NAMES, describeEvent, describeResult, plural } from '../content/describe';
import type { GameSession, SessionUpdate } from '../session/types';
import { $, askConfirm, escapeHtml, showToast, sleep } from './dom';
import { effectsSig, makeBackEl, makeCardEl, makePeekEl, pieceSig } from './cards';
import { installArtDefs, serpent } from './art';
import type { SerpentMood } from './art';
import { sameAction } from './guide';
import type { Coach, Guide } from './guide';
import { haptic } from '../meta/native';

/** ability.first — the first chosen cell of a two-cell ability (swap, run). */
type Selection = { type: 'cell'; i: number } | { type: 'hand' } | { type: 'ability'; first?: number };

const PEEK_MS = 3000;
const AI_PREVIEW_MS = 550;
const BANNED_MSG = 'Rule of Three Repeats: this move can not be repeated a fourth time. Make another move.';

export interface GameOverInfo {
  title: string;
  titleClass: string;
  reason: string;
  view: PlayerView;
  result: GameResult;
}

/** A player's label in the header: "You", "AI · Hard", "Blue"; series wins as [won, needed]. */
export interface PanelLabel {
  name: string;
  wins?: [number, number];
}

export class GameScreen {
  private view: PlayerView | null = null;
  private queue: SessionUpdate[] = [];
  private processing = false;
  private disposed = false;
  private selected: Selection | null = null;
  private hover: number | null = null;
  private lastMove: number[] = [];
  private lastAction: Action['type'] | null = null;
  private vanishing: { i: number; card: CardIdentity } | null = null;
  private fx: Record<number, 'boom' | 'poison' | 'shield'> = {};
  private peek: Map<number, ScoutCell> | null = null;
  private thinking: Player | null = null;
  private log: { cls: string; text: string }[] = [];
  private cellEls: HTMLDivElement[] = [];
  private readonly unsubscribe: () => void;
  private serpentSig = '';
  /** Online: whose move it is and until when; the panel shows the seconds left. */
  private clock: { player: Player; deadline: number } | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private readonly onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') this.cancelSelection(); };
  private readonly onResize = () => this.layout();

  constructor(
    private readonly session: GameSession,
    private readonly onGameOver: (info: GameOverInfo) => void,
    private readonly guide?: Guide,
    private labels?: Record<Player, PanelLabel>,
  ) {
    installArtDefs();
    this.buildBoard();
    $('game-menu').classList.add('hidden');
    $('game-menu-btn').onclick = () => $('game-menu').classList.toggle('hidden');
    $('game-menu').onclick = () => $('game-menu').classList.add('hidden');
    $('coach-btn').onclick = () => {
      this.guide?.press();
      this.render();
    };
    for (const pl of PLAYERS) $(`ability-${pl}`).onclick = () => this.onAbilityClick(pl);
    $('btn-surrender').onclick = () => this.onSurrender();
    document.addEventListener('keydown', this.onKey);
    window.addEventListener('resize', this.onResize);
    this.unsubscribe = session.subscribe(u => {
      this.queue.push(u);
      void this.pump();
    });
    if (session.info.mode === 'online') this.clockTimer = setInterval(() => this.tickClock(), 500);
  }

  /** New panel labels (online: a nickname changed, the opponent went offline). */
  relabel(labels: Record<Player, PanelLabel>): void {
    this.labels = labels;
    if (this.view && !this.disposed) this.render();
  }

  dispose(): void {
    this.disposed = true;
    if (this.clockTimer) clearInterval(this.clockTimer);
    this.unsubscribe();
    document.removeEventListener('keydown', this.onKey);
    window.removeEventListener('resize', this.onResize);
  }

  get isOver(): boolean { return !!this.view?.result; }

  // ---------- names and permissions ----------

  private name(p: Player): string {
    const { mode, botSeat, names } = this.session.info;
    if (mode === 'ai') return p === botSeat ? 'AI' : 'You';
    if (mode === 'online') return this.isLocal(p) ? 'You' : names?.[p] ?? NAMES[p];
    return NAMES[p];
  }

  private isLocal(p: Player): boolean { return this.session.info.localSeats.includes(p); }

  /** Whether it is the local human's turn and nothing is being animated. */
  private inputReady(): boolean {
    const v = this.view;
    return !!v && !v.result && !this.processing && this.queue.length === 0 && this.isLocal(v.turn);
  }

  /** Whether the human on this device can act right now (the coach may be waiting for its button). */
  private canAct(): boolean {
    return this.inputReady() && !this.coach()?.button;
  }

  // ---------- guide (tutorial) ----------

  private coach(): Coach | null {
    return this.guide && this.view ? this.guide.coach(this.view, this.inputReady()) : null;
  }

  /** The only action the guide allows now, if any. */
  private expected(): Action | undefined {
    return this.coach()?.expect;
  }

  /** Shakes the coach message: the player tried something other than what it asks. */
  private nudge(): void {
    const el = $('coach');
    el.classList.remove('nudge');
    void el.offsetWidth;   // restart the animation
    el.classList.add('nudge');
  }

  // ---------- update queue ----------

  private async pump(): Promise<void> {
    if (this.processing) return;
    this.processing = true;
    while (this.queue.length && !this.disposed) await this.handle(this.queue.shift()!);
    this.processing = false;
    if (!this.disposed) this.render();
  }

  private async handle(u: SessionUpdate): Promise<void> {
    if (u.kind === 'start') {
      this.view = u.view;
      const ch = (p: Player) => CHARACTER_INFO[u.view.chars[p]].name;
      const first = this.name(u.view.turn);
      const intro = this.session.info.mode !== 'hotseat'
        ? PLAYERS.map(p => `${this.name(p) === 'You' ? 'You are' : `${this.name(p)} is`} ${NAMES[p]} (${ch(p)})`).join(', ')
        : `${NAMES.blue}: ${ch('blue')}, ${NAMES.red}: ${ch('red')}`;
      this.addLog('sys', `New game. ${intro}. ${first} ${first === 'You' ? 'move' : 'moves'} first.`);
      this.render();
      return;
    }
    if (u.kind === 'thinking') {
      this.thinking = u.player;
      this.render();
      return;
    }
    if (u.kind === 'clock') {
      this.clock = { player: u.player, deadline: u.deadline };
      this.render();
      return;
    }

    // Opponent's move: first highlight the piece being moved
    const a = u.action;
    if (a && !this.isLocal(u.actor) && (a.type === 'move' || a.type === 'attack' || a.type === 'place')) {
      this.selected = a.type === 'place' ? { type: 'hand' } : { type: 'cell', i: a.from };
      this.render();
      await sleep(AI_PREVIEW_MS);
      if (this.disposed) return;
    }

    this.thinking = null;
    this.selected = null;
    this.hover = null;
    this.view = u.view;
    this.lastAction = a?.type ?? null;
    this.lastMove = !a ? this.lastMove
      : a.type === 'move' || a.type === 'attack' ? [a.from, a.to]
      : a.type === 'ability' && (a.kind === 'scout' || a.kind === 'mine' || a.i === NO_TARGET) ? []
      : a.type === 'ability' && a.j !== undefined ? [a.i, a.j] : [a.i];
    if (!a && u.events.some(e => e.t === 'ability')) this.lastMove = [];

    let delay = 0;
    for (const e of u.events) delay = Math.max(delay, this.onEvent(e));
    this.render();
    if (delay) {
      await sleep(delay);
      if (this.disposed) return;
      this.vanishing = null;
      this.fx = {};
      this.render();
    }
    if (u.view.result) {
      await sleep(700);
      if (!this.disposed) this.finish(u.view.result, u.view);
    }
  }

  /** Messages and animations for an event. Returns the animation duration. */
  private onEvent(e: GameEvent): number {
    const text = describeEvent(e, this.view!, p => this.name(p));
    if (text) {
      this.addLog(text.cls, text.log);
      if (text.toast) showToast(text.toast);
    }
    switch (e.t) {
      case 'capture': haptic(this.isLocal(e.p) ? 'hit' : 'tap'); return 0;
      case 'flipG':
        this.vanishing = { i: e.i, card: { owner: null, value: 'G' } };
        return 900;
      case 'flipM':
        this.vanishing = { i: e.i, card: { owner: e.owner, value: 'M' } };
        return 900;
      case 'boom': haptic('boom'); this.fx[e.i] = 'boom'; return 900;
      case 'mineGone': this.fx[e.i] = 'boom'; return 900;
      case 'poisonKill': this.fx[e.i] = 'poison'; return 900;
      case 'reflect': this.fx[e.to] = 'shield'; return 700;
      case 'scout': {
        const peek = new Map(e.cells.map(c => [c.i, c]));
        this.peek = peek;
        setTimeout(() => {
          if (this.disposed || this.peek !== peek) return;
          this.peek = null;
          this.render();
        }, PEEK_MS);
        return 0;
      }
    }
    return 0;
  }

  private finish(r: GameResult, view: PlayerView): void {
    const { mode, botSeat } = this.session.info;
    const title = mode === 'ai' ? (r.winner === botSeat ? 'AI wins' : 'Victory!')
      : mode === 'online' ? (this.isLocal(r.winner) ? 'Victory!' : `${this.name(r.winner)} wins`) : `${NAMES[r.winner]} wins!`;
    if (mode !== 'hotseat') haptic(this.isLocal(r.winner) ? 'win' : 'lose');
    this.onGameOver({ title, titleClass: r.winner, reason: describeResult(r, view, p => this.name(p)), view, result: r });
  }

  // ---------- input ----------

  private submit(a: Action): void {
    const exp = this.expected();
    if (exp && !sameAction(a, exp)) return this.nudge();
    this.selected = null;
    this.hover = null;
    if (!this.session.submit(a)) this.render();
  }

  private onCellClick(i: number): void {
    if (!this.canAct()) return;
    const v = this.view!;
    const card = v.board[i];
    const sel = this.selected;
    const p = v.turn;

    if (sel?.type === 'ability') {
      const kind = currentAbility(v, p)!;
      const def = ABILITIES[kind];
      if (def.partners) {
        // Two-cell ability: first pick a card, then its partner
        if (sel.first === undefined) {
          if (abilityTargets(v, p).includes(i)) { this.selected = { type: 'ability', first: i }; return this.render(); }
        } else if (sel.first === i) {
          this.selected = { type: 'ability' };
          return this.render();
        } else if (def.partners(v, p, sel.first).includes(i)) {
          return this.submit(def.ordered
            ? { type: 'ability', kind, i: sel.first, j: i }
            : { type: 'ability', kind, i: Math.min(sel.first, i), j: Math.max(sel.first, i) });
        }
        this.selected = null;
        return this.render();
      }
      const t = areaAbility(kind) ? scoutCorner(i) : i;
      if (abilityTargets(v, p).includes(t)) return this.submit({ type: 'ability', kind, i: t });
      this.selected = null;
      return this.render();
    }
    if (sel?.type === 'hand') {
      if (card === null) return this.submit({ type: 'place', i });
      this.selected = null;
    }
    if (sel?.type === 'cell') {
      const ban = bannedAction(v, p);
      if (ban && (ban.type === 'move' || ban.type === 'attack') && ban.from === sel.i && ban.to === i) {
        showToast(BANNED_MSG);
        return;
      }
      if (moveTargets(v.board, sel.i).includes(i)) return this.submit({ type: 'move', from: sel.i, to: i });
      if (attackTargets(v.board, sel.i).includes(i)) return this.submit({ type: 'attack', from: sel.i, to: i });
      if (sel.i === i) { this.selected = null; return this.render(); }
    }
    if (card === null) { this.selected = null; return this.render(); }
    if (!card.faceUp) return this.submit({ type: 'flip', i });
    const exp = this.expected();
    if (exp && card.owner === p && !((exp.type === 'move' || exp.type === 'attack') && exp.from === i)) return this.nudge();
    this.selected = card.owner === p ? { type: 'cell', i } : null;
    this.render();
  }

  private onCellHover(i: number): void {
    if (this.selected?.type === 'ability' && this.hover !== i) {
      this.hover = i;
      this.render();
    }
  }

  private onHandClick(pl: Player): void {
    if (!this.canAct() || pl !== this.view!.turn || this.view!.hand[pl] === 0) return;
    const exp = this.expected();
    if (exp && exp.type !== 'place') return this.nudge();
    this.selected = this.selected?.type === 'hand' ? null : { type: 'hand' };
    this.render();
  }

  private onAbilityClick(pl: Player): void {
    const v = this.view;
    if (!v || !this.canAct() || pl !== v.turn) return;
    if (!currentAbility(v, pl) || v.cooldown[pl] > 0) return;
    if (this.selected?.type === 'ability') { this.selected = null; return this.render(); }
    const kind = currentAbility(v, pl)!;
    if (abilityTargets(v, pl).length === 0) {
      return showToast(kind === 'strike' ? 'Avenge works only when you are not ahead on points' : 'No valid targets for the ability');
    }
    if (ABILITIES[kind].noTarget) return this.submit({ type: 'ability', kind, i: NO_TARGET });
    this.selected = { type: 'ability' };
    this.hover = null;
    this.render();
  }

  private cancelSelection(): void {
    if (this.selected && this.canAct()) {
      this.selected = null;
      this.hover = null;
      this.render();
    }
  }

  private onSurrender(): void {
    const v = this.view;
    if (!v || v.result) return;
    const { mode, localSeats } = this.session.info;
    const loser = mode === 'hotseat' ? v.turn : localSeats[0];
    askConfirm(mode === 'hotseat' ? `${NAMES[loser]} surrenders?` : 'Surrender?', () => this.session.resign(loser));
  }

  // ---------- rendering ----------

  private buildBoard(): void {
    const boardEl = $('board');
    boardEl.innerHTML = '';
    this.cellEls = [];
    for (let i = 0; i < CELLS; i++) {
      const el = document.createElement('div');
      el.className = 'cell';
      el.dataset.sig = '';
      el.addEventListener('click', () => this.onCellClick(i));
      el.addEventListener('mouseenter', () => this.onCellHover(i));
      boardEl.appendChild(el);
      this.cellEls.push(el);
    }
    boardEl.onmouseleave = () => { if (this.hover !== null) { this.hover = null; this.render(); } };
    boardEl.oncontextmenu = e => { e.preventDefault(); this.cancelSelection(); };
  }

  private visibleMines(i: number): number {
    return this.view!.mines[i] | (this.peek?.get(i)?.mines ?? 0);
  }

  render(): void {
    const v = this.view;
    if (!v || this.disposed) return;
    const sel = this.selected;
    const p = v.turn;
    const myTurn = this.isLocal(p) && !v.result;
    let moves: number[] = [], attacks: number[] = [], places: number[] = [], abil: number[] = [], scoutCells: number[] = [];
    let banned = -1;
    if (sel?.type === 'cell') {
      moves = moveTargets(v.board, sel.i);
      attacks = attackTargets(v.board, sel.i);
      const ban = myTurn ? bannedAction(v, p) : null;
      if (ban && (ban.type === 'move' || ban.type === 'attack') && ban.from === sel.i) {
        banned = ban.to;
        moves = moves.filter(t => t !== banned);
        attacks = attacks.filter(t => t !== banned);
      }
    } else if (sel?.type === 'hand') {
      places = emptyCells(v.board);
    } else if (sel?.type === 'ability') {
      const kind = currentAbility(v, p)!;
      if (areaAbility(kind)) { if (this.hover !== null) scoutCells = scoutArea(scoutCorner(this.hover)); }
      else if (sel.first !== undefined) abil = ABILITIES[kind].partners!(v, p, sel.first);
      else abil = abilityTargets(v, p);
    }

    // Guide: only the expected action is offered and highlighted
    const coach = this.coach();
    const exp = coach?.expect;
    let guideCells: number[] = [];
    if (exp) {
      const ok = (a: Action) => sameAction(a, exp);
      if (sel?.type === 'cell') {
        moves = moves.filter(to => ok({ type: 'move', from: sel.i, to }));
        attacks = attacks.filter(to => ok({ type: 'attack', from: sel.i, to }));
      }
      places = places.filter(i => ok({ type: 'place', i }));
      guideCells = guideTargets(exp, sel);
    }
    $('board').classList.toggle('guided', !!exp || !!coach?.button);

    v.board.forEach((card, i) => {
      const el = this.cellEls[i];
      el.classList.toggle('last-move', this.lastMove.includes(i));
      el.classList.toggle('move-target', moves.includes(i) || places.includes(i));
      el.classList.toggle('attack-target', attacks.includes(i));
      el.classList.toggle('banned-target', banned === i);
      el.classList.toggle('ability-target', abil.includes(i));
      el.classList.toggle('scout-area', scoutCells.includes(i));
      el.classList.toggle('guide', guideCells.includes(i));

      // Cell content is rebuilt only when it actually changed, otherwise animations would replay
      const peekCard = this.peek?.get(i)?.card;
      const fx = this.fx[i] ?? '';
      const van = this.vanishing?.i === i ? this.vanishing.card : null;
      const mineBits = card === null && !van ? this.visibleMines(i) : 0;
      // Turns left for the mines this viewer knows the timers of (own mines; all in hot-seat debug)
      const mineLeft = mineBits ? Math.max(v.mineTurns?.blue[i] ?? 0, v.mineTurns?.red[i] ?? 0) : 0;
      let base: string;
      if (van) base = 'v:' + keyOf(van.owner, van.value);
      else if (card) base = card.faceUp ? pieceSig(card) : peekCard ? 'back:peek:' + keyOf(peekCard.owner, peekCard.value) : 'back' + effectsSig(card.effects);
      else base = mineBits ? 'mine' + mineBits + ':' + mineLeft : '';
      const sig = base + (fx ? '|' + fx : '');

      const prev = el.dataset.sig ?? '';
      if (sig !== prev) {
        const prevBase = prev.split('|')[0];
        el.innerHTML = '';
        if (van) {
          const c = makeCardEl({ faceUp: true, owner: van.owner ?? 'blue', value: van.value as Piece['value'] }, v.rules, van.value === 'G');
          c.classList.add('vanish');
          el.appendChild(c);
        } else if (card) {
          const c = !card.faceUp ? (peekCard ? makePeekEl(peekCard) : makeBackEl(card.effects, v.rules)) : makeCardEl(card, v.rules);
          if (prevBase.startsWith('back') && card.faceUp) c.classList.add('flip');
          else if (card.faceUp && card.value === 'M' && !prevBase.startsWith(card.owner + 'M') &&
            this.lastAction === 'place' && this.lastMove[0] === i) c.classList.add('pop');
          el.appendChild(c);
        } else if (mineBits) {
          const m = document.createElement('div');
          m.className = 'mine ' + (mineBits === 3 ? 'both' : mineBits === BIT.blue ? 'blue' : 'red');
          m.textContent = '💣';
          if (mineLeft) m.insertAdjacentHTML('beforeend', `<small class="mine-t" title="Turns left">${mineLeft}</small>`);
          el.appendChild(m);
        }
        if (fx) {
          const f = document.createElement('div');
          f.className = 'fx ' + fx;
          f.textContent = fx === 'boom' ? '💥' : fx === 'poison' ? '☠️' : '🛡️';
          el.appendChild(f);
        }
        el.dataset.sig = sig;
      }

      const cEl = el.querySelector('.card');
      if (cEl && card) {
        cEl.classList.toggle('selected', (sel?.type === 'cell' && sel.i === i) || (sel?.type === 'ability' && sel.first === i));
        const mine = card.faceUp && card.owner === p && myTurn;
        cEl.classList.toggle('not-mine', card.faceUp && !mine && !attacks.includes(i) && !abil.includes(i));
      }
    });

    const guideHand = exp?.type === 'place' && sel?.type !== 'hand';
    for (const pl of PLAYERS) this.renderPanel(pl, v, sel, guideHand && pl === p);
    this.renderCoach(coach);

    this.renderSerpent(v);

    let hint = '';
    if (sel?.type === 'ability' && sel.first !== undefined) {
      hint = (currentAbility(v, p) === 'haste' ? 'Now choose where it runs' : 'Now choose a neighbouring card to swap with') + ' · Esc to cancel';
    }
    else if (sel?.type === 'ability') hint = (abilityInfo(currentAbility(v, p)!).hint ?? '') + ' · Esc to cancel';
    else if (sel?.type === 'hand') hint = 'Choose an empty cell for M · Esc to cancel';
    else if (banned >= 0) hint = 'Rule of Three Repeats: the red cell is blocked this turn';
    $('hint-line').textContent = hint;
    $('say').classList.toggle('hidden', !hint && !$('mood-line').textContent);

    this.renderLog();
    this.layout();
  }

  /** Sizes the board: 3:4 cards as big as the screen allows; the Serpent takes the spare height. */
  private layout(): void {
    const lay = document.getElementById('g-layout');
    if (!lay || this.disposed || !lay.clientHeight) return;
    const coach = $('coach');
    const used = $('players').offsetHeight +
      (coach.classList.contains('hidden') ? 0 : coach.offsetHeight + 6) + Math.max(SERPENT_MIN, Math.min(130, (lay.clientHeight - 600) * 0.4)) + BOARD_CHROME_V;
    const byHeight = (lay.clientHeight - used - 15) / 6 * 0.75;
    const byWidth = (lay.clientWidth - BOARD_CHROME_H - 15) / 6;
    const cw = Math.max(28, Math.floor(Math.min(byHeight, byWidth, 100)));
    if (lay.style.getPropertyValue('--cw') !== cw + 'px') lay.style.setProperty('--cw', cw + 'px');
    // The Serpent gets its size in pixels: iOS Safari gives an svg with height: 100% / width: auto no size here.
    const zone = lay.querySelector<HTMLElement>('.serpent-zone');
    const face = $('serpent').querySelector('svg');
    if (zone && face) {
      const h = zone.clientHeight;
      const w = Math.round(h * 300 / 180);
      if (face.getAttribute('height') !== String(h)) { face.setAttribute('height', String(h)); face.setAttribute('width', String(w)); }
    }
  }

  /** The Serpent watches: calm; displeased at a banned repeat or when the quiet moves pile up; rage in the final countdown. */
  private renderSerpent(v: PlayerView): void {
    const over = !!v.result;
    const banned = !over && !!bannedAction(v, v.turn);
    const quiet = Math.max(v.quiet.blue, v.quiet.red);
    const left = Math.ceil(v.countdown / 2);
    const mood: SerpentMood = over ? 'calm' : v.countdown > 0 ? 'rage' : banned || quiet >= v.rules.quietLimit - 3 ? 'warn' : 'calm';
    const sig = mood + (mood === 'rage' ? left : '');
    if (sig !== this.serpentSig) {
      $('serpent').innerHTML = serpent(mood, mood === 'rage' ? left : '');
      $('screen-game').dataset.mood = mood;
      this.serpentSig = sig;
    }
    const box = $('quiet-box');
    box.classList.toggle('hot', mood !== 'calm');
    box.innerHTML = mood === 'rage' ? `MOVES<br><b>${left}</b> left` : `QUIET<br><b>${v.quiet[v.turn]}</b>/${v.rules.quietLimit}`;
    box.title = mood === 'rage' ? 'The final countdown: moves left for the player to move'
      : `Quiet moves in a row of the player to move (Blue ${v.quiet.blue}, Red ${v.quiet.red}). At ${v.rules.quietLimit} the final countdown starts.`;
    $('mood-line').textContent = over ? ''
      : mood === 'rage' ? `The Serpent rages: the game ends in ${plural(left, 'move')}`
      : banned ? 'The Serpent frowns: no fourth repeat'
      : mood === 'warn' ? 'The Serpent grows impatient: flip or capture' : '';
  }

  private renderCoach(c: Coach | null): void {
    const el = $('coach');
    el.classList.toggle('hidden', !c);
    $('btn-surrender').classList.toggle('hidden', !!c?.scripted);
    if (!c) return;
    el.classList.toggle('dim', !!c.dim);
    $('coach-progress').textContent = c.progress ?? '';
    $('coach-title').textContent = c.title;
    const text = $('coach-text');
    if (text.innerHTML !== c.text) text.innerHTML = c.text;
    const btn = $('coach-btn');
    btn.textContent = c.button ?? '';
    btn.classList.toggle('hidden', !c.button);
  }

  private clockHtml(deadline: number): string {
    const sec = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    return `<span class="clock${sec <= 10 ? ' low' : ''}" data-deadline="${deadline}">${sec}</span>`;
  }

  /** Updates the seconds left without redrawing the panels. */
  private tickClock(): void {
    for (const el of document.querySelectorAll<HTMLElement>('#screen-game .clock')) {
      const sec = Math.max(0, Math.ceil((Number(el.dataset.deadline) - Date.now()) / 1000));
      if (el.textContent !== String(sec)) el.textContent = String(sec);
      el.classList.toggle('low', sec <= 10);
    }
  }

  private renderPanel(pl: Player, v: PlayerView, sel: Selection | null, guideHand: boolean): void {
    const p = v.turn;
    const left = this.leftSeat();
    const panel = $(`panel-${pl}`);
    panel.classList.toggle('active', pl === p && !v.result);
    panel.classList.toggle('right', pl !== left);
    $(`score-${pl}`).textContent = String(v.scores[pl]);
    const label = this.labels?.[pl] ?? { name: this.name(pl) };
    const thinking = this.thinking === pl && !v.result;
    const pips = label.wins ? `<span class="pips">${'●'.repeat(label.wins[0])}${'○'.repeat(Math.max(0, label.wins[1] - label.wins[0]))}</span>` : '';
    const clock = this.clock && this.clock.player === pl && pl === p && !v.result ? this.clockHtml(this.clock.deadline) : '';
    const nameHtml = `<span>${escapeHtml(label.name)}</span>${pips}${thinking ? '<span class="dots"></span>' : ''}${clock}`;
    const nameEl = $(`name-${pl}`);
    if (nameEl.innerHTML !== nameHtml) nameEl.innerHTML = nameHtml;
    const ch = CHARACTER_INFO[v.chars[pl]];

    const handEl = $(`hand-${pl}`);
    handEl.innerHTML = '';
    if (v.hand[pl] === 0) {
      handEl.innerHTML = '<div class="hand-slot" title="Hand: empty"></div>';
    } else {
      for (let k = 0; k < v.hand[pl]; k++) {
        const cEl = makeCardEl({ faceUp: true, owner: pl, value: 'M' }, v.rules);
        cEl.title = 'M in hand: tap, then an empty cell';
        if (!(pl === p && this.isLocal(pl))) cEl.classList.add('not-mine');
        if (pl === p && sel?.type === 'hand') cEl.classList.add('selected');
        if (guideHand) cEl.classList.add('guide');
        cEl.addEventListener('click', () => this.onHandClick(pl));
        handEl.appendChild(cEl);
      }
    }

    const btn = $<HTMLButtonElement>(`ability-${pl}`);
    const kind = currentAbility(v, pl);
    let html: string;
    if (!kind) {
      btn.className = 'ability-btn none';
      btn.disabled = true;
      html = `<span class="ic">${ch.icon}</span>`;
      btn.title = `${ch.name}: no ability`;
    } else {
      const ab = abilityInfo(kind);
      const cd = v.cooldown[pl];
      const mine = pl === p && !v.result && this.isLocal(pl);
      const free = mine && cd === 0 && !this.processing && this.queue.length === 0;
      const usable = free && (!!ABILITIES[kind].noTarget || abilityTargets(v, pl).length > 0);
      const active = mine && sel?.type === 'ability';
      btn.className = 'ability-btn' + (cd === 0 ? ' ready' : ' cd') + (usable ? ' usable' : '') + (active ? ' active' : '');
      btn.disabled = !free;
      html = `<span class="ic">${ab.icon}</span>${cd > 0 ? `<span class="cdn">${cd}</span>` : ''}<span class="cap">${ab.verb ?? ab.name}</span>`;
      btn.title = `${ch.name} · ${ab.name}: ${ab.desc(v.rules)}` + (cd > 0 ? ` (ready in ${plural(cd, 'turn')})` : ' (ready)');
    }
    if (btn.innerHTML !== html) btn.innerHTML = html;
  }

  /** The seat shown on the left: the local player in a game against the AI, Blue otherwise. */
  private leftSeat(): Player {
    const { mode, localSeats } = this.session.info;
    return mode === 'ai' ? localSeats[0] : 'blue';
  }

  private addLog(cls: string, text: string): void {
    this.log.push({ cls, text });
  }

  private renderLog(): void {
    const logEl = $('log');
    logEl.innerHTML = '';
    for (const e of this.log.slice(-50)) {
      const d = document.createElement('div');
      d.className = 'entry ' + e.cls;
      d.textContent = e.text;
      logEl.appendChild(d);
    }
    logEl.scrollTop = logEl.scrollHeight;
  }
}

/** Board layout: the Serpent's least height, the board frame and paddings (px). */
const SERPENT_MIN = 64;
const BOARD_CHROME_V = 26;
const BOARD_CHROME_H = 22;

/** Abilities whose target is a 2×2 area (picked by its top-left corner). */
const areaAbility = (kind: string): boolean => kind === 'scout' || kind === 'conceal';

/** Cells to highlight for the expected action: the piece to pick first, then its target. */
function guideTargets(a: Action, sel: Selection | null): number[] {
  switch (a.type) {
    case 'flip': return [a.i];
    case 'move':
    case 'attack': return [sel?.type === 'cell' && sel.i === a.from ? a.to : a.from];
    case 'place': return sel?.type === 'hand' ? [a.i] : [];
    case 'ability': return [a.i];
  }
}
