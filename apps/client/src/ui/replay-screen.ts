// Replay viewer: steps through a recorded game (forward, back, any move), shows the full truth or one player's
// view, and for every AI move what the bot thought: its search depth, the value of its choice and the best
// alternatives (hover one to see it on the board).
import { BIT, CELLS, NO_TARGET, PLAYERS, actionText, getPlayerView, replayRecord } from '@manducat/core';
import type { Action, GameRecord, GameState, Player, PlayerView, Replay } from '@manducat/core';
import { MODELS } from '@manducat/ai';
import type { ModelId } from '@manducat/ai';
import { CHARACTER_INFO } from '../content/characters';
import { NAMES, describeEvent, describeResult, plural } from '../content/describe';
import { makeBackEl, makeCardEl, makePeekEl } from './cards';
import { $, escapeHtml, showToast } from './dom';

/** table — as at a real table: face-down cards closed, secret mines unseen; all — the full truth (analysis). */
type Pov = 'table' | 'all' | Player;

const AUTOPLAY_MS = 900;

/** Cells an action touches (for highlighting). */
function actionCells(a: Action): number[] {
  switch (a.type) {
    case 'flip': case 'place': return [a.i];
    case 'move': case 'attack': return [a.from, a.to];
    case 'ability': return a.i === NO_TARGET ? [] : a.j !== undefined ? [a.i, a.j] : [a.i];
  }
}

const sameAction = (x: Action, y: Action): boolean => JSON.stringify(x) === JSON.stringify(y);

export class ReplayScreen {
  private rec: GameRecord | null = null;
  private replay: Replay | null = null;
  /** Current position: after `pos` moves. */
  private pos = 0;
  private pov: Pov = 'table';
  private alt: Action | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private cellEls: HTMLDivElement[] = [];
  private onBack: () => void = () => {};

