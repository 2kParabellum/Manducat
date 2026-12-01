// Model B — search: iterative deepening alpha-beta over an expectimax tree.
//  - my moves are max nodes, the opponent's are min nodes (alpha-beta pruning between them);
//  - flipping an unknown card is a chance node: the average over every card that may lie there;
//  - inside the tree a flip costs two plies of depth (one at the root), so the search goes deep
//    on forcing lines (captures, threats, escapes) and does not drown in flip combinatorics;
//  - inside the tree only "contact" flips (cells that see a face-up card along a line) are searched,
//    plus a couple of representatives of the quiet ones: all quiet flips are alike;
//  - at the horizon a quiescence search plays out captures, so a piece left hanging, or an attack
//    merely pushed past the horizon by a delaying move (a shield on a trapped piece), is seen.
import { RAYS, attackTargets, listActions, opponent, piecePoints, scoutArea } from '@manducat/core';
import type { AbilityId, Action, Piece, Player } from '@manducat/core';
import { simApply } from '../../belief';
import type { SimState } from '../../belief';
import { W, WIN_VALUE, evaluate } from './evaluate';

/** Abilities that make sense deep in the search (scout, mines, swaps and summons — many targets — only at the root). */
export const tacticalAbility = (kind: AbilityId): boolean =>
  kind !== 'scout' && kind !== 'mine' && kind !== 'swap' && kind !== 'summon';

/** Hard time limit: when exceeded, the search is aborted by throwing ABORT. */
export const ABORT = Symbol('abort');
let deadline = Infinity;
let nodes = 0;
export function setDeadline(ms: number): void { deadline = ms; }
export function nodeCount(): number { return nodes; }

/** Search statistics of the last search (debugging, optimization work). */
export const stats = { inner: 0, qnodes: 0, evals: 0, chance: 0, chanceKids: 0, cutoffs: 0 };
const resetStats = (): void => { stats.inner = stats.qnodes = stats.evals = stats.chance = stats.chanceKids = stats.cutoffs = 0; };

/** Search parameters (mutable for tuning experiments: `npm run sim -- --tune flipCost=1`). */
export const SEARCH = {
  /** Depth cost of a flip inside the tree. */
  flipCost: 2,
  /** Quiet (contact-free) flips searched inside the tree. */
  quietFlips: 2,
  /** Quiescence search depth (captures only). */
  qsDepth: 6,
};
const MAX_PLY = 64;

let me: Player = 'blue';
const killers: string[][] = Array.from({ length: MAX_PLY }, () => ['', '']);

export function beginSearch(player: Player): void {
  me = player;
  nodes = 0;
  resetStats();
  for (const k of killers) { k[0] = ''; k[1] = ''; }
}

const actKey = (a: Action): string =>
  a.type === 'move' || a.type === 'attack' ? a.type[0] + a.from + '-' + a.to
    : a.type === 'ability' ? 'a' + a.i + (a.j ?? '') : a.type[0] + a.i;

function terminal(s: SimState, ply: number): number {
  const r = s.result!;
  // A quicker win (and a later loss) is better
  return r.winner === me ? WIN_VALUE + s.scores[me] - ply : -WIN_VALUE - s.scores[opponent(me)] + ply;
}

/** Ordering score: captures first (valuable victim, cheap attacker), then killers, then the rest. */
function orderScore(s: SimState, a: Action, ply: number): number {
  const b = s.board, R = s.rules;
  if (a.type === 'attack') {
    const T = b[a.to] as Piece, A = b[a.from] as Piece;
    if (T.shield) return 5;
    if (T.poison) return 1;
    return 100 + 10 * piecePoints(T, R) + W.power[T.value] - piecePoints(A, R) * 0.5;
  }
  const k = ply < MAX_PLY ? killers[ply] : null;
  if (k) {
    const key = actKey(a);
    if (key === k[0]) return 90;
    if (key === k[1]) return 80;
  }
  if (a.type === 'place') return 30;
  if (a.type === 'ability') return 25;
  if (a.type === 'move') return 20;
  return 10;
}

/** Does a card revealed at cell i see a face-up card along some line? */
function contactFlip(s: SimState, i: number): boolean {
  const rays = RAYS[i];
  for (let d = 0; d < 4; d++) {
    const ray = rays[d];
    for (let k = 0; k < ray.length; k++) {
      const c = s.board[ray[k]];
      if (c === null) continue;
      if (c.faceUp) return true;
      break;
    }
  }
  return false;
}

/** Moves to search at an inner node: ordered, quiet flips thinned out. */
function innerMoves(s: SimState, acts: Action[], ply: number): Action[] {
  const out: { a: Action; o: number }[] = [];
  let quiet = 0;
  for (const a of acts) {
    if (a.type === 'flip') {
      const c = s.board[a.i];
      if (c && !c.faceUp && !c.known && !contactFlip(s, a.i)) {
        if (quiet >= SEARCH.quietFlips) continue;
        quiet++;
      }
    }
    out.push({ a, o: orderScore(s, a, ply) });
  }
  out.sort((x, y) => y.o - x.o);
  return out.map(x => x.a);
}

