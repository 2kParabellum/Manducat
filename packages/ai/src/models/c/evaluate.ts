// Model C — static position evaluation: the same as model B's (copied, so B stays frozen),
// with allocation-free line scans. Differences from model A:
//  - threats are resolved per target: a piece that cannot run away from an attack is worth much more
//    to the attacker than one that can step aside, and a second threat (a fork) counts too;
//  - a shield is a delay, not immunity: a shielded piece that cannot run is still lost one tempo later;
//  - a ready ability is worth more (using it costs a 15-turn cooldown), so it is not spent on nothing;
//  - the final countdown: the closer its end, the more only the score (and the tie rule) matters.
import { BIT, COL, NEIGHBORS, PLAYERS, RAYS, ROW, canBeat, cardOfKey, currentAbility, opponent, piecePoints } from '@manducat/core';
import type { Piece, Player, UnitValue } from '@manducat/core';
import type { SimState } from '../../belief';

export const W = {
  /** Combat value of a face-up card on the board. */
  power: { '1': 1.0, '2': 0.5, '3': 0.8, '5': 1.3, '8': 2.0, 'M': 2.5 } as Record<UnitValue, number>,
  handM: 3.5,         // M in hand: above an M on the board (free to place later, safe until then)
  tmThreat: 0.85,     // best capture available to the side to move
  otherThreat: 0.3,   // threat of the side not to move against a piece that can run away
  trapped: 0.8,       // ...against a piece that can neither run nor hit back
  fork: 0.5,          // ...the second threatened piece (only one can be saved per move)
  shieldTrapped: 0.45, // a shielded piece that cannot run: costs one extra tempo, then it is lost
  shieldFree: 0.08,   // a shielded piece that can run away
  approach: 0.25,     // move towards cards we can capture
  winRush: 12,        // how much more points are worth near victory
  stall: 0.35,        // penalty per quiet move in a row (root only)
  repeat: 1.5,        // penalty for repeating a position (root only)
  ability: 2.2,       // value of a ready ability (spending it means 15 turns without it)
  strikeReady: 0.5,   // ...the Avenger's ready strike: +3 points that should be taken, not saved
  mine: 1.2,          // own mine on the board
  mineAdj: 0.6,       // ...plus per enemy piece next to it
  scoutCard: 0.8,     // scout: per unknown card in the area
  scoutMine: 3,       // scout: per likely mine in the area
  bless: 0.8,         // blessed card (+3 strength for a few turns)
  concealed: 0.6,     // a face-down card whose identity is known (scouted or concealed): share of its combat value
  countdown: 10,      // final countdown: how much being ahead on points is worth at its very end
  safeEscape: 0,      // 1: a threatened piece gets away only to a cell no other enemy piece hits (0: any empty cell)
};

export const WIN_VALUE = 1e6;

function scoreValue(x: number, winScore: number): number {
  const r = Math.min(x, winScore) / winScore;
  return x + W.winRush * r * r * r;
}

// Scratch buffers (the evaluation is a hot function: no allocations per call)
const best = new Float64Array(36);       // best gain of the attacking side against each target cell
const bestTrapped = new Uint8Array(36);  // whether that target cannot escape the attack
const open = new Int32Array(36);         // face-up cells

function hasEmptyNeighbor(b: SimState['board'], i: number): boolean {
  const n = NEIGHBORS[i];
  for (let k = 0; k < n.length; k++) if (b[n[k]] === null) return true;
  return false;
}

/** Does an enemy piece hit T if T stands on cell e? (T came from cell t, which is empty then.) */
function covered(b: SimState['board'], e: number, t: number, T: Piece, enemy: Player): boolean {
  const rays = RAYS[e];
  for (let d = 0; d < 4; d++) {
    const ray = rays[d];
    for (let k = 0; k < ray.length; k++) {
      const j = ray[k];
      const X = b[j];
      if (X === null || j === t) continue;
      if (X.faceUp && X.owner === enemy && !X.stone && canBeat(X, T)) return true;
      break;
    }
  }
  return false;
}

/**
 * Can T at t, attacked by the piece at c, get away: step to an empty neighbor no other enemy piece hits,
 * or capture the attacker without being taken back? (An 8 between two enemy 8s has nowhere to go.)
 */
function canGetAway(b: SimState['board'], t: number, T: Piece, c: number, C: Piece): boolean {
  const enemy = C.owner!;
  if (canBeat(T, C) && !covered(b, c, t, T, enemy)) return true;
  const n = NEIGHBORS[t];
  for (let q = 0; q < n.length; q++) if (b[n[q]] === null && !covered(b, n[q], t, T, enemy)) return true;
  return false;
}