  constructor() {
    const board = $('replay-board');
    for (let i = 0; i < CELLS; i++) {
      const el = document.createElement('div');
      el.className = 'cell';
      board.appendChild(el);
      this.cellEls.push(el);
    }
    $('rp-first').onclick = () => this.go(0);
    $('rp-prev').onclick = () => this.go(this.pos - 1);
    $('rp-next').onclick = () => this.go(this.pos + 1);
    $('rp-last').onclick = () => this.go(this.total);
    $('rp-play').onclick = () => this.togglePlay();
    $<HTMLInputElement>('rp-slider').oninput = e => this.go(Number((e.target as HTMLInputElement).value));
    $('btn-replay-back').onclick = () => { this.stop(); this.onBack(); };
    $('btn-replay-copy').onclick = () => this.copyId();
    $('replay-pov').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.opt');
      if (!b) return;
      this.pov = b.dataset.value as Pov;
      this.render();
    });
    $('replay-moves').addEventListener('click', e => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-pos]');
      if (row) { this.stop(); this.go(Number(row.dataset.pos)); }
    });
    const thought = $('replay-thought');
    thought.addEventListener('mouseover', e => this.hoverAlt(e));
    thought.addEventListener('mouseleave', () => { this.alt = null; this.renderBoard(); });
    thought.addEventListener('click', e => this.hoverAlt(e));
    document.addEventListener('keydown', e => {
      if (!this.rec || !$('screen-replay').classList.contains('active')) return;
      if ((e.target as HTMLElement).closest('input, textarea')) return;
      if (e.key === 'ArrowLeft') this.go(this.pos - 1);
      else if (e.key === 'ArrowRight') this.go(this.pos + 1);
      else if (e.key === 'Home') this.go(0);
      else if (e.key === 'End') this.go(this.total);
      else if (e.key === ' ') this.togglePlay();
      else return;
      e.preventDefault();
    });
  }

  /** Opens a record; throws if it can not be replayed. */
  open(rec: GameRecord, onBack: () => void): void {
    const replay = replayRecord(rec);
    this.stop();
    this.rec = rec;
    this.replay = replay;
    this.onBack = onBack;
    this.pos = 0;
    this.alt = null;
    $('replay-title').textContent = rec.title ?? (rec.mode === 'hotseat' ? 'Hot-seat' : rec.mode === 'online' ? 'Online game' : 'Game vs AI');
    const d = new Date(rec.date);
    $('replay-id').textContent = `${rec.id} · ${d.toLocaleString()}` + (rec.series ? ` · game ${rec.series.game} of Bo${rec.series.bestOf}` : '');
    $<HTMLInputElement>('rp-slider').max = String(this.total);
    this.buildMoveList();
    this.render();
  }

  private get total(): number { return this.rec?.moves.length ?? 0; }

  private go(pos: number): void {
    const p = Math.max(0, Math.min(this.total, pos));
    if (p === this.pos && this.rec) return;
    this.pos = p;
    this.alt = null;
    if (p === this.total) this.stop();
    this.render();
  }

  private togglePlay(): void {
    if (this.timer) return this.stop();
    if (this.pos >= this.total) this.pos = 0;
    this.timer = setInterval(() => this.go(this.pos + 1), AUTOPLAY_MS);
    this.renderControls();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.rec) this.renderControls();
  }

  private copyId(): void {
    if (!this.rec) return;
    const id = this.rec.id;
    void navigator.clipboard?.writeText(id).then(() => showToast(`Copied: ${id}`), () => showToast(id));
    if (!navigator.clipboard) showToast(id);
  }

  // ---------- names ----------

  private tag(p: Player): string {
    const pl = this.rec!.players[p];
    if (pl.kind === 'human') return this.rec!.mode === 'ai' || this.rec!.me === p ? 'You' : pl.name ?? 'Player';
    const model = pl.model && pl.model in MODELS ? MODELS[pl.model as ModelId].name : pl.model;
    return `AI · ${model ?? ''} · ${pl.difficulty ?? ''}`;
  }

  private who(p: Player): string {
    const pl = this.rec!.players[p];
    const tag = this.rec!.mode === 'ai' ? (pl.kind === 'ai' ? ' (AI)' : ' (You)')
      : this.rec!.mode === 'online' ? ` (${this.rec!.me === p ? 'You' : pl.name ?? 'Player'})` : '';
    return `${NAMES[p]}${tag}`;
  }

  // ---------- rendering ----------

  private render(): void {
    if (!this.rec) return;
    this.renderBoard();
    for (const p of PLAYERS) this.renderPanel(p);
    this.renderControls();
    this.renderThought();
    this.renderMoveList();
    $('replay-pov').querySelectorAll<HTMLElement>('.opt').forEach(b => b.classList.toggle('active', b.dataset.value === this.pov));
  }

  private state(): GameState { return this.replay!.states[this.pos]; }

  private view(): PlayerView | null {
    if (this.pov === 'all') return null;
    const s = this.state();
    if (this.pov === 'table') {
      // A spectator at the table: face-down cards are closed and the mines are secret
      const v = getPlayerView(s, null);
      return { ...v, mines: v.mines.map(() => 0), mineTurns: undefined };
    }
    return getPlayerView(s, this.pov);
  }

  private renderBoard(): void {
    if (!this.rec) return;
    const s = this.state();
    const v = this.view();
    const board = v ? v.board : s.board;
    const mines = v ? v.mines : s.mines;
    const timers = v ? v.mineTurns : s.mineTurns;
    const last = this.pos > 0 ? this.rec.moves[this.pos - 1] : null;
    const lastCells = last?.a ? actionCells(last.a) : [];
    const altCells = this.alt ? actionCells(this.alt) : [];
    board.forEach((card, i) => {
      const el = this.cellEls[i];
      el.innerHTML = '';
      el.classList.toggle('last-move', lastCells.includes(i) && !this.alt);
      el.classList.toggle('alt-target', altCells.includes(i));
      el.classList.toggle('alt-from', altCells[0] === i && altCells.length > 1);
      if (card) {
        let c: HTMLDivElement;
        if (card.faceUp) c = makeCardEl(card, s.rules);
        else if (card.value !== undefined) c = makePeekEl({ owner: card.owner ?? null, value: card.value });
        else c = makeBackEl(card.effects, s.rules);
        c.classList.add('not-mine');
        el.appendChild(c);
      } else if (mines[i]) {
        const m = document.createElement('div');
        m.className = 'mine ' + (mines[i] === 3 ? 'both' : mines[i] === BIT.blue ? 'blue' : 'red');
        m.textContent = '💣';
        const left = Math.max(timers?.blue[i] ?? 0, timers?.red[i] ?? 0);
        if (left) m.insertAdjacentHTML('beforeend', `<small class="mine-t" title="Turns left">${left}</small>`);
        el.appendChild(m);
      }
    });
  }

  private renderPanel(p: Player): void {
    const s = this.state();
    const ch = CHARACTER_INFO[s.chars[p]];
    const active = !s.result && s.turn === p;
    const cd = s.cooldown[p];
    let status = '';
    if (s.countdown > 0 && !s.result) {
      const left = p === s.turn ? Math.ceil(s.countdown / 2) : Math.floor(s.countdown / 2);
      status = `⚠️ Ends in ${plural(left, 'move')}`;
    } else if (s.quiet[p] > 0) status = `Quiet moves: ${s.quiet[p]}/${s.rules.quietLimit}`;
    const el = $(`rp-panel-${p}`);
    el.classList.toggle('active', active);
    el.innerHTML = `
      <div><div class="player-name">${NAMES[p]}</div><div class="player-tag">${escapeHtml(this.tag(p))}</div>
      <div class="char-label">${ch.icon} ${ch.name}</div></div>
      <div class="score">${s.scores[p]}<small> / ${s.rules.winScore}</small></div>
      <div class="rp-line">Hand: <b>${s.hand[p] ? 'M'.repeat(s.hand[p]) : '—'}</b></div>
      ${ch.verb ? `<div class="rp-line">${ch.icon} ${ch.verb}: <b>${cd === 0 ? 'ready' : `in ${plural(cd, 'turn')}`}</b></div>` : ''}
      <div class="quiet">${status}</div>`;
  }

  private renderControls(): void {
    $<HTMLInputElement>('rp-slider').value = String(this.pos);
    $('rp-counter').textContent = `${this.pos} / ${this.total}`;
    $('rp-play').textContent = this.timer ? '⏸' : '▶';
    const s = this.state();
    const ti = $('replay-turn');
    if (s.result) {
      ti.className = 'turn-indicator ' + s.result.winner;
      ti.textContent = `${this.who(s.result.winner)} wins`;
    } else {
      ti.className = 'turn-indicator ' + s.turn;
      ti.textContent = this.pos === this.total ? `${this.who(s.turn)} to move · unfinished` : `${this.who(s.turn)} to move`;
    }
  }

  /** The thinking behind the next move (made from the position on the board). */
  private renderThought(): void {
    const rec = this.rec!;
    const box = $('replay-thought');
    const s = this.state();
    if (this.pos >= this.total) {
      box.innerHTML = s.result
        ? `<div class="rt-head">Game over</div><p>${escapeHtml(describeResult(s.result, getPlayerView(s, null), p => this.who(p)))}</p>`
        : '<div class="rt-head">The game was left unfinished.</div>';
      return;
    }
    const m = rec.moves[this.pos];
    const head = `<div class="rt-head">Next: move ${this.pos + 1} · <span class="${m.p}">${escapeHtml(this.who(m.p))}</span></div>`;
    if (m.resign) { box.innerHTML = head + '<p>Surrendered.</p>'; return; }
    const a = m.a!;
    const t = m.ai;
    let html = head + `<p>Played: <b>${escapeHtml(actionText(a))}</b>`;
    if (!t) {
      box.innerHTML = html + (rec.players[m.p].kind === 'ai' ? '</p><p class="hint">No AI data for this move.</p>' : '</p>');
      return;
    }
    if (t.scripted) { box.innerHTML = html + ' <span class="hint">(scripted move)</span></p>'; return; }
    if (t.forced) { box.innerHTML = html + ' <span class="hint">(the only legal move)</span></p>'; return; }
    const stats = [
      t.value !== undefined ? `value ${fmt(t.value)}` : '',
      t.depth !== undefined ? `depth ${t.depth}` : '',
      t.ms !== undefined ? `${(t.ms / 1000).toFixed(1)} s` : '',
      t.nodes !== undefined ? `${t.nodes.toLocaleString()} nodes` : '',
    ].filter(Boolean).join(' · ');
    html += ` <span class="hint">${stats}</span></p>`;
    if (t.top?.length) {
      const best = t.top[0].v;
      html += '<table class="rt-alts"><tr><th>#</th><th>Move</th><th>Value</th><th>Δ</th></tr>' + t.top.map((r, k) => {
        const chosen = sameAction(r.a, a);
        return `<tr data-k="${k}" class="${chosen ? 'chosen' : ''}"><td>${k + 1}</td><td>${escapeHtml(actionText(r.a))}${chosen ? ' ✓' : ''}</td>` +
          `<td>${fmt(r.v)}</td><td>${k === 0 ? '' : fmt(r.v - best)}</td></tr>`;
      }).join('') + '</table><p class="hint">Values are from the AI\'s side, its own estimate (with Easy/Normal noise). Hover a move to see it on the board.</p>';
    }
    box.innerHTML = html;
  }

  private hoverAlt(e: Event): void {
    const row = (e.target as HTMLElement).closest<HTMLElement>('tr[data-k]');
    const m = this.rec?.moves[this.pos];
    const a = row && m?.ai?.top ? m.ai.top[Number(row.dataset.k)]?.a ?? null : null;
    if (a === this.alt) return;
    this.alt = a;
    this.renderBoard();
  }

  private buildMoveList(): void {
    const rec = this.rec!, rp = this.replay!;
    const rows = ['<div class="rm-row sys" data-pos="0"><span class="rm-no">0</span><span>Start · ' +
      `${escapeHtml(this.who('blue'))}: ${CHARACTER_INFO[rec.chars.blue].name}, ${escapeHtml(this.who('red'))}: ${CHARACTER_INFO[rec.chars.red].name}</span></div>`];
    rec.moves.forEach((m, k) => {
      const v = getPlayerView(rp.states[k + 1], null);
      const texts = rp.events[k].map(e => describeEvent(e, v, p => NAMES[p])?.log).filter(Boolean);
      const what = m.resign ? 'surrendered' : texts.join(' ') || escapeHtml(actionText(m.a!));
      const val = m.ai?.value !== undefined ? `<span class="rm-val" title="AI value">${fmt(m.ai.value)}</span>` : '';
      rows.push(`<div class="rm-row ${m.p}" data-pos="${k + 1}"><span class="rm-no">${k + 1}</span>` +
        `<span class="rm-act">${m.resign ? '' : escapeHtml(actionText(m.a!))}</span><span class="rm-text">${escapeHtml(what)}</span>${val}</div>`);
    });
    $('replay-moves').innerHTML = rows.join('');
  }

  private renderMoveList(): void {
    const list = $('replay-moves');
    let cur: HTMLElement | null = null;
    list.querySelectorAll<HTMLElement>('.rm-row').forEach(r => {
      const on = Number(r.dataset.pos) === this.pos;
      r.classList.toggle('current', on);
      if (on) cur = r;
    });
    const c = cur as HTMLElement | null;
    if (c) {
      const top = c.offsetTop - list.offsetTop;
      if (top < list.scrollTop || top + c.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top - list.clientHeight / 2;
    }
  }
}

/** A move value; values near ±1e6 mean a forced win or loss found by the search. */
const fmt = (v: number): string => (v >= 5e5 ? 'win' : v <= -5e5 ? 'loss' : (v > 0 ? '+' : '') + v.toFixed(2));
