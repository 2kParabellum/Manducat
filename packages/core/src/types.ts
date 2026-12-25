// Basic game types. Everything here is plain serializable data (JSON), so that
// state, actions and events can be sent over the network and saved.

export type Player = 'blue' | 'red';
export const PLAYERS: readonly Player[] = ['blue', 'red'];
export const opponent = (p: Player): Player => (p === 'blue' ? 'red' : 'blue');

export type PerPlayer<T> = Record<Player, T>;

/** Army card values. */
export type UnitValue = '1' | '2' | '3' | '5' | '8' | 'M';
/** All values, including the neutral G. */
export type CardValue = UnitValue | 'G';

/** What a card is (regardless of its position). owner === null only for G. */
export interface CardIdentity {
  readonly owner: Player | null;
  readonly value: CardValue;
}

/** Card key for counting: 'blue8', 'redM', 'G'. */
export type CardKey = string;

/** A face-up card on the board. Objects are never mutated: a change creates a new one. */
export interface Piece {
  readonly faceUp: true;
  readonly owner: Player;
  readonly value: UnitValue;
  /** Curse: minus to strength (0 or 1 — a cursed card can't be cursed again). Points are not changed. */
  readonly curse?: number;
  /** Owner's turns left on the curse; when it runs out the curse is gone. Capturing doesn't lift it. */
  readonly curseTurns?: number;
  /** Monk's blessing: owner's turns left on +3 strength (points are not changed). Capturing doesn't lift it. */
  readonly bless?: number;
  /** Kamikaze: owner's turns left until the card destroys itself (the opponent scores it); it beats any card,
   *  and any attack by it (a capture or a reflected one) destroys it too. */
  readonly kamikaze?: number;
  /** Opponent turns left on the poison. */
  readonly poison?: number;
  /** Opponent turns left on the shield. */
  readonly shield?: number;
  /** Gargoyle: turns left as stone (cannot move, attack or be captured); counts the turns of the player who is not stoneBy. */
  readonly stone?: number;
  /** Who turned the card to stone (a Gargoyle may stone its own or an enemy card). */
  readonly stoneBy?: Player;
  /** Necromancer's summoned 3: not part of the army, never goes to the graveyard. */
  readonly summoned?: boolean;
}

/**
 * Effects of a card the Gravedigger turned face down: they stay on it, keep counting down and come back
 * when it is flipped. Public: everybody saw the card (owner is needed to count the turns).
 */
export interface HiddenEffects {
  readonly owner: Player;
  readonly curse?: number;
  readonly curseTurns?: number;
  readonly bless?: number;
  readonly poison?: number;
  readonly shield?: number;
  readonly kamikaze?: number;
}

/**
 * A face-down card. In the real game state (GameState) owner/value are filled in,
 * in a player's view (PlayerView) they are not: players don't know face-down cards.
 * known — a card whose identity is known: one the AI has peeked at, or one the Gravedigger
 * turned face down (everybody saw it). Never sent in a view.
 */
export interface Concealed {
  readonly faceUp: false;
  readonly owner?: Player | null;
  readonly value?: CardValue;
  readonly known?: CardKey;
  /** Effects kept by a card the Gravedigger turned face down (shown in views too). */
  readonly effects?: HiddenEffects;
}

export type Cell = Piece | Concealed | null;

export type AbilityId =
  | 'scout' | 'poison' | 'curse' | 'mine' | 'shield' | 'swap' | 'haste' | 'summon' | 'strike' | 'stone'
  | 'bless' | 'conceal' | 'kamikaze' | 'escape' | 'jump';
export type CharacterId =
  | 'jack' | 'scout' | 'poisoner' | 'witch' | 'miner' | 'defender'
  | 'swapper' | 'runner' | 'necromancer' | 'avenger' | 'gargoyle'
  | 'jester' | 'monk' | 'gravedigger' | 'kamikaze' | 'escaper' | 'jumper';

/** A player's action for the turn. */
export type Action =
  | { type: 'flip'; i: number }
  | { type: 'move'; from: number; to: number }
  | { type: 'attack'; from: number; to: number }
  | { type: 'place'; i: number }
  /** i — target cell (-1 for abilities without a target); j — second cell (swap only, j > i). */
  | { type: 'ability'; kind: AbilityId; i: number; j?: number };

/** timeout — an online player ran out of time for a move (a server rule, not a board rule). */
export type ResultReason = 'score' | 'quiet' | 'noMoves' | 'surrender' | 'timeout';

export interface GameResult {
  winner: Player;
  reason: ResultReason;
  /** quiet — who made the last move of the final countdown; surrender / timeout — who lost that way. */
  mover?: Player;
}

