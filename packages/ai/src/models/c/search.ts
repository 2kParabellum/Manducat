// Model C — search: model B's iterative deepening alpha-beta over an expectimax tree, made faster:
//  - Star1 pruning through chance nodes: a flip (or a step onto a possible mine) is an average of outcomes,
//    and outside of near-win positions values are bounded, so after a few outcomes it is often clear
//    that the average can't beat the best move found so far (or is already too good) — the rest is skipped.
//    Children of chance nodes get real alpha-beta windows, so the quiescence search below them prunes too;
//  - flip outcomes grouped into classes: what matters right after a flip is whose card it is and who beats
//    whom with the cards that see the cell along a line; G, my M and the enemy's M (the cell empties and may
//    open a line) are classes of their own. One card per class is searched, the others get a static correction;
//  - a transposition table: positions reached by different move orders (flips commute) are searched once,
//    and the best move of the previous iteration is tried first;
//  - allocation-free hot paths (integer move codes, inline ray scans).
// Everything else is as in model B: quiescence plays out captures to depth 6, inner flips cost two plies,
// only "contact" flips plus two quiet representatives are searched inside the tree.
import { JESTER_ABILITIES, NEIGHBORS, POWER, RAYS, canBeat, listActions, opponent, piecePoints, scoutArea } from '@manducat/core';
import type { AbilityId, Action, Cell, Piece, Player } from '@manducat/core';
import { simApply } from '../../belief';
import type { SimState } from '../../belief';
import { W, WIN_VALUE, evaluate } from './evaluate';

/** Abilities that make sense deep in the search (scout, mines, swaps, summons, concealing and runs — many targets —
 *  and escapes — simulated only roughly — only at the root). */
export const tacticalAbility = (kind: AbilityId): boolean =>
  kind !== 'scout' && kind !== 'mine' && kind !== 'swap' && kind !== 'summon' && kind !== 'conceal' && kind !== 'haste' &&
  kind !== 'escape';

/** Hard time limit: when exceeded, the search is aborted by throwing ABORT. */
export const ABORT = Symbol('abort');
let deadline = Infinity;
let nodes = 0;
export function setDeadline(ms: number): void { deadline = ms; }
export function nodeCount(): number { return nodes; }

/** Search statistics of the last search (debugging, optimization work). */
export const stats = { inner: 0, qnodes: 0, evals: 0, chance: 0, chanceKids: 0, cutoffs: 0, starCuts: 0, probes: 0, probeCuts: 0, ttHits: 0,
  /** Quiescence nodes by capture depth (0 — the horizon position itself) and captures generated there. */
  qd: [0, 0, 0, 0, 0, 0, 0, 0], qCaps: 0 };
const resetStats = (): void => {
  stats.inner = stats.qnodes = stats.evals = stats.chance = stats.chanceKids = stats.cutoffs = stats.starCuts = stats.probes = stats.probeCuts = stats.ttHits = stats.qCaps = 0;
  stats.qd.fill(0);
};

/** Search parameters (mutable for tuning experiments: `npm run sim -- --tune c.classes=0`). Switches are 0/1. */
export const SEARCH = {
  /** Depth cost of a flip inside the tree. */
  flipCost: 2,
  /** Quiet (contact-free) flips searched inside the tree. */
  quietFlips: 2,
  /** Quiescence search depth (captures only). */
  qsDepth: 6,
  /** Group flip outcomes into classes. */
  classes: 1,
  /** Assume a global bound of non-terminal values in chance nodes (sound bounds at the horizon are always used). */
  star: 0,
  /** Bound of non-terminal values assumed by Star1. */
  bound: 150,
  /** No Star1 pruning when a side is this close to the winning score (wins break the bound). */
  nearWin: 16,
  /** Transposition table. */
  tt: 1,
  /** Star2 probing of chance node children inside the tree. */
  probe: 1,
  /** Experiment: flips are searched only at plies below this (2 = my flip and the opponent's reply). */
  flipPlies: 99,
  /** Class corrections by a full static evaluation of every card (1) or by the card value formula (0). */
  exactCorr: 0,
  /**
   * Quiescence plies (from its start) where the side to move may also make a quiet threat: a step that lets
   * a cheaper piece hit a more valuable one (a 1 stepping next to an 8). The reply is searched with captures,
   * so a piece that has walked into a trap is seen even when the trap closes past the horizon.
   */
  qThreats: 1,
  /** At most this many threat moves per quiescence node (the most valuable targets first). */
  qThreatMax: 4,
  /**
   * Root check of sacrifices (Hard only): when the chosen move walks a piece into a capture (a move, a placed M,
   * a jump or a swap), the `sacMoves` best moves and the best one that gives nothing away are searched again
   * `sacPlies` deeper, within `sacTime` budgets more. A piece given away with tempo can push a loss past the
   * horizon (the horizon effect).
   */
  sacCheck: 1,
  sacMoves: 3,
  sacPlies: 1,
  sacTime: 1,
};
const MAX_PLY = 64;

