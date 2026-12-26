// Model C — iterative deepening: search depth 1, 2, 3… until the time budget runs out,
// each iteration starts with the best moves of the previous one (that makes alpha-beta cut more).
import { attackTargets, listActions, opponent } from '@manducat/core';
import type { Action, Cell, MoveThought, Player, PlayerView } from '@manducat/core';
import type { Bot, BotOptions, Difficulty } from '../../bot';
import { makeBelief, simApply } from '../../belief';
import type { SimState } from '../../belief';
import { Knowledge, positionKey } from '../../knowledge';
import { W, WIN_VALUE } from './evaluate';
import { ABORT, SEARCH, actionValue, beginSearch, nodeCount, scoutInfo, setDeadline } from './search';

interface DifficultyConfig {
  /** Deepest iteration. */
  maxDepth: number;
  /** Thinking time, ms (the search stops early when the next iteration will not fit). */
  budgetMs: number;
  /** Random noise added to move values (weaker play). */
  noise: number;
  /** Check a chosen move that gives a piece away one ply deeper (SEARCH.sacCheck). */
  sacCheck: boolean;
}

export const DIFFICULTY_C: Readonly<Record<Difficulty, DifficultyConfig>> = {
  easy: { maxDepth: 1, budgetMs: 200, noise: 5, sacCheck: false },
  normal: { maxDepth: 2, budgetMs: 500, noise: 0.3, sacCheck: false },
  hard: { maxDepth: 30, budgetMs: 2000, noise: 0, sacCheck: true },
};

/** Last search statistics (for debugging and tests). */
export const lastSearch = {
  depth: 0, nodes: 0, ms: 0, value: 0, top: [] as { a: Action; v: number }[],
  /** Root check of sacrifices: 0 not needed, 1 the move stood, 2 the move changed, 3 no time to finish. */
  sac: 0,
};

export function createBotC(player: Player, difficulty: Difficulty, opts: BotOptions = {}): Bot {
  const knowledge = new Knowledge(player);
  const random = opts.random ?? Math.random;
  const cfg = { ...DIFFICULTY_C[difficulty] };
  if (opts.budgetMs !== undefined) cfg.budgetMs = opts.budgetMs;
  if (opts.depth !== undefined) { cfg.maxDepth = opts.depth; cfg.budgetMs = Infinity; }
  let lastMove: { from: number; to: number } | null = null;
  let thought: MoveThought | null = null;

  return {
    player,
    difficulty,
    model: 'c',
    observe(view, events) {
      knowledge.observe(view, events);
    },
    chooseAction(view) {
      lastSearch.top = [];
      const a = choose(view, knowledge, cfg, random, lastMove);
      lastMove = a.type === 'move' ? { from: a.from, to: a.to } : null;
      thought = lastSearch.top.length === 0 ? { model: 'c', forced: true } : {
        model: 'c', depth: lastSearch.depth, nodes: lastSearch.nodes, ms: lastSearch.ms,
        value: Math.round(lastSearch.value * 100) / 100, top: lastSearch.top.slice(),
      };
      return a;
    },
    lastThought: () => thought,
  };
}

interface Root { a: Action; adj: number; v: number }

/** How far below the best a refuted (failed low) root move is put. */
const FAIL_LOW_GAP = 1e-3;

/** Root-only corrections: information value of scouting, anti-shuffling, stalling. */
function rootAdjust(s: SimState, view: PlayerView, k: Knowledge, a: Action, lastMove: { from: number; to: number } | null): number {
  const me = k.me;
  let adj = 0;
  if (a.type === 'ability' && a.kind === 'scout') adj += scoutInfo(s, a.i);
  if (a.type === 'move') {
    if (lastMove && a.from === lastMove.to && a.to === lastMove.from) adj -= 0.5;   // don't shuffle back and forth
    adj -= W.repeat * (k.positions.get(positionKey(simApply(s, a))) ?? 0);           // position repetition
    // Stalling: quiet moves bring the final countdown closer; fine when ahead, bad when behind
    if (view.countdown === 0) {
      const lead = view.scores[me] - view.scores[me === 'blue' ? 'red' : 'blue'];
      adj -= W.stall * view.quiet[me] * (lead > 0 ? 0.3 : 1);
    }
  }
  return adj;
}