/** Rule parameters. The campaign can change them for individual levels. */
export interface RulesConfig {
  winScore: number;
  gPoints: number;
  mPoints: number;
  gCount: number;
  /** Own moves in a row without flips or captures → the final countdown starts. */
  quietLimit: number;
  /** Length of the final countdown in own moves per player. Flips and captures don't stop it. */
  finalMoves: number;
  /** Ability can be used once per this many own turns. */
  abilityCooldown: number;
  /** Poison and shield last this many opponent turns. */
  effectTurns: number;
  /** Avenger: points the strike adds to the Avenger. */
  strikePoints: number;
  /** Gargoyle: stone lasts this many turns of the Gargoyle's opponent. */
  stoneTurns: number;
  /** Jester: chance that a ready ability changes after each of the Jester's own turns. */
  jesterChance: number;
  /** Kamikaze: the card destroys itself after this many of its owner's turns. */
  kamikazeTurns: number;
  /** Miner: a mine lives this many of the Miner's own turns, then blows up by itself (on its empty cell). */
  mineTurns: number;
  /** Each player's army: [value, count]. */
  army: ReadonlyArray<readonly [UnitValue, number]>;
}

/**
 * Minimal state the rules work with. The AI uses it too
 * for its simulations (with face-down cards of unknown identity).
 */
export interface GameCore {
  rules: RulesConfig;
  board: Cell[];
  turn: Player;
  scores: PerPlayer<number>;
  hand: PerPlayer<number>;
  /** Mines: bitmask of owners (1 — blue, 2 — red). */
  mines: number[];
  /**
   * Miner's own turns left for each player's mine per cell (0 — no timer). Optional: AI simulations may omit it.
   * In a player view only the viewer's own timers are filled.
   */
  mineTurns?: PerPlayer<number[]>;
  cooldown: PerPlayer<number>;
  quiet: PerPlayer<number>;
  /** Final countdown: half-moves left until the game ends (0 — not running). */
  countdown: number;
  /** Rule of Three Repeats: each player's last own actions as repeat keys (see repeatKey). */
  recent: PerPlayer<readonly string[]>;
  chars: PerPlayer<CharacterId>;
  /** Jester: the ability a Jester currently has (public). Absent for other characters. */
  jester?: Partial<PerPlayer<AbilityId>>;
  result: GameResult | null;
  /** Captured/killed cards and collected G — public information. */
  graveyard?: CardIdentity[];
}

/** The real game state (the "truth"). Lives with whoever hosts the game: locally or on a server. */
export interface GameState extends GameCore {
  graveyard: CardIdentity[];
  moveNumber: number;
  seed: number;
}

export interface ScoutCell {
  i: number;
  /** Identity of a face-down card (if the cell is face down). */
  card?: CardIdentity;
  /** Mines in the cell (if the cell is empty). */
  mines: number;
}

/** Turn events: the UI shows animations and messages from them, the AI updates its knowledge. */
export type GameEvent =
  | { t: 'flip'; p: Player; i: number; piece: Piece }
  | { t: 'flipG'; p: Player; i: number; pts: number }
  | { t: 'flipM'; p: Player; i: number; owner: Player }
  | { t: 'move'; p: Player; from: number; to: number; piece: Piece }
  | { t: 'place'; p: Player; i: number }
  | { t: 'capture'; p: Player; from: number; to: number; attacker: Piece; victim: Piece; pts: number }
  | { t: 'poisonKill'; p: Player; i: number; piece: Piece; pts: number }
  | { t: 'reflect'; p: Player; from: number; to: number; attacker: Piece; victim: Piece }
  /** by — whose mine it was; pts — points the enemy miner scored; lost — points the owner lost on their own mine. */
  | { t: 'boom'; p: Player; i: number; piece: Piece; pts: number; by: Player; lost?: number }
  /** i and target are absent if the ability is secret (scout, mine) and the opponent sees the event. */
  /** j — second cell of a swap, or where the Runner's card ran / the Jumper's card jumped to; pts — points the Avenger's strike added; concealed — the Gravedigger's cards turned face down. */
  | { t: 'ability'; p: Player; kind: AbilityId; i?: number; j?: number; target?: Piece; pts?: number; concealed?: { i: number; piece: Piece }[] }
  /** A Kamikaze card destroyed itself (after an attack, or when its time ran out); pts — what the opponent scored. */
  | { t: 'kamikaze'; p: Player; i: number; piece: Piece; pts: number }
  /** The Jester's ability changed (public). */
  | { t: 'jester'; p: Player; kind: AbilityId }
  /** The final countdown has started: the game ends after this many own moves per player. */
  | { t: 'countdown'; p: Player; moves: number }
  /** A mine of player p ran out of time and blew up on its empty cell (public: everyone sees where). */
  | { t: 'mineGone'; p: Player; i: number }
  /** Scout result — a private event only for the scout. */
  | { t: 'scout'; p: Player; cells: ScoutCell[] }
  | { t: 'end'; result: GameResult };
