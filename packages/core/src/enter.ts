// Shared state helpers used by the engine and by abilities: a piece entering a cell, a piece leaving the game.
import { BIT } from './board';
import { piecePoints } from './pieces';
import type { CardIdentity, GameCore, GameEvent, Piece, Player } from './types';
import { opponent } from './types';

export interface ApplyContext {
  /** What is under the card back (for flips in AI simulations where identities are unknown). */
  card?: CardIdentity;
  /** AI simulation: assume there is an enemy mine on the cell. */
  forceMine?: boolean;
  /**
   * Randomness of the real game (the Escaper's random face-down card), seeded by the engine.
   * Absent in AI simulations: there an escaping card just turns face down where it stands.
   */
  rng?: () => number;
}

/** A piece leaves the game: it goes to the public graveyard (summoned cards are not part of the army and don't). */
export function bury(g: GameCore, piece: Piece): void {
  if (!piece.summoned) g.graveyard?.push({ owner: piece.owner, value: piece.value });
}

/** A piece enters a cell (move, placing M, summoning). Returns true if it blew up on a mine. */
export function enterCell(g: GameCore, p: Player, i: number, piece: Piece, ctx: ApplyContext, ev: GameEvent[]): boolean {
  const m = g.mines[i];
  if (!m && !ctx.forceMine) { g.board[i] = piece; return false; }
  const enemy = opponent(piece.owner);
  const enemyMine = !!ctx.forceMine || (m & BIT[enemy]) !== 0;
  const value = piecePoints(piece, g.rules);
  // An enemy mine: its owner scores the card. Your own mine: you lose the card's value (not below 0).
  const pts = enemyMine ? value : 0;
  const lost = enemyMine ? 0 : Math.min(value, g.scores[piece.owner]);
  if (enemyMine) g.scores[enemy] += pts;
  else g.scores[piece.owner] -= lost;
  if (m) {
    g.mines = g.mines.slice();
    g.mines[i] = 0;
    if (g.mineTurns && (g.mineTurns.blue[i] || g.mineTurns.red[i])) {
      const blue = g.mineTurns.blue.slice(), red = g.mineTurns.red.slice();
      blue[i] = 0;
      red[i] = 0;
      g.mineTurns = { blue, red };
    }
  }
  g.board[i] = null;
  bury(g, piece);
  ev.push(enemyMine ? { t: 'boom', p, i, piece, pts, by: enemy } : { t: 'boom', p, i, piece, pts, by: piece.owner, lost });
  return true;
}

/** A Kamikaze card destroys itself on cell i: the opponent scores its points. */
export function selfDestruct(g: GameCore, i: number, piece: Piece, ev: GameEvent[]): void {
  const opp = opponent(piece.owner);
  const pts = piecePoints(piece, g.rules);
  g.scores[opp] += pts;
  g.board[i] = null;
  bury(g, piece);
  ev.push({ t: 'kamikaze', p: piece.owner, i, piece, pts });
}

/**
 * The card on `from` attacks the face-up enemy card on `to` (a rook-like attack, or the Jumper's jump).
 * A shield reflects it; a poisoned victim kills the attacker; a Kamikaze attacker destroys itself after any attack.
 * Returns true if something was captured (a loud move).
 */
export function attackCell(g: GameCore, p: Player, from: number, to: number, ev: GameEvent[]): boolean {
  const b = g.board, R = g.rules;
  const att = b[from] as Piece, vic = b[to] as Piece;
  if (vic.shield) {   // the shield reflects the attack and breaks; the attacker stays in place
    b[to] = { ...vic, shield: 0 };
    ev.push({ t: 'reflect', p, from, to, attacker: att, victim: vic });
    if (att.kamikaze) selfDestruct(g, from, att, ev);
    return false;
  }
  const pts = piecePoints(vic, R);
  g.scores[p] += pts;
  bury(g, vic);
  b[from] = null;
  ev.push({ t: 'capture', p, from, to, attacker: att, victim: vic, pts });
  if (vic.poison) {   // captured a poisoned card — dies itself (a shield doesn't help)
    b[to] = null;
    const pp = piecePoints(att, R);
    g.scores[opponent(p)] += pp;
    bury(g, att);
    ev.push({ t: 'poisonKill', p, i: to, piece: att, pts: pp });
  } else if (att.kamikaze) {
    selfDestruct(g, to, att, ev);
  } else {
    b[to] = att;
  }
  return true;
}