function choose(
  view: PlayerView, k: Knowledge, cfg: DifficultyConfig, random: () => number,
  lastMove: { from: number; to: number } | null,
): Action {
  const s = makeBelief(view, k);
  const me = k.me;
  const actions = listActions(s, me);
  if (actions.length === 1) return actions[0];

  const t0 = Date.now();
  beginSearch(me);
  setDeadline(t0 + cfg.budgetMs);
  let roots: Root[] = actions.map(a => ({ a, adj: rootAdjust(s, view, k, a, lastMove), v: 0 }));
  let completed = 0;
  let deeperBest = false;   // the best move comes from an iteration that was cut short (one ply deeper)
  try {
    for (let depth = 1; depth <= cfg.maxDepth; depth++) {
      const done: Root[] = [];
      let bestTotal = -Infinity;
      try {
        for (const r of roots) {
          // The search only needs to tell whether r beats the best so far (taking its root correction into account)
          const v = actionValue(s, r.a, depth, bestTotal - r.adj, Infinity, 0);
          const total = v + r.adj;
          if (total > bestTotal) {
            bestTotal = total;
            done.push({ ...r, v: total });
          } else {
            // Failed low: the value is only an upper bound and may equal the best exactly — keep it strictly
            // below, or a tie could put a refuted move first (it once put an M where an 8 took it for free)
            done.push({ ...r, v: Math.min(total, bestTotal) - FAIL_LOW_GAP });
          }
        }
      } catch (e) {
        if (e !== ABORT) throw e;
        // A partial iteration is still usable if it has searched the previous best move
        if (done.length > 0) {
          const merged = mergePartial(done, roots);
          deeperBest = merged[0].a !== roots[0].a;
          roots = merged;
        }
        break;
      }
      done.sort((x, y) => y.v - x.v);
      roots = done;
      completed = depth;
      if (Math.abs(roots[0].v) >= WIN_VALUE / 2) break;                  // a forced result is found
      if (Date.now() - t0 > cfg.budgetMs * 0.4) break;                   // the next iteration won't fit
    }
  } finally {
    setDeadline(Infinity);
  }
  if (completed === 0 && roots.every(r => r.v === 0)) {
    // Not even depth 1 finished (extremely short budget): fall back to the root corrections
    roots.forEach(r => { r.v = r.adj; });
  }
  let depth = completed + (deeperBest ? 1 : 0);
  lastSearch.sac = 0;
  if (cfg.sacCheck && SEARCH.sacCheck && completed > 0 && Math.abs(roots[0].v) < WIN_VALUE / 2) {
    const checked = checkSacrifice(s, roots, depth + SEARCH.sacPlies, t0 + cfg.budgetMs * (1 + SEARCH.sacTime));
    if (checked) {
      lastSearch.sac = checked[0].a === roots[0].a ? 1 : 2;
      roots = checked;
      depth += SEARCH.sacPlies;
    }
  }
  for (const r of roots) r.v += (random() - 0.5) * cfg.noise;
  roots.sort((x, y) => y.v - x.v);
  lastSearch.depth = depth;
  lastSearch.nodes = nodeCount();
  lastSearch.ms = Date.now() - t0;
  lastSearch.value = roots[0].v;
  lastSearch.top = roots.slice(0, 8).map(r => ({ a: r.a, v: Math.round(r.v * 100) / 100 }));
  return roots[0].a;
}

/** Cells of `victim`'s face-up pieces that the other side can capture right now. */
function capturable(board: readonly Cell[], victim: Player): Set<number> {
  const res = new Set<number>();
  const hunter = opponent(victim);
  for (let i = 0; i < board.length; i++) {
    const c = board[i];
    if (c && c.faceUp && c.owner === hunter) for (const t of attackTargets(board, i)) res.add(t);
  }
  return res;
}

/** Does this non-capturing action leave one of my pieces open to a capture that wasn't there before? */
function givesAway(s: SimState, a: Action, before: Set<number>): boolean {
  if (a.type === 'flip' || a.type === 'attack') return false;   // captures: the quiescence search plays exchanges out
  let t: SimState;
  try { t = simApply(s, a); } catch { return false; }
  if (t.result) return false;
  for (const i of capturable(t.board, s.turn)) if (!before.has(i)) return true;
  return false;
}

/**
 * The horizon effect: a move that gives a piece away with tempo can push a loss past the horizon, and then
 * it looks best by a hair. When the chosen move gives a piece away, the best few moves and the best move that
 * gives nothing away are searched again deeper; the deeper result decides. Returns the new root order, or null
 * (no check needed, or no time for it).
 */
function checkSacrifice(s: SimState, roots: Root[], depth: number, deadline: number): Root[] | null {
  const before = capturable(s.board, s.turn);
  if (!givesAway(s, roots[0].a, before)) return null;
  const cands = roots.slice(0, SEARCH.sacMoves);
  const alt = roots.slice(1, 16).find(r => !givesAway(s, r.a, before));
  if (alt && !cands.includes(alt)) cands.push(alt);
  if (cands.length < 2) return null;
  setDeadline(deadline);
  try {
    const done: Root[] = [];
    let bestTotal = -Infinity;
    for (const r of cands) {
      const total = actionValue(s, r.a, depth, bestTotal - r.adj, Infinity, 0) + r.adj;
      if (total > bestTotal) { bestTotal = total; done.push({ ...r, v: total }); }
      else done.push({ ...r, v: Math.min(total, bestTotal) - FAIL_LOW_GAP });
    }
    done.sort((x, y) => y.v - x.v);
    // The other moves were searched shallower: keep them below the checked ones
    const low = done[done.length - 1].v;
    const rest = roots.filter(r => !cands.includes(r)).map(r => ({ ...r, v: Math.min(r.v, low - FAIL_LOW_GAP) }));
    return [...done, ...rest];
  } catch (e) {
    if (e !== ABORT) throw e;
    lastSearch.sac = 3;
    return null;
  } finally {
    setDeadline(Infinity);
  }
}

/**
 * The deeper iteration was cut short: moves it searched have new values; it searched them in the order
 * of the previous iteration, so the first one is the previous best. Moves it found better than that
 * are trusted, the rest keep the previous order behind them.
 */
function mergePartial(done: Root[], prev: Root[]): Root[] {
  const first = done[0];
  const better = done.filter(r => r.v > first.v).sort((x, y) => y.v - x.v);
  const seen = new Set(better.map(r => r.a));
  return [...better, ...prev.filter(r => !seen.has(r.a))];
}