let me: Player = 'blue';

// ---------- move codes ----------

/** An action as an integer (killers, transposition table). */
export function actCode(a: Action): number {
  switch (a.type) {
    case 'flip': return 0x10000 + a.i;
    case 'move': return 0x20000 + (a.from << 8) + a.to;
    case 'attack': return 0x30000 + (a.from << 8) + a.to;
    case 'place': return 0x40000 + a.i;
    case 'ability': return 0x50000 + ((a.i + 1) << 8) + (a.j !== undefined ? a.j + 1 : 0);
  }
}

const killers = new Int32Array(MAX_PLY * 2);

function storeKiller(ply: number, a: Action): void {
  if (a.type === 'attack' || ply >= MAX_PLY) return;
  const code = actCode(a);
  if (killers[2 * ply] !== code) { killers[2 * ply + 1] = killers[2 * ply]; killers[2 * ply] = code; }
}

// ---------- transposition table ----------

const TT_BITS = 19;
const TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;
const ttCheck = new Int32Array(TT_SIZE);
const ttGen = new Uint8Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE);
const ttFlag = new Uint8Array(TT_SIZE);
const ttVal = new Float64Array(TT_SIZE);
const ttMove = new Int32Array(TT_SIZE);
const EXACT = 0, LOWER = 1, UPPER = 2;
let gen = 0;

const KEY_CODE = new Map<string, number>();
let h1 = 0, h2 = 0;

function mix(x: number): void {
  h1 = Math.imul(h1 ^ x, 0x01000193);
  h2 = Math.imul(h2 ^ x, 0x5bd1e995);
  h2 ^= h2 >>> 15;
}

const VALUE_CODE: Record<string, number> = { '1': 1, '2': 2, '3': 3, '5': 4, '8': 5, M: 6 };
const JESTER_CODE: Record<string, number> = Object.fromEntries(JESTER_ABILITIES.map((k, n) => [k, n + 1]));

function cellCode(c: Cell): number {
  if (c === null) return 0;
  if (!c.faceUp) {
    let k = 1;
    if (c.known) {
      const kk = KEY_CODE.get(c.known);
      if (kk === undefined) { k = 2 + KEY_CODE.size; KEY_CODE.set(c.known, k); } else k = kk;
    }
    const e = c.effects;
    if (!e) return k;
    // Effects kept by a concealed card (Gravedigger)
    return k | (Math.min(e.curseTurns ?? 0, 7) << 6) | (Math.min(e.bless ?? 0, 7) << 9) | (Math.min(e.poison ?? 0, 7) << 12) |
      (Math.min(e.shield ?? 0, 7) << 15) | (Math.min(e.kamikaze ?? 0, 3) << 18);
  }
  return (1 << 22) | (c.owner === 'blue' ? 1 : 0) | (VALUE_CODE[c.value] << 1) | ((c.curse ?? 0) << 4) |
    (Math.min(c.curseTurns ?? 0, 7) << 5) | (Math.min(c.poison ?? 0, 7) << 8) | (Math.min(c.shield ?? 0, 7) << 11) |
    (Math.min(c.stone ?? 0, 7) << 17) | (c.summoned ? 1 << 20 : 0) | (c.stoneBy === 'blue' ? 1 << 21 : 0) |
    (Math.min(c.bless ?? 0, 7) << 23) | (Math.min(c.kamikaze ?? 0, 3) << 26);
}