// Hot function: no closures, no extra allocations.
export function evaluate(s: SimState, me: Player): number {
  const opp = opponent(me);
  const b = s.board, R = s.rules;
  let v = scoreValue(s.scores[me], R.winScore) - scoreValue(s.scores[opp], R.winScore);
  v += W.handM * (s.hand[me] - s.hand[opp]);

  for (const p of PLAYERS) {
    const kind = currentAbility(s, p);
    if (kind) v += (p === me ? 1 : -1) * (kind === 'strike' ? W.strikeReady : W.ability) * (1 - s.cooldown[p] / R.abilityCooldown);
  }

  const tm = s.turn, other = opponent(tm);
  const tmSign = tm === me ? 1 : -1;
  let tmGain = 0;          // best capture of the side to move (points + removed combat value)
  let tmPts = 0;           // best capture of the side to move in pure points
  best.fill(0);
  bestTrapped.fill(0);

  let nOpen = 0;
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (!c) continue;
    if (!c.faceUp) {
      // A known face-down card: safe from attacks, but a flip is needed to bring it back into play
      if (c.known && c.known !== 'G') {
        const k = cardOfKey(c.known);
        v += (k.owner === me ? 1 : -1) * W.concealed * W.power[k.value as UnitValue];
      }
      continue;
    }
    open[nOpen++] = i;
    // A Kamikaze card is doomed: the opponent will score it (now or when it attacks), its threats are counted below
    v += (c.owner === me ? 1 : -1) * (c.kamikaze ? -piecePoints(c, R)
      : W.power[c.value] - 0.25 * (c.curse ?? 0) + (c.bless ? W.bless : 0));
    if (c.stone) continue;   // a stone card does not attack
    const rays = RAYS[i];
    for (let d = 0; d < 4; d++) {
      const ray = rays[d];
      let t = -1;
      for (let k = 0; k < ray.length; k++) {
        if (b[ray[k]] === null) continue;
        t = ray[k];
        break;
      }
      if (t < 0) continue;
      const T = b[t];
      if (!T || !T.faceUp || T.owner === c.owner || T.stone || !canBeat(c, T)) continue;
      if (T.kamikaze) continue;   // capturing a Kamikaze card changes nothing: its points go to the capturer anyway
      const full = piecePoints(T, R) + W.power[T.value];
      let g: number;
      if (c.owner === tm) {
        // The side to move captures right now
        if (T.shield) g = 0.3;
        else {
          g = full;
          if (T.poison && !c.kamikaze) g -= piecePoints(c, R) + W.power[c.value];
          else if (piecePoints(T, R) > tmPts) tmPts = piecePoints(T, R);
        }
        if (g > tmGain) tmGain = g;
        continue;
      }
      // The side not to move threatens T: can T get away (step aside or hit the attacker back)?
      const trapped = W.safeEscape ? !canGetAway(b, t, T, i, c) : !hasEmptyNeighbor(b, t) && !canBeat(T, c);
      if (T.shield) g = full * (trapped ? W.shieldTrapped : W.shieldFree);
      else if (T.poison && !c.kamikaze) g = full - piecePoints(c, R) - W.power[c.value];
      else g = full;
      if (g > best[t]) { best[t] = g; bestTrapped[t] = trapped ? 1 : 0; }
    }
  }

  if (s.scores[tm] + tmPts >= R.winScore) return tmSign * WIN_VALUE * 0.5;
  if (s.scores[tm] + R.gPoints >= R.winScore && s.pool.G > 0 && s.hidden > 0) {
    v += tmSign * (s.pool.G / s.hidden) * 40;
  }
  v += tmSign * W.tmThreat * tmGain;

  // Threats of the side not to move: the side to move can parry one of them
  let g1 = 0, g2 = 0, t1 = 0, t2 = 0, trappedRest = 0;
  for (let k = 0; k < nOpen; k++) {
    const t = open[k];
    const g = best[t];
    if (g <= 0) continue;
    if (g > g1) { if (g2 > 0 && t2) trappedRest += g2; g2 = g1; t2 = t1; g1 = g; t1 = bestTrapped[t]; }
    else if (g > g2) { if (g2 > 0 && t2) trappedRest += g2; g2 = g; t2 = bestTrapped[t]; }
    else if (bestTrapped[t]) trappedRest += g;
  }
  const otherVal = g1 * (t1 ? W.trapped : W.otherThreat) + g2 * (t2 ? W.trapped : W.fork) + 0.3 * W.trapped * trappedRest;
  v -= tmSign * otherVal;

  // Approach the cards we can capture
  for (let xi = 0; xi < nOpen; xi++) {
    const x = open[xi];
    const A = b[x] as Piece;
    const ar = ROW[x], ac = COL[x];
    const sign = A.owner === me ? 1 : -1;
    for (let yi = 0; yi < nOpen; yi++) {
      const y = open[yi];
      const B = b[y] as Piece;
      if (A.owner === B.owner || B.shield || B.poison || B.stone || B.kamikaze || A.stone || !canBeat(A, B)) continue;
      const br = ROW[y], bc = COL[y];
      const d = Math.abs(ar - br) + Math.abs(ac - bc);
      const aligned = ar === br || ac === bc ? 1 : 0.5;
      v += sign * W.approach * aligned * (piecePoints(B, R) + 1) / (4 * (1 + d));
    }
  }

  // Own mines are valuable, especially next to enemies
  for (let i = 0; i < b.length; i++) {
    if (!(s.mines[i] & BIT[me]) || b[i] !== null) continue;
    let adj = 0;
    for (const j of NEIGHBORS[i]) {
      const c = b[j];
      if (c && c.faceUp && c.owner === opp) adj++;
    }
    // A mine about to run out of time is worth less
    const left = s.mineTurns ? s.mineTurns[me][i] : 0;
    v += (W.mine + W.mineAdj * adj) * (left ? Math.min(1, left / 4) : 1);
  }

  // Final countdown: towards its end only being ahead matters (on a tie the last mover loses)
  if (s.countdown > 0) {
    const total = 2 * R.finalMoves;
    const u = 1 - s.countdown / total;
    const lastMover = s.countdown % 2 === 1 ? tm : other;
    const diff = s.scores[me] - s.scores[opp] + (lastMover === me ? -0.5 : 0.5);
    v += W.countdown * u * u * Math.tanh(diff / 2);
  }
  return v;
}
