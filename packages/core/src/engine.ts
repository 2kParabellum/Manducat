// Engine: game creation and applying actions. Knows nothing about UI or network.
import { ABILITIES, JESTER_ABILITIES } from './abilities';
import { BIT, CELLS } from './board';
import { attackCell, enterCell, selfDestruct } from './enter';
import type { ApplyContext } from './enter';
import { cardOfKey, identityOf } from './pieces';
import { mulberry32, shuffle } from './rng';
import type { Rng } from './rng';
import { DEFAULT_RULES } from './rules-config';
import { REPEAT_WINDOW, listActions, repeatKey } from './rules';
import type {
  AbilityId, Action, CardIdentity, CharacterId, Concealed, GameCore, GameEvent, GameResult, GameState, HiddenEffects, PerPlayer, Piece,
  Player, RulesConfig,
} from './types';
import { PLAYERS, opponent } from './types';

export interface GameSetup {
  chars: PerPlayer<CharacterId>;
  seed: number;
  rules?: Partial<RulesConfig>;
  /** A fixed layout instead of a random one (campaign levels, tests). */
  layout?: ReadonlyArray<CardIdentity | null>;
}

export function createGame(setup: GameSetup): GameState {
  const rules: RulesConfig = { ...DEFAULT_RULES, ...setup.rules };
  let deck: (CardIdentity | null)[];
  if (setup.layout) {
    if (setup.layout.length !== CELLS) throw new Error(`layout must have ${CELLS} cells`);
    deck = setup.layout.slice();
  } else {
    deck = [];
    for (const owner of PLAYERS) {
      for (const [value, count] of rules.army) for (let k = 0; k < count; k++) deck.push({ owner, value });
    }
    for (let k = 0; k < rules.gCount; k++) deck.push({ owner: null, value: 'G' });
    if (deck.length > CELLS) throw new Error('too many cards for the board');
    while (deck.length < CELLS) deck.push(null);
    shuffle(deck, mulberry32(setup.seed));
  }
  // The Jester starts with a random ability (its own random stream, independent of the layout)
  let jester: Partial<PerPlayer<AbilityId>> | undefined;
  const jrng = mulberry32((setup.seed ^ 0x5bd1e995) >>> 0);
  for (const p of PLAYERS) {
    if (setup.chars[p] === 'jester') (jester ??= {})[p] = jesterDraw(jrng, null);
  }
  return {
    rules,
    jester,
    board: deck.map(c => (c ? { faceUp: false, owner: c.owner, value: c.value } : null)),
    turn: 'blue',
    scores: { blue: 0, red: 0 },
    hand: { blue: 0, red: 0 },
    mines: new Array(CELLS).fill(0),
    mineTurns: { blue: new Array(CELLS).fill(0), red: new Array(CELLS).fill(0) },
    cooldown: { blue: 0, red: 0 },
    quiet: { blue: 0, red: 0 },
    countdown: 0,
    recent: { blue: [], red: [] },
    chars: { ...setup.chars },
    result: null,
    graveyard: [],
    moveNumber: 0,
    seed: setup.seed,
  };
}

export type { ApplyContext } from './enter';

/**
 * Applies an action without legality checks and without the "no moves" check.
 * Mutates g in place (board pieces are replaced with new objects). Used by the engine and the AI.
 */