/** Hash of everything the search result depends on (sets h1, h2). */
function hashState(s: SimState): void {
  h1 = 0x811c9dc5 ^ (s.turn === 'blue' ? 1 : 2);
  h2 = 0x9e3779b9;
  const b = s.board;
  for (let i = 0; i < b.length; i++) mix((i << 24) ^ cellCode(b[i]));
  mix(s.scores.blue << 8 | s.scores.red);
  mix(s.hand.blue << 4 | s.hand.red | (s.cooldown.blue << 8) | (s.cooldown.red << 16));
  mix(s.quiet.blue << 8 | s.quiet.red | (s.countdown << 16));
  if (s.jester) mix(0x6a000000 | (JESTER_CODE[s.jester.blue ?? ''] ?? 0) << 5 | (JESTER_CODE[s.jester.red ?? ''] ?? 0));
  const m = s.mines;
  const mt = s.mineTurns;
  for (let i = 0; i < m.length; i++) {
    if (m[i]) mix(0x7f000000 | (i << 4) | m[i] | (mt ? (mt.blue[i] << 8) | (mt.red[i] << 14) : 0));
  }
}

export function beginSearch(player: Player): void {
  me = player;
  nodes = 0;
  resetStats();
  killers.fill(0);
  gen = (gen + 1) & 255;
  if (gen === 0) { ttGen.fill(0); gen = 1; }
}

// ---------- ordering ----------

function terminal(s: SimState, ply: number): number {
  const r = s.result!;
  // A quicker win (and a later loss) is better
  return r.winner === me ? WIN_VALUE + s.scores[me] - ply : -WIN_VALUE - s.scores[opponent(me)] + ply;
}

