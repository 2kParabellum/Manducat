// Which actions are possible in a position.
import { ABILITIES, currentAbility } from './abilities';
import { DIRS, NEIGHBORS, RAYS, idx, inside, rc } from './board';
import { canBeat } from './pieces';
import type { AbilityId, Action, Cell, GameCore, Player } from './types';

/**
 * Empty cells the card at i can move to: adjacent ones; a hasted card (Runner) — any empty cell
 * reachable along a free orthogonal path (mines on the way don't matter); a stone card — none.
 */
export function moveTargets(board: readonly Cell[], i: number): number[] {
  const me = board[i];
  if (me && me.faceUp) {
    if (me.stone) return [];
    if (me.haste) return reachable(board, i);
  }
  const [r, c] = rc(i);
  const res: number[] = [];
  for (const [dr, dc] of DIRS) {
    const nr = r + dr, nc = c + dc;
    if (inside(nr, nc) && board[idx(nr, nc)] === null) res.push(idx(nr, nc));
  }
  return res;
}

/** Empty cells reachable from i through empty cells (breadth-first). */
function reachable(board: readonly Cell[], i: number): number[] {
  const seen = new Set<number>([i]);
  const queue = [i];
  const res: number[] = [];
  for (let q = 0; q < queue.length; q++) {
    for (const j of NEIGHBORS[queue[q]]) {
      if (seen.has(j) || board[j] !== null) continue;
      seen.add(j);
      queue.push(j);
      res.push(j);
    }
  }
  return res;
}

/**
 * What the card at i can capture: the first card along a line (rook-like), face up, enemy, by strength.
 * Stone cards (Gargoyle) neither attack nor can be captured, but still block the line.
 */
export function attackTargets(board: readonly Cell[], i: number): number[] {
  const me = board[i];
  if (!me || !me.faceUp || me.stone) return [];
  const res: number[] = [];
  const rays = RAYS[i];
  for (let d = 0; d < 4; d++) {
    const ray = rays[d];
    for (let k = 0; k < ray.length; k++) {
      const target = board[ray[k]];
      if (target === null) continue;
      if (target.faceUp && target.owner !== me.owner && !target.stone && canBeat(me, target)) res.push(ray[k]);
      break;
    }
  }
  return res;
}

export function emptyCells(board: readonly Cell[]): number[] {
  const res: number[] = [];
  board.forEach((c, i) => { if (c === null) res.push(i); });
  return res;
}

export function abilityTargets(g: GameCore, p: Player): number[] {
  const kind = currentAbility(g, p);
  return kind ? ABILITIES[kind].targets(g, p) : [];
}

export const abilityReady = (g: GameCore, p: Player): boolean =>
  currentAbility(g, p) !== null && g.cooldown[p] === 0;

// ---------- Rule of Three Repeats ----------

/** How many own actions the Rule of Three Repeats looks at. */
export const REPEAT_WINDOW = 6;
/** Key of an action that is never part of a repeat (flip, place, ability). */
const NO_REPEAT = '-';

/** Key of an action for repeat detection: moves and attacks by their cells, everything else never repeats. */
export const repeatKey = (a: Action): string =>
  a.type === 'move' || a.type === 'attack' ? `${a.type}:${a.from}-${a.to}` : NO_REPEAT;

/**
 * Rule of Three Repeats: if a player's last 6 own actions are A, B, A, B, A, B,
 * returns the key of A — the action they may not make now. Otherwise null.
 */
export function repeatBanKey(g: GameCore, player: Player): string | null {
  const r = g.recent[player];
  const n = r.length;
  if (n < REPEAT_WINDOW) return null;
  const a = r[n - 6], b = r[n - 5];
  if (a === NO_REPEAT || b === NO_REPEAT || a === b) return null;
  for (let k = n - 4; k < n; k += 2) if (r[k] !== a || r[k + 1] !== b) return null;
  return a;
}

/**
 * The action banned for the player by the Rule of Three Repeats, if any.
 * The ban is lifted when it is the player's only possible action.
 */
export function bannedAction(g: GameCore, player: Player): Action | null {
  const key = repeatBanKey(g, player);
  if (!key) return null;
  const all = rawActions(g, player);
  const hit = all.find(a => repeatKey(a) === key);
  return hit && all.length > 1 ? hit : null;
}

/**
 * All possible actions of a player.
 * abilityFilter — which abilities to consider (the AI drops the "informational" ones deep in the search).
 */
export function listActions(g: GameCore, player: Player, abilityFilter?: (kind: AbilityId) => boolean): Action[] {
  const acts = rawActions(g, player, abilityFilter);
  const key = repeatBanKey(g, player);
  if (!key) return acts;
  const allowed = acts.filter(a => repeatKey(a) !== key);
  return allowed.length > 0 ? allowed : acts;
}

/** All actions ignoring the Rule of Three Repeats. */
function rawActions(g: GameCore, player: Player, abilityFilter?: (kind: AbilityId) => boolean): Action[] {
  const board = g.board;
  const acts: Action[] = [];
  let hasEmpty = false;
  for (let i = 0; i < board.length; i++) {
    const c = board[i];
    if (c === null) { hasEmpty = true; continue; }
    if (!c.faceUp) { acts.push({ type: 'flip', i }); continue; }
    if (c.owner !== player) continue;
    for (const t of attackTargets(board, i)) acts.push({ type: 'attack', from: i, to: t });
    for (const t of moveTargets(board, i)) acts.push({ type: 'move', from: i, to: t });
  }
  if (g.hand[player] > 0 && hasEmpty) {
    for (let i = 0; i < board.length; i++) if (board[i] === null) acts.push({ type: 'place', i });
  }
  const kind = currentAbility(g, player);
  if (kind && g.cooldown[player] === 0 && (!abilityFilter || abilityFilter(kind))) {
    const def = ABILITIES[kind];
    for (const i of def.targets(g, player)) {
      if (!def.partners) { acts.push({ type: 'ability', kind, i }); continue; }
      // Two-cell abilities: each unordered pair once, i < j
      for (const j of def.partners(g, player, i)) if (j > i) acts.push({ type: 'ability', kind, i, j });
    }
  }
  return acts;
}

const actionKey = (a: Action): string => JSON.stringify(a);

/** Validates an action before applying it (a server must validate everything a client sends). */
export function isLegalAction(g: GameCore, player: Player, a: Action): boolean {
  if (g.result || g.turn !== player) return false;
  const key = actionKey(a);
  return listActions(g, player).some(x => actionKey(x) === key);
}
