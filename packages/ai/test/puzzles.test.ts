// Puzzle suite: positions with a known right (or a known wrong) move, like chess test suites.
// Run for the stable model at a fixed depth (deterministic, no time limit).
// When a model gets better, new puzzles go here; a puzzle that is hard for the current model
// is added with `fails: true` so it documents a known weakness without breaking the build.
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, getPlayerView, redactEvents, replayRecord } from '@manducat/core';
import type { Action, Cell, GameRecord, Piece, Player, PlayerView } from '@manducat/core';
import { STABLE_MODEL, createBot } from '../src';
import type { ModelId } from '../src';
import gameUs2y from '../../../games/20261222-013830-us2y.json';
import game76gz from '../../../games/20261226-002257-76gz.json';

const P = (owner: Player, value: Piece['value'], extra: Partial<Piece> = {}): Piece =>
  ({ faceUp: true, owner, value, ...extra });
const H: Cell = { faceUp: false };

/** A position for blue to move. `rest` fills the cells not listed (face down by default). */
function position(cells: Record<number, Cell>, extra: Partial<PlayerView> = {}, rest: Cell = H): PlayerView {
  const board: Cell[] = new Array(36).fill(rest);
  for (const [i, c] of Object.entries(cells)) board[+i] = c;
  return {
    viewer: 'blue', rules: DEFAULT_RULES, board, turn: 'blue',
    scores: { blue: 10, red: 10 }, hand: { blue: 0, red: 0 }, mines: new Array(36).fill(0),
    cooldown: { blue: 0, red: 0 }, quiet: { blue: 0, red: 0 }, countdown: 0, recent: { blue: [], red: [] },
    chars: { blue: 'jack', red: 'jack' }, result: null, graveyard: [], moveNumber: 20, ...extra,
  };
}

interface Puzzle {
  name: string;
  view: PlayerView;
  /** The move must be one of these… */
  best?: Action[];
  /** …or must not be any of these. */
  avoid?: (a: Action) => boolean;
  depth?: number;
  /** A known weakness of the current model: the test expects the wrong move (and flags when it gets fixed). */
  fails?: true;
}