export function applyRaw(g: GameCore, a: Action, ctx: ApplyContext = {}): GameEvent[] {
  const p = g.turn, opp = opponent(p), b = g.board, R = g.rules;
  const ev: GameEvent[] = [];
  let loud = false;   // flip or capture — resets the quiet-move counter

  switch (a.type) {
    case 'flip': {
      const card = ctx.card ?? identityOf(b[a.i]);
      if (!card) throw new Error(`flip ${a.i}: card identity unknown`);
      loud = true;
      if (card.value === 'G') {
        b[a.i] = null;
        g.scores[p] += R.gPoints;
        g.graveyard?.push({ owner: null, value: 'G' });
        ev.push({ t: 'flipG', p, i: a.i, pts: R.gPoints });
      } else if (card.value === 'M') {
        b[a.i] = null;
        g.hand[card.owner!]++;
        ev.push({ t: 'flipM', p, i: a.i, owner: card.owner! });
      } else {
        // A card the Gravedigger turned face down gets its effects back
        const fx = (b[a.i] as Concealed).effects;
        const piece: Piece = fx ? { ...fx, faceUp: true, owner: card.owner!, value: card.value } : { faceUp: true, owner: card.owner!, value: card.value };
        b[a.i] = piece;
        ev.push({ t: 'flip', p, i: a.i, piece });
      }
      break;
    }
    case 'move': {
      const piece = b[a.from] as Piece;
      b[a.from] = null;
      ev.push({ t: 'move', p, from: a.from, to: a.to, piece });
      if (enterCell(g, p, a.to, piece, ctx, ev)) loud = true;
      break;
    }
    case 'place': {
      g.hand[p]--;
      ev.push({ t: 'place', p, i: a.i });
      if (enterCell(g, p, a.i, { faceUp: true, owner: p, value: 'M' }, ctx, ev)) loud = true;
      break;
    }
    case 'attack': {
      if (attackCell(g, p, a.from, a.to, ev)) loud = true;
      break;
    }
    case 'ability': {
      g.cooldown[p] = R.abilityCooldown;
      if (ABILITIES[a.kind].apply(g, p, a.i, ev, a.j, ctx)) loud = true;
      break;
    }
  }

  if (loud) { g.quiet.blue = 0; g.quiet.red = 0; } else g.quiet[p]++;

  // Rule of Three Repeats: remember the player's last own actions (a new array — states may share it)
  const recent = [...g.recent[p].slice(1 - REPEAT_WINDOW), repeatKey(a)];
  g.recent = p === 'blue' ? { blue: recent, red: g.recent.red } : { blue: g.recent.blue, red: recent };
  if (g.cooldown[p] > 0) g.cooldown[p]--;

  // Poison, shield and stone on the opponent's pieces count down the opponent's turns;
  // curse, blessing and kamikaze on the player's own pieces count down their own turns
  // (blessing and kamikaze — not on the turn they were given). A Kamikaze card whose time ran out destroys itself.
  const justGiven = a.type === 'ability' && (a.kind === 'bless' || a.kind === 'kamikaze') ? a.i : -1;
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (!c) continue;
    if (!c.faceUp) {
      // Effects of a card the Gravedigger turned face down keep counting down
      if (c.effects) {
        const fx = tickEffects(c.effects, p, false);
        if (fx !== c.effects) b[i] = hasEffects(fx) ? { ...c, effects: fx } : withoutEffects(c);
        if (c.effects.kamikaze && !fx.kamikaze) {
          // A face-down Kamikaze card destroys itself too (everybody saw what it was)
          const id = identityOf(c) ?? (c.known ? cardOfKey(c.known) : undefined);
          if (id && id.value !== 'G') selfDestruct(g, i, { faceUp: true, owner: fx.owner, value: id.value }, ev);
        }
      }
      continue;
    }
    // Stone counts the turns of the Gargoyle's opponent, whoever owns the card
    const cc = c.stone && c.stoneBy !== p ? { ...c, stone: c.stone - 1 } : c;
    const next = tickEffects(cc, p, i === justGiven);
    b[i] = next;
    if (c.kamikaze && !next.kamikaze) selfDestruct(g, i, next, ev);
  }

  // Mines live the Miner's own turns (not counting the turn the mine was placed), then blow up on their empty cell
  if (g.mineTurns && g.mineTurns[p].some(t => t > 0)) {
    const placed = a.type === 'ability' && a.kind === 'mine' ? a.i : -1;
    const t = g.mineTurns[p].slice();
    for (let i = 0; i < t.length; i++) {
      if (t[i] <= 0 || i === placed) continue;
      if (--t[i] === 0 && g.mines[i] & BIT[p]) {
        g.mines = g.mines.slice();
        g.mines[i] &= ~BIT[p];
        ev.push({ t: 'mineGone', p, i });
      }
    }
    g.mineTurns = { ...g.mineTurns, [p]: t };
  }

  // Game end
  const sp = g.scores[p], so = g.scores[opp];
  if (sp >= R.winScore || so >= R.winScore) {
    const w = sp >= R.winScore && so >= R.winScore ? (sp >= so ? p : opp) : (sp >= R.winScore ? p : opp);
    g.result = { winner: w, reason: 'score' };
  } else if (g.countdown > 0) {
    // Final countdown: flips and captures don't stop it
    if (--g.countdown === 0) endByPoints(g, p, sp, so);
  } else if (g.quiet[p] >= R.quietLimit) {
    // Too many quiet moves: the final countdown starts (the opponent moves first, so this player moves last)
    g.countdown = 2 * R.finalMoves;
    if (g.countdown === 0) endByPoints(g, p, sp, so);
    else ev.push({ t: 'countdown', p, moves: R.finalMoves });
  }
  g.turn = opp;
  return ev;
}

