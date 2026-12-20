// Characters and their abilities. To add a character: describe its ability in ABILITIES
// (targets + apply) and add an entry to CHARACTERS. Texts and icons live in the client.
import { BIT, CELLS, NEIGHBORS, SIZE, idx, reachable, scoutArea } from './board';
import { enterCell } from './enter';
import type { ApplyContext } from './enter';
import { POWER, identityOf, keyOf } from './pieces';
import type { AbilityId, Cell, CharacterId, GameCore, GameEvent, HiddenEffects, Piece, Player } from './types';
import { opponent } from './types';

export interface AbilityDef {
  readonly id: AbilityId;
  /** Secret ability: the opponent only sees that it was used, not the target. */
  readonly secret: boolean;
  /** No target: the only "target" is NO_TARGET (-1); the UI applies it straight from the button. */
  readonly noTarget?: boolean;
  /** Valid targets (cell indices). For two-cell abilities — valid first cells. */
  targets(g: GameCore, p: Player): number[];
  /** Two-cell abilities (swap, run): valid second cells for the first cell i. */
  partners?(g: GameCore, p: Player, i: number): number[];
  /** Two-cell ability whose cells have an order (from i to j): every pair is an action, not only i < j. */
  readonly ordered?: boolean;
  /**
   * Apply to cell i (and j for two-cell abilities). Mutates the state in place and appends events to ev.
   * Returns true if the turn was "loud" (something blew up).
   */
  apply(g: GameCore, p: Player, i: number, ev: GameEvent[], j?: number, ctx?: ApplyContext): boolean | void;
}

/** Target of abilities without a target. */
export const NO_TARGET = -1;

/** Swapper: any card that is not stone can be swapped. */
const swappable = (c: Cell): boolean => c !== null && !(c.faceUp && c.stone);
const swapPartners = (g: GameCore, i: number): number[] =>
  swappable(g.board[i]) ? NEIGHBORS[i].filter(j => swappable(g.board[j])) : [];

const openOf = (g: GameCore, owner: Player, extra: (c: Piece) => boolean): number[] => {
  const res: number[] = [];
  g.board.forEach((c, i) => { if (c && c.faceUp && c.owner === owner && extra(c)) res.push(i); });
  return res;
};

/** Gravedigger: face-up cards that can be turned face down (not stone, not summoned) in the 2×2 area at i. */
const concealable = (g: GameCore, i: number): number[] =>
  scoutArea(i).filter(j => { const c = g.board[j]; return !!c && c.faceUp && !c.stone && !c.summoned; });

/** Timed effects of a card (kept when the Gravedigger turns it face down), or undefined if it has none. */
export function effectsOf(c: Piece): HiddenEffects | undefined {
  if (!c.curse && !c.bless && !c.poison && !c.shield) return undefined;
  const e: { -readonly [K in keyof HiddenEffects]: HiddenEffects[K] } = { owner: c.owner };
  if (c.curse) { e.curse = c.curse; e.curseTurns = c.curseTurns; }
  if (c.bless) e.bless = c.bless;
  if (c.poison) e.poison = c.poison;
  if (c.shield) e.shield = c.shield;
  return e;
}

const setPiece = (g: GameCore, i: number, patch: Partial<Piece>): Piece => {
  const c = g.board[i] as Piece;
  const next = { ...c, ...patch } as Piece;
  g.board[i] = next;
  return c;
};