const PUZZLES: Puzzle[] = [
  {
    name: 'Avenger takes the +3 while behind instead of saving the strike',
    view: position({ 0: P('blue', '3'), 35: P('red', '3') }, { chars: { blue: 'avenger', red: 'jack' }, scores: { blue: 10, red: 14 } }, null),
    best: [{ type: 'ability', kind: 'strike', i: -1 }],
  },
  {
    name: 'Gargoyle freezes the enemy 8 that would take a trapped 5',
    // The red 8 attacks the blue 5 along column A; the 5 can only step to A2, still on that column
    view: position({ 0: P('blue', '5'), 1: H, 12: P('red', '8'), 29: P('blue', '1'), 33: P('red', '1') },
      { chars: { blue: 'gargoyle', red: 'jack' } }, null),
    best: [{ type: 'ability', kind: 'stone', i: 12 }, { type: 'ability', kind: 'stone', i: 0 }],
  },
  {
    name: 'takes a free piece',
    view: position({ 0: P('blue', '8'), 3: P('red', '5') }, {}, null),
    best: [{ type: 'attack', from: 0, to: 3 }],
  },
  {
    name: 'does not miss the winning capture',
    view: position({ 0: P('blue', '3'), 2: P('red', '3'), 30: P('blue', '8'), 33: P('red', '5', { shield: 2 }) },
      { scores: { blue: 36, red: 30 } }, null),
    best: [{ type: 'attack', from: 0, to: 2 }],
  },
  {
    name: 'moves a piece out of danger instead of hanging it',
    view: position({ 14: P('blue', '5'), 2: P('red', '8'), 35: P('blue', '1'), 34: P('red', '1') }, {}, null),
    best: [{ type: 'move', from: 14, to: 13 }, { type: 'move', from: 14, to: 15 }],
  },
  {
    name: 'does not capture into a recapture (quiescence)',
    // Taking the 3 with the 5 lets the red 8 take the 5 back along the row
    view: position({ 0: P('blue', '5'), 2: P('red', '3'), 5: P('red', '8'), 30: P('blue', '1'), 35: P('red', '1') }, {}, null),
    avoid: a => a.type === 'attack' && a.from === 0 && a.to === 2,
  },
  {
    name: 'Defender: no shield on a trapped cheap piece (it only delays the capture)',
    // Blue 3 is boxed in by face-down cards next to a red 5: a shield just costs the cooldown
    view: position({ 14: P('blue', '3'), 15: P('red', '5') }, { chars: { blue: 'defender', red: 'jack' } }),
    avoid: a => a.type === 'ability' && a.kind === 'shield' && a.i === 14,
  },
  {
    name: 'final countdown: on a tie the last mover loses, so it must score',
    // One half-move left and blue makes it: a quiet move loses on the tie, the capture wins
    view: position({ 0: P('blue', '5'), 3: P('red', '1'), 20: P('blue', '2'), 35: P('red', '3') },
      { scores: { blue: 20, red: 20 }, countdown: 1 }, null),
    best: [{ type: 'attack', from: 0, to: 3 }],
  },
  {
    name: 'final countdown: behind by 1 on the last move — a 1-point capture ties and loses, take the 3',
    view: position({ 0: P('blue', '5'), 3: P('red', '1'), 30: P('blue', '8'), 33: P('red', '3') },
      { scores: { blue: 20, red: 21 }, countdown: 1 }, null),
    best: [{ type: 'attack', from: 30, to: 33 }],
  },
  {
    name: 'keeps the M in hand: no placement next to a red 8 line, save the attacked 3 instead',
    // From a real game: blue 3 at B4 is attacked by the red 5 at C4; blue placed its M at A3,
    // where the red 8 at C3 takes it for free. The 3 should step away (B4→B5, also eyeing the red 1).
    view: position({
      0: P('blue', '2'), 1: H, 2: P('red', '3'), 3: H, 4: P('red', '1'), 5: P('blue', '5'),
      6: H, 7: P('blue', '2'), 8: H, 9: H, 11: P('red', '3'),
      14: P('red', '8'), 15: H, 16: H,
      19: P('blue', '3'), 20: P('red', '5'), 21: P('red', '2'), 22: H,
      26: P('red', '1'), 27: H, 28: P('red', '1'),
      31: H, 32: H, 33: P('red', '5'), 34: H, 35: P('red', '8'),
    }, {
      scores: { blue: 14, red: 13 }, hand: { blue: 1, red: 1 }, cooldown: { blue: 0, red: 6 },
      chars: { blue: 'jack', red: 'defender' }, moveNumber: 50,
      graveyard: [{ owner: 'blue', value: '5' }, { owner: 'blue', value: '8' }, { owner: 'red', value: '1' },
        { owner: 'red', value: '2' }, { owner: 'red', value: '2' }, { owner: 'red', value: '3' },
        { owner: null, value: 'G' }, { owner: null, value: 'G' }],
    }, null),
    avoid: a => a.type === 'place',
  },
  {
    name: 'does not give the M away: a recapture that walks the 8 into a trap is no gain',
    // From a real game (colors swapped, blue is the AI): an M at B2 hits the red 5, but after 5×M and 8×5
    // the blue 8 at B2 is lost — the red 1 steps to C2 and every flight cell is covered by a red 8
    view: position({
      0: P('blue', '8'), 1: H, 2: P('red', '1'), 4: H, 5: P('red', '2'),
      6: H, 8: P('red', '5'), 9: H, 11: P('blue', '5'),
      12: P('red', '8'), 14: P('red', '8'), 15: P('red', '1'),
      18: H, 19: P('blue', '8'), 20: H, 21: H, 22: H, 23: H,
      24: H, 26: H, 27: P('blue', '1'), 28: H, 29: P('blue', '1'),
      30: H, 31: H, 32: P('blue', '3'), 33: H, 34: H, 35: H,
    }, {
      scores: { blue: 12, red: 6 }, hand: { blue: 1, red: 0 }, cooldown: { blue: 5, red: 0 },
      chars: { blue: 'necromancer', red: 'avenger' }, moveNumber: 30,
      graveyard: [{ owner: null, value: 'G' }, { owner: null, value: 'G' }, { owner: null, value: 'G' },
        { owner: null, value: 'G' }, { owner: 'red', value: '3' }, { owner: 'red', value: '3' }],
    }, null),
    avoid: a => a.type === 'place' && a.i === 7,
    // At depth 3 the last ply is the AI's own, so the trap is still past the horizon. Solved by the root check of
    // sacrifices (c.sacCheck): the M placement gives a piece away, so the best moves are searched one ply deeper.
  },
];

