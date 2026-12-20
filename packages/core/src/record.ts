// Game records: everything needed to replay a finished (or abandoned) game move by move.
// A record is plain JSON: it is kept in the browser, exported as a file and can be committed to the repo (games/).
// The full initial layout and rules are stored, so a record replays the same even if the defaults or the
// shuffle change later.
import { coordName } from './board';
import { applyAction, createGame, resign } from './engine';
import { identityOf } from './pieces';
import type { Action, CardIdentity, CharacterId, GameEvent, GameResult, GameState, PerPlayer, Player, RulesConfig } from './types';

export const RECORD_VERSION = 1;

/** What a bot thought about its move: search statistics and the best alternatives (values from the bot's side). */
export interface MoveThought {
  model?: string;
  depth?: number;
  nodes?: number;
  ms?: number;
  /** Value of the chosen move. */
  value?: number;
  /** Best root moves with their values, best first. */
  top?: { a: Action; v: number }[];
  /** The move came from a script (tutorial), not from the search. */
  scripted?: boolean;
  /** The only legal move: nothing was searched. */
  forced?: boolean;
}

export interface RecordedMove {
  p: Player;
  /** The action; absent when the player surrendered. */
  a?: Action;
  resign?: true;
  /** The bot's thinking (AI moves only). */
  ai?: MoveThought;
}

export interface RecordPlayer {
  kind: 'human' | 'ai';
  /** Online: the player's nickname. */
  name?: string;
  difficulty?: string;
  model?: string;
}

export interface GameRecord {
  v: number;
  /** Unique id, also the file name: 20261210-153012-k3f9. */
  id: string;
  /** ISO start time. */
  date: string;
  mode: 'ai' | 'hotseat' | 'online';
  /** Online: the color this device played (set by the client when it saves the record). */
  me?: Player;
  /** Caption of the game ("Quick game · Hard AI", "Level 3 · …"). */
  title?: string;
  series?: { id: string; game: number; bestOf: number };
  players: PerPlayer<RecordPlayer>;
  chars: PerPlayer<CharacterId>;
  seed: number;
  rules: RulesConfig;
  layout: (CardIdentity | null)[];
  moves: RecordedMove[];
  result: GameResult | null;
  scores: PerPlayer<number>;
}

const ID_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

/** A sortable, file-name-safe game id: date, time and a random suffix. */
export function newGameId(date = new Date(), random: () => number = Math.random): string {
  const p2 = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${p2(date.getMonth() + 1)}${p2(date.getDate())}-${p2(date.getHours())}${p2(date.getMinutes())}${p2(date.getSeconds())}`;
  let suffix = '';
  for (let k = 0; k < 4; k++) suffix += ID_ALPHABET[Math.floor(random() * ID_ALPHABET.length)];
  return `${stamp}-${suffix}`;
}

/** Starts a record for a freshly created game (before any move). */
export function startRecord(state: GameState, meta: Pick<GameRecord, 'mode' | 'players' | 'title' | 'series'> & { id?: string; date?: Date }): GameRecord {
  const date = meta.date ?? new Date();
  return {
    v: RECORD_VERSION,
    id: meta.id ?? newGameId(date),
    date: date.toISOString(),
    mode: meta.mode,
    title: meta.title,
    series: meta.series,
    players: meta.players,
    chars: { ...state.chars },
    seed: state.seed,
    rules: { ...state.rules },
    layout: state.board.map(c => identityOf(c) ?? null),
    moves: [],
    result: null,
    scores: { blue: 0, red: 0 },
  };
}

/** Brings the record's result and scores up to date with the game. */
export function syncRecord(rec: GameRecord, state: GameState): void {
  rec.result = state.result;
  rec.scores = { ...state.scores };
}

export interface Replay {
  /** states[k] — the position after k moves (states[0] — the start). */
  states: GameState[];
  /** events[k] — what happened during move k+1. */
  events: GameEvent[][];
}

const clone = (g: GameState): GameState => JSON.parse(JSON.stringify(g)) as GameState;

/** Plays a record from the start. Throws if a move does not fit the position (a broken record). */
export function replayRecord(rec: GameRecord): Replay {
  const g = createGame({ chars: rec.chars, seed: rec.seed, rules: rec.rules, layout: rec.layout });
  const states: GameState[] = [clone(g)];
  const events: GameEvent[][] = [];
  rec.moves.forEach((m, k) => {
    if (g.result) throw new Error(`move ${k + 1}: the game is already over`);
    if (m.p !== g.turn) throw new Error(`move ${k + 1}: expected ${g.turn} to move`);
    const ev = m.resign ? resign(g, m.p) : applyAction(g, m.a!);
    states.push(clone(g));
    events.push(ev);
  });
  return { states, events };
}

/** Short notation of an action: "flip C4", "B2→B3", "B2×B5", "M→D1", "poison C3", "swap A1↔A2". */
export function actionText(a: Action): string {
  switch (a.type) {
    case 'flip': return `flip ${coordName(a.i)}`;
    case 'move': return `${coordName(a.from)}→${coordName(a.to)}`;
    case 'attack': return `${coordName(a.from)}×${coordName(a.to)}`;
    case 'place': return `M→${coordName(a.i)}`;
    case 'ability':
      if (a.i < 0) return a.kind;
      return a.j !== undefined ? `${a.kind} ${coordName(a.i)}↔${coordName(a.j)}` : `${a.kind} ${coordName(a.i)}`;
  }
}

/** Record as readable JSON: one key per line, one move per line (nice in diffs and for reading the AI's thinking). */
export function recordToJson(rec: GameRecord): string {
  const lines = Object.entries(rec).filter(([, v]) => v !== undefined).map(([k, v]) => {
    if (k === 'moves' && Array.isArray(v)) {
      return v.length ? `  "moves": [\n${v.map(m => '    ' + JSON.stringify(m)).join(',\n')}\n  ]` : '  "moves": []';
    }
    return `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}