export const ABILITIES: Readonly<Record<AbilityId, AbilityDef>> = {
  scout: {
    id: 'scout',
    secret: true,
    targets() {
      const res: number[] = [];
      for (let r = 0; r < SIZE - 1; r++) for (let c = 0; c < SIZE - 1; c++) res.push(idx(r, c));
      return res;
    },
    apply(g, p, i, ev) {
      ev.push({ t: 'ability', p, kind: 'scout', i });
      ev.push({
        t: 'scout', p,
        cells: scoutArea(i).map(j => ({ i: j, card: identityOf(g.board[j]), mines: g.board[j] === null ? g.mines[j] : 0 })),
      });
    },
  },
  poison: {
    id: 'poison',
    secret: false,
    targets: (g, p) => openOf(g, p, c => !c.poison),
    apply(g, p, i, ev) {
      const target = setPiece(g, i, { poison: g.rules.effectTurns });
      ev.push({ t: 'ability', p, kind: 'poison', i, target });
    },
  },
  shield: {
    id: 'shield',
    secret: false,
    targets: (g, p) => openOf(g, p, c => !c.shield),
    apply(g, p, i, ev) {
      const target = setPiece(g, i, { shield: g.rules.effectTurns });
      ev.push({ t: 'ability', p, kind: 'shield', i, target });
    },
  },
  curse: {
    id: 'curse',
    secret: false,
    // Not on M, not on an already cursed card, not on a 1 (unless it is blessed: then the curse lifts the blessing)
    targets: (g, p) => openOf(g, opponent(p), c => c.value !== 'M' && !c.curse && (!!c.bless || POWER[c.value] > 1)),
    apply(g, p, i, ev) {
      // A blessed card only loses its blessing; otherwise the curse lasts effectTurns turns of the card's owner
      const was = g.board[i] as Piece;
      const target = setPiece(g, i, was.bless ? { bless: 0 } : { curse: 1, curseTurns: g.rules.effectTurns });
      ev.push({ t: 'ability', p, kind: 'curse', i, target });
    },
  },
  bless: {
    id: 'bless',
    secret: false,
    // Own face-up cards, not M, not already blessed
    targets: (g, p) => openOf(g, p, c => c.value !== 'M' && !c.bless),
    apply(g, p, i, ev) {
      // A cursed card only loses its curse; otherwise +3 strength for effectTurns of its owner's turns
      const was = g.board[i] as Piece;
      const target = setPiece(g, i, was.curse ? { curse: 0, curseTurns: 0 } : { bless: g.rules.effectTurns });
      ev.push({ t: 'ability', p, kind: 'bless', i, target });
    },
  },
  conceal: {
    id: 'conceal',
    secret: false,
    targets(g) {
      const res: number[] = [];
      for (let r = 0; r < SIZE - 1; r++) for (let c = 0; c < SIZE - 1; c++) if (concealable(g, idx(r, c)).length) res.push(idx(r, c));
      return res;
    },
    apply(g, p, i, ev) {
      // Face-up cards in the 2×2 area are turned face down; their effects stay and keep counting down.
      // Everybody saw them, so the face-down card keeps its identity (`known` lets AI simulations flip it back exactly).
      const concealed: { i: number; piece: Piece }[] = [];
      for (const j of concealable(g, i)) {
        const c = g.board[j] as Piece;
        concealed.push({ i: j, piece: c });
        const effects = effectsOf(c);
        g.board[j] = effects
          ? { faceUp: false, owner: c.owner, value: c.value, known: keyOf(c.owner, c.value), effects }
          : { faceUp: false, owner: c.owner, value: c.value, known: keyOf(c.owner, c.value) };
      }
      ev.push({ t: 'ability', p, kind: 'conceal', i, concealed });
    },
  },
  mine: {
    id: 'mine',
    secret: true,
    targets(g, p) {
      const res: number[] = [];
      for (let i = 0; i < CELLS; i++) if (g.board[i] === null && !(g.mines[i] & BIT[p])) res.push(i);
      return res;
    },
    apply(g, p, i, ev) {
      g.mines = g.mines.slice();
      g.mines[i] |= BIT[p];
      if (g.mineTurns) {
        const t = g.mineTurns[p].slice();
        t[i] = g.rules.mineTurns;
        g.mineTurns = { ...g.mineTurns, [p]: t };
      }
      ev.push({ t: 'ability', p, kind: 'mine', i });
    },
  },
  swap: {
    id: 'swap',
    secret: false,
    targets(g) {
      const res: number[] = [];
      for (let i = 0; i < CELLS; i++) if (swapPartners(g, i).length) res.push(i);
      return res;
    },
    partners: (g, _p, i) => swapPartners(g, i),
    apply(g, p, i, ev, j) {
      const k = j!;
      const a = g.board[i], b = g.board[k];
      g.board[i] = b;
      g.board[k] = a;
      ev.push({ t: 'ability', p, kind: 'swap', i, j: k });
    },
  },
  haste: {
    // Runner: one of your face-up cards runs at once to any empty cell reachable along a free path
    // (no attack after the run; a mine matters only in the cell where it stops)
    id: 'haste',
    secret: false,
    ordered: true,
    targets(g, p) {
      const res: number[] = [];
      g.board.forEach((c, i) => {
        if (c && c.faceUp && c.owner === p && !c.stone && NEIGHBORS[i].some(j => g.board[j] === null)) res.push(i);
      });
      return res;
    },
    partners: (g, _p, i) => reachable(g.board, i),
    apply(g, p, i, ev, j, ctx) {
      const piece = g.board[i] as Piece;
      g.board[i] = null;
      ev.push({ t: 'ability', p, kind: 'haste', i, j, target: piece });
      return enterCell(g, p, j!, piece, ctx ?? {}, ev);
    },
  },
  summon: {
    id: 'summon',
    secret: false,
    targets(g) {
      const res: number[] = [];
      for (let i = 0; i < CELLS; i++) if (g.board[i] === null) res.push(i);
      return res;
    },
    apply(g, p, i, ev, _j, ctx) {
      ev.push({ t: 'ability', p, kind: 'summon', i });
      // A summoned card on a mine blows up, like a placed M
      return enterCell(g, p, i, { faceUp: true, owner: p, value: '3', summoned: true }, ctx ?? {}, ev);
    },
  },
  strike: {
    id: 'strike',
    secret: false,
    noTarget: true,
    // Only while the Avenger is behind on points (not on a tie)
    targets: (g, p) => (g.scores[p] < g.scores[opponent(p)] ? [NO_TARGET] : []),
    apply(g, p, _i, ev) {
      // The opponent loses strikePoints points (not below 0)
      const opp = opponent(p);
      const pts = Math.min(g.rules.strikePoints, g.scores[opp]);
      g.scores[opp] -= pts;
      ev.push({ t: 'ability', p, kind: 'strike', pts });
    },
  },
  stone: {
    id: 'stone',
    secret: false,
    // Own or enemy face-up cards
    targets(g) {
      const res: number[] = [];
      g.board.forEach((c, i) => { if (c && c.faceUp && !c.stone) res.push(i); });
      return res;
    },
    apply(g, p, i, ev) {
      const target = setPiece(g, i, { stone: g.rules.stoneTurns, stoneBy: p });
      ev.push({ t: 'ability', p, kind: 'stone', i, target });
    },
  },
};