function storeKiller(ply: number, a: Action): void {
  if (a.type === 'attack' || ply >= MAX_PLY) return;
  const k = killers[ply], key = actKey(a);
  if (k[0] !== key) { k[1] = k[0]; k[0] = key; }
}

/** Alpha-beta value of a position (from `me`'s point of view). */
export function search(s: SimState, depth: number, alpha: number, beta: number, ply: number): number {
  if ((++nodes & 1023) === 0 && Date.now() > deadline) throw ABORT;
  if (s.result) return terminal(s, ply);
  if (depth <= 0) return quiesce(s, alpha, beta, 0, ply);
  stats.inner++;

  const acts = listActions(s, s.turn, tacticalAbility);
  if (acts.length === 0) return s.turn === me ? -WIN_VALUE + ply : WIN_VALUE - ply;   // no moves = loss
  const maximize = s.turn === me;
  const list = innerMoves(s, acts, ply);

  let best = maximize ? -Infinity : Infinity;
  for (const a of list) {
    const v = actionValue(s, a, depth, alpha, beta, ply);
    if (maximize) {
      if (v > best) best = v;
      if (best > alpha) alpha = best;
    } else {
      if (v < best) best = v;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) { stats.cutoffs++; storeKiller(ply, a); break; }
  }
  return best;
}

/** Value of making action a in s with `depth` plies left (a is counted inside). */
export function actionValue(s: SimState, a: Action, depth: number, alpha: number, beta: number, ply: number): number {
  if (a.type === 'flip') {
    const cell = s.board[a.i];
    if (cell && !cell.faceUp && !cell.known) {
      const d = depth - (ply === 0 ? 1 : SEARCH.flipCost);
      let total = 0, count = 0;
      stats.chance++;
      for (const k in s.pool) {
        const n = s.pool[k];
        if (n <= 0) continue;
        stats.chanceKids++;
        count += n;
        total += n * search(simApply(s, a, k), d, -Infinity, Infinity, ply + 1);
      }
      return count ? total / count : evaluate(s, me);
    }
  }
  if ((a.type === 'move' || a.type === 'place') && s.turn === me) {
    const r = s.risk[a.type === 'move' ? a.to : a.i];
    if (r >= 1) return search(simApply(s, a, undefined, true), depth - 1, alpha, beta, ply + 1);
    if (r > 0) {
      return (1 - r) * search(simApply(s, a), depth - 1, -Infinity, Infinity, ply + 1) +
        r * search(simApply(s, a, undefined, true), depth - 1, -Infinity, Infinity, ply + 1);
    }
  }
  return search(simApply(s, a), depth - 1, alpha, beta, ply + 1);
}

/** Quiescence: the side to move may stop ("stand pat") or play out a capture. */
function quiesce(s: SimState, alpha: number, beta: number, qd: number, ply: number): number {
  if ((++nodes & 1023) === 0 && Date.now() > deadline) throw ABORT;
  if (s.result) return terminal(s, ply);
  stats.qnodes++;
  stats.evals++;
  const stand = evaluate(s, me);
  if (qd >= SEARCH.qsDepth || Math.abs(stand) >= WIN_VALUE / 4) return stand;
  const maximize = s.turn === me;
  if (maximize) {
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
  } else {
    if (stand <= alpha) return stand;
    if (stand < beta) beta = stand;
  }

  const b = s.board, R = s.rules, p = s.turn;
  const caps: { a: Action; o: number }[] = [];
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (!c || !c.faceUp || c.owner !== p) continue;
    const ts = attackTargets(b, i);
    for (let k = 0; k < ts.length; k++) {
      const T = b[ts[k]] as Piece;
      if (T.shield) continue;   // a reflected attack is not a capture
      const o = T.poison ? piecePoints(T, R) - piecePoints(c, R) : 10 * piecePoints(T, R) + W.power[T.value] - piecePoints(c, R) * 0.5;
      caps.push({ a: { type: 'attack', from: i, to: ts[k] }, o });
    }
  }
  if (caps.length === 0) return stand;
  caps.sort((x, y) => y.o - x.o);

  let best = stand;
  for (const { a } of caps) {
    const v = quiesce(simApply(s, a), alpha, beta, qd + 1, ply + 1);
    if (maximize) {
      if (v > best) best = v;
      if (best > alpha) alpha = best;
    } else {
      if (v < best) best = v;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }
  return best;
}

/** Scout value: how much is unknown in the 2×2 area. */
export function scoutInfo(s: SimState, i: number): number {
  let v = 0;
  for (const j of scoutArea(i)) {
    const c = s.board[j];
    if (c && !c.faceUp && !c.known) v += W.scoutCard;
    else if (c === null && s.risk[j] > 0 && s.risk[j] < 1) v += W.scoutMine * s.risk[j];
  }
  return v;
}
