// Card elements shared by the game screen and the replay viewer.
import { strength } from '@manducat/core';
import type { CardIdentity, Piece, RulesConfig } from '@manducat/core';

export function pieceSig(c: Piece): string {
  return c.owner + c.value + 'c' + (c.curse ?? 0) + 'p' + (c.poison ?? 0) + 's' + (c.shield ?? 0) + 'k' + (c.curseTurns ?? 0) +
    'h' + (c.haste ?? 0) + 'x' + (c.stone ?? 0) + 'b' + (c.bless ?? 0) + (c.summoned ? 'z' : '');
}

export function makeBackEl(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'card back';
  return el;
}

function makeBar(kind: string, n: number, total: number): HTMLDivElement {
  const bar = document.createElement('div');
  bar.className = 'bar ' + kind;
  for (let k = 0; k < total; k++) {
    const seg = document.createElement('i');
    if (k < n) seg.className = 'on';
    bar.appendChild(seg);
  }
  return bar;
}

export function makeCardEl(card: Piece, rules: RulesConfig, gold = false): HTMLDivElement {
  const effectTurns = rules.effectTurns;
  const el = document.createElement('div');
  el.className = 'card ' + (gold ? 'gold' : card.owner);
  if (card.value === 'M') el.classList.add('mcard');
  const val = document.createElement('span');
  val.className = 'val';
  val.textContent = gold ? 'G' : card.curse || card.bless ? String(strength(card)) : card.value;
  el.appendChild(val);
  if (card.curse) {
    el.classList.add('cursed');
    el.insertAdjacentHTML('beforeend', `<span class="orig">${card.value}</span><span class="badge curse">−${card.curse}</span>`);
    if (card.curseTurns) el.appendChild(makeBar('curse', card.curseTurns, effectTurns));
  }
  if (card.bless) {
    el.classList.add('blessed');
    el.insertAdjacentHTML('beforeend', `<span class="orig">${card.value}</span><span class="badge bless">+3</span>`);
    el.appendChild(makeBar('bless', card.bless, effectTurns));
  }
  if (card.poison) {
    el.classList.add('poisoned');
    el.insertAdjacentHTML('beforeend', '<span class="badge poison">☠️</span>');
    el.appendChild(makeBar('poison', card.poison, effectTurns));
  }
  if (card.shield) {
    el.classList.add('shielded');
    el.insertAdjacentHTML('beforeend', '<span class="badge shield">🛡️</span>');
    el.appendChild(makeBar('shield', card.shield, effectTurns));
  }
  if (card.haste) {
    el.classList.add('hasted');
    el.insertAdjacentHTML('beforeend', '<span class="badge haste">💨</span>');
    el.appendChild(makeBar('haste', card.haste, effectTurns));
  }
  if (card.stone) {
    el.classList.add('stoned');
    el.insertAdjacentHTML('beforeend', '<span class="badge stone">🗿</span>');
    el.appendChild(makeBar('stone', card.stone, rules.stoneTurns));
  }
  if (card.summoned) el.insertAdjacentHTML('beforeend', '<span class="badge summoned" title="Summoned">💀</span>');
  return el;
}

export function makePeekEl(card: CardIdentity): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'card back peek ' + (card.value === 'G' ? 'gold-peek' : card.owner + '-peek');
  const val = document.createElement('span');
  val.className = 'val';
  val.textContent = card.value;
  el.appendChild(val);
  return el;
}