/** Ordering score: the table's move, captures (valuable victim, cheap attacker), killers, then the rest. */
function orderScore(s: SimState, a: Action, ply: number, hashMove: number): number {
  const code = actCode(a);
  if (code === hashMove) return 1000;
  const b = s.board, R = s.rules;
  if (a.type === 'attack') {
    const T = b[a.to] as Piece, A = b[a.from] as Piece;
    if (T.shield) return 5;
    if (T.poison) return 1;
    return 100 + 10 * piecePoints(T, R) + W.power[T.value] - piecePoints(A, R) * 0.5;
  }
  if (ply < MAX_PLY) {
    if (code === killers[2 * ply]) return 90;
    if (code === killers[2 * ply + 1]) return 80;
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
function innerMoves(s: SimState, acts: Action[], ply: number, hashMove: number): Action[] {
  const out: { a: Action; o: number }[] = [];
  let quiet = 0;
  for (const a of acts) {
    if (a.type === 'flip') {
      const c = s.board[a.i];
      if (c && !c.faceUp && !c.known && !contactFlip(s, a.i) && actCode(a) !== hashMove) {
        if (quiet >= SEARCH.quietFlips) continue;
        quiet++;
      }
    }
    out.push({ a, o: orderScore(s, a, ply, hashMove) });
  }
  out.sort((x, y) => y.o - x.o);
  return out.map(x => x.a);
}

// ---------- search ----------

/** Alpha-beta value of a position (from `me`'s point of view). */
export function search(s: SimState, depth: number, alpha: number, beta: number, ply: number): number {
  if ((++nodes & 1023) === 0 && Date.now() > deadline) throw ABORT;
  if (s.result) return terminal(s, ply);
  if (depth <= 0) return quiesce(s, alpha, beta, 0, ply);
  stats.inner++;

  // Transposition table
  let idx = -1, check = 0, hashMove = 0;
  if (SEARCH.tt) {
    hashState(s);
    idx = h1 & TT_MASK;
    check = h2;
    if (ttGen[idx] === gen && ttCheck[idx] === check) {
      hashMove = ttMove[idx];
      if (ttDepth[idx] >= depth) {
        const v = ttVal[idx], f = ttFlag[idx];
        if (f === EXACT || (f === LOWER && v >= beta) || (f === UPPER && v <= alpha)) { stats.ttHits++; return v; }
      }
    }
  }

  let acts = listActions(s, s.turn, tacticalAbility);
  if (acts.length === 0) return s.turn === me ? -WIN_VALUE + ply : WIN_VALUE - ply;   // no moves = loss
  // Experiment: no flips this deep — the side to move may still "flip somewhere" (stand pat on the static value)
  let standPat = NaN;
  if (ply >= SEARCH.flipPlies) {
    const noFlips = acts.filter(a => a.type !== 'flip');
    if (noFlips.length < acts.length) {
      standPat = evaluate(s, me);
      stats.evals++;
      if (noFlips.length === 0) return standPat;
      acts = noFlips;
    }
  }
  const maximize = s.turn === me;
  const list = innerMoves(s, acts, ply, hashMove);
  const alpha0 = alpha, beta0 = beta;

  let best = maximize ? -Infinity : Infinity;
  let bestMove = 0;
  if (!Number.isNaN(standPat)) {
    best = standPat;
    if (maximize) { if (best > alpha) alpha = best; } else if (best < beta) beta = best;
  }
  for (const a of list) {
    if (alpha >= beta) break;
    const v = actionValue(s, a, depth, alpha, beta, ply);
    if (maximize ? v > best : v < best) { best = v; bestMove = actCode(a); }
    if (maximize) { if (best > alpha) alpha = best; } else if (best < beta) beta = best;
    if (alpha >= beta) { stats.cutoffs++; storeKiller(ply, a); break; }
  }

  if (idx >= 0 && (ttGen[idx] !== gen || ttDepth[idx] <= depth)) {
    ttGen[idx] = gen;
    ttCheck[idx] = check;
    ttDepth[idx] = depth;
    ttVal[idx] = best;
    ttMove[idx] = bestMove;
    ttFlag[idx] = best <= alpha0 ? UPPER : best >= beta0 ? LOWER : EXACT;
  }
  return best;
}

/** Bounds of values assumed by Star1 (none near a win: a win is worth far more than the bound). */
function starBounds(s: SimState): number {
  if (!SEARCH.star) return NO_BOUND;   // (with star=0 the static bounds at the horizon still apply)
  const near = s.rules.winScore - SEARCH.nearWin;
  return s.scores.blue >= near || s.scores.red >= near ? NO_BOUND : SEARCH.bound;
}
/** "No bound": bigger than any value, but finite so that the bound arithmetic stays finite. */
const NO_BOUND = 1e8;

/**
 * Star1/Star2: value of a chance node with outcomes (probability p[k], child state st[k], correction corr[k]
 * added to the child's value, bounds lo[k] ≤ child value ≤ hi[k]) searched `depth` deep.
 * Children get windows that keep the average inside (alpha, beta); as soon as the average is surely outside
 * (the outcomes not searched yet taken at their bounds), the remaining outcomes are skipped.
 */
function chance(p: number[], st: SimState[], corr: number[], lo: number[], hi: number[], stat: number[], n: number,
  depth: number, alpha: number, beta: number, ply: number): number {
  // Bounds of the whole average before searching anything
  let restHi = 0, restLo = 0;
  for (let k = 0; k < n; k++) { restHi += p[k] * (hi[k] + corr[k]); restLo += p[k] * (lo[k] + corr[k]); }
  if (restHi <= alpha) { stats.starCuts++; return restHi; }
  if (restLo >= beta) { stats.starCuts++; return restLo; }

  // Star2 probing (children inside the tree): one move of a child bounds it — from below if the child is my
  // move (I can at least play that move), from above if it is the opponent's. Often that alone decides.
  if (depth >= 1 && SEARCH.probe) {
    for (let k = 0; k < n; k++) {
      if (lo[k] === hi[k]) continue;
      const pk = p[k], c = st[k];
      if (c.turn === me) {
        // Lower bound needed for "the average is ≥ beta": the child must reach Bk
        const Bk = (beta - (restLo - pk * (lo[k] + corr[k]))) / pk - corr[k];
        if (!(Bk < hi[k]) || !(Bk > lo[k])) continue;
        const r = probeMove(c, depth, lo[k], Bk, ply);
        if (r > lo[k]) {
          restLo += pk * (r - lo[k]);
          lo[k] = r;
          if (restLo >= beta) { stats.probeCuts++; return restLo; }
        }
      } else {
        const Ak = (alpha - (restHi - pk * (hi[k] + corr[k]))) / pk - corr[k];
        if (!(Ak > lo[k]) || !(Ak < hi[k])) continue;
        const r = probeMove(c, depth, Ak, hi[k], ply);
        if (r < hi[k]) {
          restHi -= pk * (hi[k] - r);
          hi[k] = r;
          if (restHi <= alpha) { stats.probeCuts++; return restHi; }
        }
      }
    }
  }
  let sum = 0;
  for (let k = 0; k < n; k++) {
    const pk = p[k];
    restHi -= pk * (hi[k] + corr[k]);
    restLo -= pk * (lo[k] + corr[k]);
    const last = k === n - 1;
    const rh = last ? 0 : restHi, rl = last ? 0 : restLo;
    let A = (alpha - sum - rh) / pk - corr[k];
    let B = (beta - sum - rl) / pk - corr[k];
    if (Number.isNaN(A)) A = -Infinity;
    if (Number.isNaN(B)) B = Infinity;
    stats.chanceKids++;
    let v: number;
    if (lo[k] === hi[k]) v = lo[k];          // exact (terminal)
    else if (A >= hi[k]) v = hi[k];          // can't reach the window: fails low without a search
    else if (B <= lo[k]) v = lo[k];          // …fails high
    else {
      const wa = Math.max(A, lo[k] - 1e-9), wb = Math.min(B, hi[k] + 1e-9);
      // At the horizon the child's static evaluation is already known: hand it to the quiescence search
      v = depth <= 0 && !st[k].result ? quiesce(st[k], wa, wb, 0, ply + 1, stat[k]) : search(st[k], depth, wa, wb, ply + 1);
    }
    sum += pk * (v + corr[k]);
    if (!last && v <= A) { stats.starCuts++; return sum + rh; }   // the average is surely ≤ alpha
    if (!last && v >= B) { stats.starCuts++; return sum + rl; }   // …surely ≥ beta
  }
  return sum;
}

/**
 * Star2 probe: the value of the best-ordered move of child c (searched `depth` deep, window (alpha, beta),
 * fail-soft). It bounds c from one side: c is my move → c ≥ value; the opponent's → c ≤ value.
 * Returns NaN if c has no moves.
 */
function probeMove(c: SimState, depth: number, alpha: number, beta: number, ply: number): number {
  if (c.result) return terminal(c, ply + 1);
  let hashMove = 0;
  if (SEARCH.tt) {
    hashState(c);
    const idx = h1 & TT_MASK;
    if (ttGen[idx] === gen && ttCheck[idx] === h2) hashMove = ttMove[idx];
  }
  const acts = listActions(c, c.turn, tacticalAbility);
  if (acts.length === 0) return NaN;
  stats.probes++;
  const first = innerMoves(c, acts, ply + 1, hashMove)[0];
  return actionValue(c, first, depth, alpha, beta, ply + 1);
}

/**
 * Bounds of a chance node's child value without searching it. At the horizon (quiescence) the side to move
 * may always "stand pat", so the static evaluation bounds the value from one side: from below if it is my
 * move, from above if it is the opponent's. Deeper children only get the global bound U.
 */
function childBounds(c: SimState, depth: number, ply: number, U: number, stat: number, out: number[]): void {
  if (c.result) { out[0] = out[1] = terminal(c, ply + 1); return; }
  out[0] = -U; out[1] = U;
  if (depth <= 0 && Math.abs(stat) < WIN_VALUE / 4) {
    if (c.turn === me) out[0] = stat; else out[1] = stat;
  }
}
const bnd = [0, 0];

// Scratch for flip outcomes (per ply, to avoid allocations)
interface FlipScratch { p: number[]; st: SimState[]; corr: number[]; sig: number[]; rep: number[]; n: number[]; keys: string[] }
const scratch: FlipScratch[] = Array.from({ length: MAX_PLY }, () => ({ p: [], st: [], corr: [], sig: [], rep: [], n: [], keys: [] }));
const contacts: Piece[] = [];

/** Class of a flip outcome: whose card it is and who beats whom with the cards that see the cell. */
function outcomeClass(key: string, owner: Player | null, value: string, nContacts: number): number {
  if (key === 'G') return -1;
  if (value === 'M') return owner === 'blue' ? -2 : -3;    // the cell empties, the M goes to its owner's hand
  const piece: Piece = { faceUp: true, owner: owner!, value: value as Piece['value'] };
  let sig = owner === 'blue' ? 1 : 0;
  for (let k = 0; k < nContacts; k++) {
    const c = contacts[k];
    if (c.owner === owner || c.stone) continue;
    if (canBeat(piece, c)) sig |= 1 << (2 * k + 1);
    if (canBeat(c, piece)) sig |= 1 << (2 * k + 2);
  }
  return sig;
}

/** Signature bits "a card that sees the cell beats the revealed card" (see outcomeClass). */
const CAPTURABLE_BITS = (1 << 2) | (1 << 4) | (1 << 6) | (1 << 8);

/**
 * How much better (for me) revealing card `key` is than revealing `rep` of the same class: they have the same
 * owner and the same "who beats whom" with the cards around, so they differ in combat value and, if the card
 * can be captured at once, in what the capture is worth. Approximates the difference of static evaluations.
 */
function cardDelta(key: string, rep: string, sig: number, childTurn: Player): number {
  const owner: Player = key.startsWith('blue') ? 'blue' : 'red';
  const vk = key.slice(owner === 'blue' ? 4 : 3) as Exclude<Piece['value'], 'M'>;
  const vr = rep.slice(owner === 'blue' ? 4 : 3) as Exclude<Piece['value'], 'M'>;
  const sign = owner === me ? 1 : -1;
  const dPow = W.power[vk] - W.power[vr];
  if (!(sig & CAPTURABLE_BITS)) return sign * dPow;
  const w = childTurn !== owner ? W.tmThreat : W.otherThreat;   // the capturer is to move → it will take it
  return sign * dPow - sign * w * (POWER[vk] - POWER[vr] + dPow);
}

/** Value of flipping the unknown card at cell i: the average over the card pool (by classes). */
function flipValue(s: SimState, a: Action & { type: 'flip' }, depth: number, alpha: number, beta: number, ply: number): number {
  const d = depth - (ply === 0 ? 1 : SEARCH.flipCost);
  stats.chance++;
  const sc = scratch[Math.min(ply, MAX_PLY - 1)];
  sc.keys.length = 0; sc.n.length = 0; sc.sig.length = 0;

  // The cards that will see the revealed card: the first face-up card along each line
  let nContacts = 0;
  if (SEARCH.classes) {
    const rays = RAYS[a.i];
    for (let r = 0; r < 4; r++) {
      const ray = rays[r];
      for (let k = 0; k < ray.length; k++) {
        const c = s.board[ray[k]];
        if (c === null) continue;
        if (c.faceUp) contacts[nContacts++] = c;
        break;
      }
    }
  }

  let total = 0;
  for (const key in s.pool) {
    const cnt = s.pool[key];
    if (cnt <= 0) continue;
    total += cnt;
    sc.keys.push(key);
    sc.n.push(cnt);
    if (SEARCH.classes) {
      const owner = key === 'G' ? null : key.startsWith('blue') ? 'blue' : 'red';
      const value = key === 'G' ? 'G' : key.slice(owner === 'blue' ? 4 : 3);
      sc.sig.push(outcomeClass(key, owner, value, nContacts));
    } else sc.sig.push(sc.keys.length);   // every card its own class
  }
  if (total === 0) return evaluate(s, me);

  // Classes: the most frequent card represents its class; the others get a correction for their value
  const p: number[] = [], st: SimState[] = [], corr: number[] = [], lo: number[] = [], hi: number[] = [];
  const m = sc.keys.length;
  const done = new Uint8Array(m);
  const U = starBounds(s);
  const order: { p: number; st: SimState; corr: number; lo: number; hi: number; stat: number }[] = [];
  for (let x = 0; x < m; x++) {
    if (done[x]) continue;
    let rep = x;
    let classN = 0;
    for (let y = x; y < m; y++) {
      if (sc.sig[y] !== sc.sig[x]) continue;
      classN += sc.n[y];
      if (sc.n[y] > sc.n[rep]) rep = y;
    }
    const repState = simApply(s, a, sc.keys[rep]);
    const repStatic = evaluate(repState, me);
    stats.evals++;
    let c = 0;
    let members = 0;
    for (let y = x; y < m; y++) {
      if (sc.sig[y] !== sc.sig[x]) continue;
      done[y] = 1;
      members++;
      if (y === rep) continue;
      // The other cards of the class differ from the representative only in their value
      if (SEARCH.exactCorr) { c += sc.n[y] * (evaluate(simApply(s, a, sc.keys[y]), me) - repStatic); stats.evals++; }
      else c += sc.n[y] * cardDelta(sc.keys[y], sc.keys[rep], sc.sig[x], repState.turn);
    }
    if (members > 1) c /= classN;
    childBounds(repState, d, ply, U, repStatic, bnd);
    order.push({ p: classN / total, st: repState, corr: c, lo: bnd[0], hi: bnd[1], stat: repStatic });
  }
  order.sort((u, v) => v.p - u.p);
  const stat: number[] = [];
  for (const o of order) { p.push(o.p); st.push(o.st); corr.push(o.corr); lo.push(o.lo); hi.push(o.hi); stat.push(o.stat); }
  return chance(p, st, corr, lo, hi, stat, order.length, d, alpha, beta, ply);
}

/** Value of making action a in s with `depth` plies left (a is counted inside). */
export function actionValue(s: SimState, a: Action, depth: number, alpha: number, beta: number, ply: number): number {
  if (a.type === 'flip') {
    const cell = s.board[a.i];
    if (cell && !cell.faceUp && !cell.known) return flipValue(s, a, depth, alpha, beta, ply);
  }
  const enters = a.type === 'move' ? a.to : a.type === 'place' ? a.i : a.type === 'ability' && (a.kind === 'haste' || (a.kind === 'jump' && s.board[a.j!] === null)) ? a.j! : -1;
  if (enters >= 0 && s.turn === me) {
    const r = s.risk[enters];
    if (r >= 1) return search(simApply(s, a, undefined, true), depth - 1, alpha, beta, ply + 1);
    if (r > 0) {
      // A possible enemy mine: a chance node of two outcomes
      const U = starBounds(s);
      const safe = simApply(s, a), boom = simApply(s, a, undefined, true);
      const lo = [-U, -U], hi = [U, U], stat = [NaN, NaN];
      if (depth - 1 <= 0) {
        stat[0] = evaluate(safe, me); stat[1] = evaluate(boom, me);
        childBounds(safe, depth - 1, ply, U, stat[0], bnd); lo[0] = bnd[0]; hi[0] = bnd[1];
        childBounds(boom, depth - 1, ply, U, stat[1], bnd); lo[1] = bnd[0]; hi[1] = bnd[1];
      }
      return chance([1 - r, r], [safe, boom], [0, 0], lo, hi, stat, 2, depth - 1, alpha, beta, ply);
    }
  }
  return search(simApply(s, a), depth - 1, alpha, beta, ply + 1);
}

// ---------- quiescence ----------

const capFrom: number[][] = Array.from({ length: MAX_PLY + 8 }, () => []);
const capTo: number[][] = Array.from({ length: MAX_PLY + 8 }, () => []);
const capOrd: number[][] = Array.from({ length: MAX_PLY + 8 }, () => []);
const capIdx: number[][] = Array.from({ length: MAX_PLY + 8 }, () => []);

/** Quiescence: the side to move may stop ("stand pat") or play out a capture. */
function quiesce(s: SimState, alpha: number, beta: number, qd: number, ply: number, standHint = NaN): number {
  if ((++nodes & 1023) === 0 && Date.now() > deadline) throw ABORT;
  if (s.result) return terminal(s, ply);
  stats.qnodes++;
  stats.qd[Math.min(qd, 7)]++;
  let stand = standHint;
  if (Number.isNaN(stand)) { stand = evaluate(s, me); stats.evals++; }
  if (qd >= SEARCH.qsDepth || Math.abs(stand) >= WIN_VALUE / 4) return stand;
  const maximize = s.turn === me;
  if (maximize) {
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
  } else {
    if (stand <= alpha) return stand;
    if (stand < beta) beta = stand;
  }

  // Captures of the side to move (inline ray scan, no allocations)
  const L = Math.min(ply, MAX_PLY + 7);
  const from = capFrom[L], to = capTo[L], ord = capOrd[L], ix = capIdx[L];
  from.length = 0; to.length = 0; ord.length = 0; ix.length = 0;
  const b = s.board, R = s.rules, p = s.turn;
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (!c || !c.faceUp || c.owner !== p || c.stone) continue;
    const rays = RAYS[i];
    for (let d = 0; d < 4; d++) {
      const ray = rays[d];
      for (let k = 0; k < ray.length; k++) {
        const T = b[ray[k]];
        if (T === null) continue;
        if (T.faceUp && T.owner !== p && !T.stone && !T.shield && canBeat(c, T)) {
          from.push(i); to.push(ray[k]);
          ord.push(T.poison ? piecePoints(T, R) - piecePoints(c, R) : 10 * piecePoints(T, R) + W.power[T.value] - piecePoints(c, R) * 0.5);
          ix.push(ix.length);
        }
        break;
      }
    }
  }
  const nCaps = ix.length;
  // Quiet threats (only in the first quiescence plies): after the captures, in the same lists
  if (qd < SEARCH.qThreats) {
    for (let i = 0; i < b.length; i++) {
      const c = b[i];
      if (!c || !c.faceUp || c.owner !== p || c.stone) continue;
      const pc = piecePoints(c, R);
      const nb = NEIGHBORS[i];
      for (let q = 0; q < nb.length; q++) {
        const e = nb[q];
        if (b[e] !== null || (p === me && s.risk[e] > 0)) continue;
        const rays = RAYS[e];
        let gain = 0;
        for (let d = 0; d < 4; d++) {
          const ray = rays[d];
          for (let k = 0; k < ray.length; k++) {
            const j = ray[k];
            const T = b[j];
            if (T === null || j === i) continue;
            if (T.faceUp && T.owner !== p && !T.stone && !T.shield && !T.poison && canBeat(c, T) &&
                piecePoints(T, R) > pc && !hits(b, i, j)) gain = Math.max(gain, piecePoints(T, R));
            break;
          }
        }
        if (gain > 0) { from.push(i); to.push(e); ord.push(-1000 + gain); ix.push(ix.length); }
      }
    }
  }
  if (ix.length === 0) return stand;
  stats.qCaps += nCaps;
  ix.sort((x, y) => ord[y] - ord[x]);

  let best = stand, threats = 0;
  for (let q = 0; q < ix.length; q++) {
    const k = ix[q];
    const quiet = k >= nCaps;
    if (quiet && ++threats > SEARCH.qThreatMax) break;
    const v = quiesce(simApply(s, { type: quiet ? 'move' : 'attack', from: from[k], to: to[k] }), alpha, beta, qd + 1, ply + 1);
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

/** Does the piece at i already hit cell j along a free line? */
function hits(b: readonly Cell[], i: number, j: number): boolean {
  const rays = RAYS[i];
  for (let d = 0; d < 4; d++) {
    const ray = rays[d];
    for (let k = 0; k < ray.length; k++) {
      if (ray[k] === j) return true;
      if (b[ray[k]] !== null) break;
    }
  }
  return false;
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
