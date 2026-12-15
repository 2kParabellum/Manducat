// Card elements shared by the game screen and the replay viewer (art: ./art.ts, look: ART_DIRECTION.md).
// A card = the SVG art + the number plaque (current strength) + effect overlays, badges and timer bars.
import { strength } from '@manducat/core';
import type { CardIdentity, HiddenEffects, Piece, RulesConfig } from '@manducat/core';
import { cardSVG, icon } from './art';
import type { IconName } from './art';

export function pieceSig(c: Piece): string {
  return c.owner + c.value + 'c' + (c.curse ?? 0) + 'p' + (c.poison ?? 0) + 's' + (c.shield ?? 0) + 'k' + (c.curseTurns ?? 0) +
    'h' + (c.haste ?? 0) + 'x' + (c.stone ?? 0) + 'b' + (c.bless ?? 0) + (c.summoned ? 'z' : '');
}

/** Signature of the effects a face-down card kept (Gravedigger). */
export const effectsSig = (e: HiddenEffects | undefined): string =>
  e ? `:c${e.curse ?? 0}k${e.curseTurns ?? 0}b${e.bless ?? 0}p${e.poison ?? 0}s${e.shield ?? 0}h${e.haste ?? 0}` : '';

// Effect overlays, drawn over the art in the same 120×160 box
const OV_CURSE = '<svg viewBox="0 0 120 160"><path d="M8,152 L18,128 L12,118 L22,106 M8,152 L28,146 L36,152 L46,144 M112,152 L102,128 L108,118 L98,106 M112,152 L92,146 L84,152 L74,144" fill="none" stroke="#a23e8c" stroke-width="3.6" stroke-linecap="square"/></svg>';
const OV_POISON = '<svg viewBox="0 0 120 160"><path d="M0,0 H120 V7 L112,7 L107,22 L102,8 L96,8 L90,15 L84,15 L78,7 L70,7 L64,28 L58,28 L52,9 L46,9 L40,17 L34,17 L28,8 L22,8 L16,20 L10,20 L6,7 L0,7 Z" fill="#75a743" stroke="#241527" stroke-width="2"/></svg>';
const OV_HASTE = '<svg viewBox="0 0 120 160"><path d="M4,60 H26 M2,76 H34 M6,92 H22 M3,108 H30 M118,70 H100 M116,100 H96" stroke="#a4dddb" stroke-width="3.4" stroke-linecap="square"/></svg>';
const OV_STONE = '<svg viewBox="0 0 120 160"><path d="M70,0 L62,26 L74,44 L60,70 L68,92 M74,44 L94,52 L104,40 M60,70 L40,80 L30,104 L36,124 M68,92 L84,118 L80,160" fill="none" stroke="#241527" stroke-width="2.8"/></svg>';

type TimedEffect = 'curse' | 'bless' | 'poison' | 'shield' | 'haste' | 'stone';

function timerRow(kind: TimedEffect, left: number, total: number): string {
  let s = `<div class="tm ${kind}">`;
  for (let k = 0; k < total; k++) s += `<i${k < left ? ' class="on"' : ''}></i>`;
  return s + '</div>';
}

/** Overlays, badges and timers of timed effects (on a face-up card, or kept by a face-down one). */
function addEffects(el: HTMLDivElement, card: HiddenEffects & { stone?: number; summoned?: boolean }, rules: RulesConfig): void {
  const T = rules.effectTurns;
  let ov = '';
  const badges: IconName[] = [];
  const timers: string[] = [];
  if (card.curse) {
    el.classList.add('cursed');
    ov += `<div class="ov curse">${OV_CURSE}</div>`;
    badges.push('curse');
    if (card.curseTurns) timers.push(timerRow('curse', card.curseTurns, T));
  }
  if (card.bless) {
    el.classList.add('blessed');
    ov += '<div class="ov bless"></div><div class="ov bless-glow"></div>';
    badges.push('bless');
    timers.push(timerRow('bless', card.bless, T));
  }
  if (card.poison) {
    el.classList.add('poisoned');
    ov += `<div class="ov poison-glow"></div><div class="ov">${OV_POISON}</div>`;
    badges.push('poison');
    timers.push(timerRow('poison', card.poison, T));
  }
  if (card.shield) {
    el.classList.add('shielded');
    ov += '<div class="ov shield"></div>';
    badges.push('shield');
    timers.push(timerRow('shield', card.shield, T));
  }
  if (card.haste) {
    el.classList.add('hasted');
    ov += `<div class="ov">${OV_HASTE}</div>`;
    badges.push('haste');
    timers.push(timerRow('haste', card.haste, T));
  }
  if (card.stone) {
    el.classList.add('stoned');
    ov += `<div class="ov">${OV_STONE}</div>`;
    badges.push('stone');
    timers.push(timerRow('stone', card.stone, rules.stoneTurns));
  }
  if (card.summoned) {
    ov += '<div class="ov ghost"></div>';
    badges.push('summoned');
  }
  if (ov) el.insertAdjacentHTML('beforeend', ov);
  if (badges.length) el.insertAdjacentHTML('beforeend', `<div class="fxb">${badges.map(icon).join('')}</div>`);
  if (timers.length) el.insertAdjacentHTML('beforeend', `<div class="timers">${timers.join('')}</div>`);
}

/** A card back (a scale of the Serpent); a card the Gravedigger turned face down also shows the effects it kept. */
export function makeBackEl(effects?: HiddenEffects, rules?: RulesConfig): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'card back';
  el.innerHTML = cardSVG('back');
  if (effects && rules) {
    el.classList.add('kept');
    addEffects(el, effects, rules);
  }
  return el;
}

/** The number plaque: the strength the card fights with now; a chip says why it differs from the printed value. */
function plaque(text: string, mod: 'up' | 'down' | '', chip: string, stone: boolean): string {
  return `<div class="num${mod ? ' ' + mod : ''}${stone ? ' stone' : ''}"><b class="val">${text}</b></div>` +
    (chip ? `<div class="mod ${mod}">${chip}</div>` : '');
}

export function makeCardEl(card: Piece, rules: RulesConfig, gold = false): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'card ' + (gold ? 'gold' : card.owner);
  if (card.value === 'M') el.classList.add('mcard');
  let html = gold ? cardSVG('G') : cardSVG(card.value, card.owner);
  el.innerHTML = html;
  if (!gold) addEffects(el, card, rules);
  const changed = !gold && (card.curse || card.bless);
  const mod = changed ? (card.bless ? 'up' : 'down') : '';
  const chip = card.bless ? '+3' : card.curse ? `−${card.curse}` : '';
  html = plaque(gold ? 'G' : changed ? String(strength(card)) : card.value, mod, changed ? chip : '', !!card.stone);
  el.insertAdjacentHTML('beforeend', html);
  return el;
}

/** A face-down card the Scout peeked at: the scale, with the soul showing through. */
export function makePeekEl(card: CardIdentity): HTMLDivElement {
  const el = document.createElement('div');
  const gold = card.value === 'G';
  el.className = 'card back peek ' + (gold ? 'gold-peek' : card.owner + '-peek');
  el.innerHTML = cardSVG('back') +
    `<div class="peek-art">${gold ? cardSVG('G') : cardSVG(card.value, card.owner ?? 'blue')}</div>` +
    plaque(card.value, '', '', false) + `<div class="peek-eye">👁</div>`;
  return el;
}