export interface CharacterDef {
  readonly id: CharacterId;
  readonly ability: AbilityId | null;
}

export const CHARACTERS: Readonly<Record<CharacterId, CharacterDef>> = {
  jack: { id: 'jack', ability: null },
  scout: { id: 'scout', ability: 'scout' },
  poisoner: { id: 'poisoner', ability: 'poison' },
  witch: { id: 'witch', ability: 'curse' },
  miner: { id: 'miner', ability: 'mine' },
  defender: { id: 'defender', ability: 'shield' },
  swapper: { id: 'swapper', ability: 'swap' },
  runner: { id: 'runner', ability: 'haste' },
  necromancer: { id: 'necromancer', ability: 'summon' },
  avenger: { id: 'avenger', ability: 'strike' },
  gargoyle: { id: 'gargoyle', ability: 'stone' },
  // The Jester has no ability of its own: it holds a random one of the others (GameCore.jester)
  jester: { id: 'jester', ability: null },
  monk: { id: 'monk', ability: 'bless' },
  gravedigger: { id: 'gravedigger', ability: 'conceal' },
};

export const CHARACTER_IDS = Object.keys(CHARACTERS) as CharacterId[];
/** A character's own ability (the Jester has none of its own: see currentAbility). */
export const abilityOf = (ch: CharacterId): AbilityId | null => CHARACTERS[ch].ability;

/** Abilities a Jester can get: every other character's ability. */
export const JESTER_ABILITIES: readonly AbilityId[] =
  CHARACTER_IDS.map(c => CHARACTERS[c].ability).filter((a): a is AbilityId => a !== null);

/** The ability player p can use now: the character's own one, or the Jester's current one. */
export const currentAbility = (g: GameCore, p: Player): AbilityId | null =>
  g.chars[p] === 'jester' ? g.jester?.[p] ?? null : CHARACTERS[g.chars[p]].ability;