/**
 * One turn of player p for the timed effects of a card (face up, or face down with kept effects):
 * poison and shield count the opponent's turns, curse, blessing and kamikaze the owner's own turns
 * (blessing and kamikaze — not on the turn they were given). Returns the same object if nothing changed.
 */
function tickEffects<T extends HiddenEffects>(c: T, p: Player, justGiven: boolean): T {
  if (c.owner !== p && (c.poison || c.shield)) {
    return { ...c, poison: c.poison ? c.poison - 1 : 0, shield: c.shield ? c.shield - 1 : 0 };
  }
  if (c.owner === p && (c.curseTurns || (c.bless && !justGiven) || (c.kamikaze && !justGiven))) {
    const curseTurns = c.curseTurns ? c.curseTurns - 1 : 0;
    return {
      ...c, curseTurns, curse: curseTurns > 0 ? c.curse : 0,
      bless: c.bless && !justGiven ? c.bless - 1 : c.bless,
      kamikaze: c.kamikaze && !justGiven ? c.kamikaze - 1 : c.kamikaze,
    };
  }
  return c;
}

const hasEffects = (e: HiddenEffects): boolean => !!(e.curse || e.bless || e.poison || e.shield || e.kamikaze);

function withoutEffects(c: Concealed): Concealed {
  const { effects: _, ...rest } = c;
  return rest;
}

/** End of the final countdown: more points wins; on a tie the player who made the last move loses. */
function endByPoints(g: GameCore, p: Player, sp: number, so: number): void {
  g.result = { winner: sp > so ? p : opponent(p), reason: 'quiet', mover: p };
}

/** A random Jester ability other than `current`. */
function jesterDraw(rng: Rng, current: AbilityId | null): AbilityId {
  const pool = JESTER_ABILITIES.filter(k => k !== current);
  return pool[Math.floor(rng() * pool.length)];
}

/**
 * End of a Jester's own turn: while its ability is ready, it changes to another random one with
 * rules.jesterChance (during the cooldown it stays). So the opponent always sees which ability the
 * Jester will have on its next turn. Deterministic: depends on the seed and the move number.
 */
function jesterTurnEnd(state: GameState, p: Player, ev: GameEvent[]): void {
  if (state.chars[p] !== 'jester' || state.cooldown[p] > 0) return;
  const rng = mulberry32((state.seed ^ Math.imul(state.moveNumber + 1, 0x9e3779b1) ^ 0x3c6ef372) >>> 0);
  if (rng() >= state.rules.jesterChance) return;
  const kind = jesterDraw(rng, state.jester?.[p] ?? null);
  state.jester = { ...state.jester, [p]: kind };
  ev.push({ t: 'jester', p, kind });
}

/** Applies an action to the real game (check legality beforehand with isLegalAction). */
export function applyAction(state: GameState, a: Action): GameEvent[] {
  const mover = state.turn;
  // The real game's randomness (the Escaper): seeded by the game and the move number, so games replay exactly
  const rng = mulberry32((state.seed ^ Math.imul(state.moveNumber + 1, 0x85ebca6b) ^ 0x27d4eb2f) >>> 0);
  const ev = applyRaw(state, a, { rng });
  state.moveNumber++;
  if (!state.result) jesterTurnEnd(state, mover, ev);
  if (!state.result && listActions(state, state.turn).length === 0) {
    state.result = { winner: opponent(state.turn), reason: 'noMoves' };
  }
  if (state.result) ev.push({ t: 'end', result: state.result });
  return ev;
}

/** A player gives up (or, online, runs out of time for a move: reason 'timeout'). */
export function resign(state: GameState, player: Player, reason: 'surrender' | 'timeout' = 'surrender'): GameEvent[] {
  if (state.result) return [];
  const result: GameResult = { winner: opponent(player), reason, mover: player };
  state.result = result;
  return [{ t: 'end', result }];
}
