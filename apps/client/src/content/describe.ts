// Texts for game events and results.
import { coordName, opponent, strength } from '@manducat/core';
import type { CardIdentity, GameEvent, GameResult, Piece, Player, PlayerView } from '@manducat/core';
import { CHARACTER_INFO, abilityInfo } from './characters';

export const NAMES: Readonly<Record<Player, string>> = { blue: 'Blue', red: 'Red' };

export type NameFn = (p: Player) => string;

export interface EventText {
  /** Who "owns" the log line (for its color). */
  cls: Player | 'sys';
  log: string;
  /** Big toast message (abilities and their effects). */
  toast?: string;
}

const showVal = (c: Piece): string => (c.curse || c.bless ? `${c.value}→${strength(c)}` : c.value);
const card = (c: CardIdentity): string => (c.owner ? `${NAMES[c.owner].toLowerCase()} ${c.value}` : c.value);

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

export function describeEvent(e: GameEvent, view: PlayerView, name: NameFn): EventText | null {
  switch (e.t) {
    case 'flip':
      return { cls: e.p, log: `${name(e.p)} flipped ${coordName(e.i)}: ${card(e.piece)}.` };
    case 'flipG':
      return { cls: e.p, log: `${name(e.p)} flipped ${coordName(e.i)}: G! +${e.pts} points.` };
    case 'flipM':
    {
      const whose = name(e.owner) === 'You' ? 'your' : `${name(e.owner)}'s`;
      return { cls: e.p, log: `${name(e.p)} flipped ${coordName(e.i)}: ${card({ owner: e.owner, value: 'M' })} — goes to ${whose} hand.` };
    }
    case 'move':
      return { cls: e.p, log: `${name(e.p)}: ${e.piece.value} ${coordName(e.from)} → ${coordName(e.to)}.` };
    case 'place':
      return { cls: e.p, log: `${name(e.p)} placed M on ${coordName(e.i)}.` };
    case 'capture':
      return {
        cls: e.p,
        log: `${name(e.p)}: ${e.attacker.value} (${coordName(e.from)}) captured ${showVal(e.victim)} on ${coordName(e.to)}. +${e.pts}.`,
      };
    case 'poisonKill': {
      const msg = `☠️ Poison! ${card(e.piece)} dies. +${e.pts} to ${name(opponent(e.piece.owner))}.`;
      return { cls: opponent(e.p), log: msg, toast: msg };
    }
    case 'reflect': {
      const msg = `🛡️ The shield reflected ${e.attacker.value}'s attack on ${showVal(e.victim)} (${coordName(e.to)}). Shield broken.`;
      return { cls: opponent(e.p), log: msg, toast: msg };
    }
    case 'boom': {
      const msg = `💥 Mine on ${coordName(e.i)}! ${card(e.piece)} dies` +
        (e.pts ? `. +${e.pts} to ${name(e.by)}.` : ` on its own mine${e.lost ? ` — ${name(e.by)} loses ${plural(e.lost, 'point')}` : ''}.`);
      return { cls: e.by, log: msg, toast: msg };
    }
    case 'ability': {
      const ch = CHARACTER_INFO[view.chars[e.p]];
      const ab = abilityInfo(e.kind);
      let msg = view.chars[e.p] === 'jester'
        ? `${ch.icon} ${name(e.p)} · ${ch.name} (${ab.icon} ${ab.verb}): `
        : `${ch.icon} ${name(e.p)} · ${ch.name}: `;
      const where = e.i !== undefined ? ` (${coordName(e.i)})` : '';
      if (e.kind === 'scout') msg += 'peeked at 4 cards';
      else if (e.kind === 'mine') msg += 'mined a cell';
      else if (e.kind === 'poison') msg += `poisoned ${e.target!.value}${where}`;
      else if (e.kind === 'shield') msg += `shielded ${e.target!.value}${where}`;
      else if (e.kind === 'curse' && e.target!.bless) msg += `lifted the blessing from ${showVal(e.target!)}${where}`;
      else if (e.kind === 'curse') msg += `cursed ${showVal(e.target!)}${where} — strength is now ${strength(e.target!) - 1} for ${plural(view.rules.effectTurns, 'turn')}`;
      else if (e.kind === 'bless' && e.target!.curse) msg += `lifted the curse from ${showVal(e.target!)}${where}`;
      else if (e.kind === 'bless') msg += `blessed ${e.target!.value}${where} — strength is now ${strength(e.target!) + 3} for ${plural(view.rules.effectTurns, 'turn')}`;
      else if (e.kind === 'conceal') {
        const list = (e.concealed ?? []).map(c => `${card(c.piece)} ${coordName(c.i)}`).join(', ');
        msg += `turned face down: ${list}`;
      }
      else if (e.kind === 'swap') msg += `swapped ${coordName(e.i!)} and ${coordName(e.j!)}`;
      else if (e.kind === 'kamikaze') msg += `ignited ${e.target!.value}${where} — it beats any card, and burns out in ${plural(view.rules.kamikazeTurns, 'turn')}`;
      else if (e.kind === 'escape') msg += `${e.target!.value}${where} escaped among the face-down cards`;
      else if (e.kind === 'jump') msg += `${e.target!.value} jumped ${coordName(e.i!)} → ${coordName(e.j!)}`;
      else if (e.kind === 'haste') msg += `${e.target!.value} ran ${coordName(e.i!)} → ${coordName(e.j!)}`;
      else if (e.kind === 'summon') msg += `summoned a 3${where}`;
      else if (e.kind === 'strike') msg += `avenged — +${plural(e.pts ?? 0, 'point')}`;
      else if (e.kind === 'stone') msg += `turned ${e.target!.owner === e.p ? 'own' : 'enemy'} ${e.target!.value}${where} to stone for ${plural(view.rules.stoneTurns, 'turn')}`;
      return { cls: e.p, log: msg + '.', toast: msg };
    }
    case 'kamikaze': {
      const msg = `🔥 Kamikaze! ${card(e.piece)} on ${coordName(e.i)} burns out. +${e.pts} to ${name(opponent(e.p))}.`;
      return { cls: opponent(e.p), log: msg, toast: msg };
    }
    case 'jester': {
      const ab = abilityInfo(e.kind);
      const msg = `🎭 ${name(e.p)} · Jester: the ability changed to ${ab.icon} ${ab.verb} (${ab.name}).`;
      return { cls: e.p, log: msg, toast: msg };
    }
    case 'mineGone': {
      const msg = `💥 ${name(e.p)}'s mine on ${coordName(e.i)} ran out of time and blew up.`;
      return { cls: e.p, log: msg, toast: msg };
    }
    case 'countdown': {
      const msg = `⚠️ ${view.rules.quietLimit} quiet moves in a row — final countdown! ` +
        `The game ends in ${plural(e.moves, 'move')} each. Flips and captures won't stop it.`;
      return { cls: 'sys', log: msg, toast: msg };
    }
    case 'scout':
    case 'end':
      return null;
  }
}

export function describeResult(r: GameResult, view: PlayerView, name: NameFn): string {
  switch (r.reason) {
    case 'score':
      return `${name(r.winner)} reached ${view.scores[r.winner]} points.`;
    case 'quiet': {
      const tie = view.scores.blue === view.scores.red;
      return 'The final countdown is over. ' +
        (tie ? `Points are tied — ${name(r.mover!)} made the last move and lost.` : `More points: ${name(r.winner)}.`);
    }
    case 'noMoves':
      return `No moves left for ${name(opponent(r.winner))} — defeat.`;
    case 'surrender':
      return `${name(r.mover!)} surrendered.`;
    case 'timeout':
      return `${name(r.mover!)} ran out of time.`;
  }
}