function solve(model: ModelId, p: Puzzle): Action {
  const bot = createBot('blue', 'hard', { model, random: () => 0.5, depth: p.depth ?? 3 });
  bot.observe(p.view, []);
  return bot.chooseAction(p.view);
}

describe(`puzzles (model ${STABLE_MODEL})`, () => {
  for (const p of PUZZLES) {
    (p.fails ? it.fails : it)(p.name, () => {
      const a = solve(STABLE_MODEL, p);
      if (p.best) expect(p.best).toContainEqual(a);
      if (p.avoid) expect(p.avoid(a)).toBe(false);
    });
  }
});

// Puzzles straight from game records in games/: the position before a move, with everything the AI
// knew there (it is fed every view and event of the game up to that move, like `npm run replay -- --think`).
interface RecordPuzzle {
  name: string;
  /** A record from games/ (imported above). */
  game: unknown;
  /** The move (1-based, as in `npm run replay`) to play. */
  move: number;
  avoid: (a: Action) => boolean;
  depth: number;
}

const RECORD_PUZZLES: RecordPuzzle[] = [
  {
    name: 'horizon effect: no 1 walked next to an enemy 8 only to delay a loss',
    // Blue (Gravedigger) played C3→C2: the red 8 at B2 just took the 1, and the loss it was meant to delay
    // (a red flip of F2 and E2×F2) came anyway. Depth 5 alone picks the sacrifice; depth 6 doesn't.
    game: gameUs2y, move: 47, depth: 5,
    avoid: a => a.type === 'move' && a.from === 14 && a.to === 8,
  },
  {
    name: 'horizon effect: no M placed where it is taken for nothing',
    // Red (Swapper) placed its M at E4 next to the blue 8, to take the blue 2 at A3 with its 8 after the forced
    // recapture: at depth 3 the refutation (the blue M placed at A4 traps that 8) is past the horizon.
    game: game76gz, move: 24, depth: 3,
    avoid: a => a.type === 'place' && a.i === 22,
  },
];

function solveRecord(model: ModelId, p: RecordPuzzle): Action {
  const rec = p.game as GameRecord;
  const { states, events } = replayRecord(rec);
  const me = rec.moves[p.move - 1].p;
  const bot = createBot(me, 'hard', { model, random: () => 0.5, depth: p.depth });
  bot.observe(getPlayerView(states[0], me), []);
  for (let k = 0; k < p.move - 1; k++) bot.observe(getPlayerView(states[k + 1], me), redactEvents(events[k], me));
  return bot.chooseAction(getPlayerView(states[p.move - 1], me));
}

describe(`puzzles from game records (model ${STABLE_MODEL})`, () => {
  for (const p of RECORD_PUZZLES) {
    it(p.name, () => {
      expect(p.avoid(solveRecord(STABLE_MODEL, p))).toBe(false);
    }, 30_000);
  }
});
