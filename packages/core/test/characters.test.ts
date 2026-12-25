import { describe, expect, it } from 'vitest';
import {
  BIT, DEFAULT_RULES, JESTER_ABILITIES, NO_TARGET, abilityTargets, applyAction, applyRaw, attackTargets, canBeat, createGame,
  currentAbility, getPlayerView, listActions, moveTargets, piecePoints, strength,
} from '../src';
import type { Cell, CharacterId, GameCore, Piece, Player } from '../src';

const P = (owner: Player, value: Piece['value'], extra: Partial<Piece> = {}): Piece =>
  ({ faceUp: true, owner, value, ...extra });
const HIDDEN = (owner: Player | null, value: Piece['value'] | 'G'): Cell => ({ faceUp: false, owner, value });

function game(cells: Record<number, Cell>, blue: CharacterId, extra: Partial<GameCore> = {}): GameCore {
  const board: Cell[] = new Array(36).fill(null);
  for (const [i, c] of Object.entries(cells)) board[+i] = c;
  return {
    rules: DEFAULT_RULES, board, turn: 'blue',
    scores: { blue: 0, red: 0 }, hand: { blue: 0, red: 0 }, mines: new Array(36).fill(0),
    cooldown: { blue: 0, red: 0 }, quiet: { blue: 0, red: 0 }, countdown: 0, recent: { blue: [], red: [] },
    chars: { blue, red: 'jack' }, result: null, graveyard: [], ...extra,
  };
}

/** Red makes a harmless move with its piece on cell 35 / 34. */
const redPass = (g: GameCore): void => {
  applyRaw(g, g.board[35] ? { type: 'move', from: 35, to: 29 } : { type: 'move', from: 29, to: 35 });
};

describe('Swapper', () => {
  it('swaps any two neighbouring cards, effects travel with them', () => {
    const g = game({ 0: P('blue', '1'), 1: P('red', '8', { curse: 1 }), 6: HIDDEN('red', '5') }, 'swapper');
    applyRaw(g, { type: 'ability', kind: 'swap', i: 0, j: 1 });
    expect(g.board[0]).toMatchObject({ owner: 'red', value: '8', curse: 1 });
    expect(g.board[1]).toMatchObject({ owner: 'blue', value: '1' });
  });

  it('can swap face-down cards without revealing them', () => {
    const g = game({ 0: HIDDEN('red', '5'), 6: P('blue', '2') }, 'swapper');
    applyRaw(g, { type: 'ability', kind: 'swap', i: 0, j: 6 });
    expect(g.board[6]).toEqual(HIDDEN('red', '5'));
    expect(g.board[0]).toMatchObject({ value: '2' });
  });

  it('lists each neighbouring pair once, never empty cells or stone cards', () => {
    const g = game({ 0: P('blue', '1'), 1: P('red', '2'), 2: P('red', '3', { stone: 3 }), 7: P('red', '5') }, 'swapper');
    const swaps = listActions(g, 'blue').filter(a => a.type === 'ability');
    expect(swaps).toEqual([
      { type: 'ability', kind: 'swap', i: 0, j: 1 },
      { type: 'ability', kind: 'swap', i: 1, j: 7 },
    ]);
  });
});

describe('Runner', () => {
  it('the card runs at once to any empty cell reachable along a free path, not through cards', () => {
    const g = game({ 0: P('blue', '2'), 1: P('red', '8'), 35: P('red', '1') }, 'runner');
    const runs = listActions(g, 'blue').filter(a => a.type === 'ability');
    const to = runs.map(a => (a as { j: number }).j);
    expect(runs.every(a => a.type === 'ability' && a.i === 0)).toBe(true);
    expect(to).toContain(6);
    expect(to).toContain(34);      // far corner area via column A and the bottom rows
    expect(to).not.toContain(1);   // occupied
    expect(to.length).toBe(36 - 3); // every empty cell is reachable
    const ev = applyRaw(g, { type: 'ability', kind: 'haste', i: 0, j: 34 });
    expect(g.board[0]).toBeNull();
    expect(g.board[34]).toMatchObject({ owner: 'blue', value: '2' });
    expect(ev).toContainEqual(expect.objectContaining({ t: 'ability', kind: 'haste', i: 0, j: 34 }));
    expect(g.quiet.blue).toBe(1);   // a run is a quiet move
  });

  it('mines only matter where it stops', () => {
    const g = game({ 0: P('blue', '5'), 35: P('red', '1') }, 'runner');
    g.mines[1] = BIT.red;
    applyRaw(g, { type: 'ability', kind: 'haste', i: 0, j: 2 });   // passes over the mine on 1
    expect(g.board[2]).toMatchObject({ value: '5' });
    expect(g.mines[1]).toBe(BIT.red);
    g.turn = 'blue';
    g.cooldown.blue = 0;
    g.mines[3] = BIT.red;
    applyRaw(g, { type: 'ability', kind: 'haste', i: 2, j: 3 });
    expect(g.board[3]).toBeNull();
    expect(g.scores.red).toBe(5);
  });

  it('stone cards and cards with no empty neighbour cannot run', () => {
    const g = game({ 0: P('blue', '5', { stone: 2 }), 7: P('blue', '3'), 1: P('red', '1'), 6: P('red', '1'), 8: P('red', '2'), 13: P('red', '2'), 35: P('red', '8') }, 'runner');
    expect(abilityTargets(g, 'blue')).toEqual([]);
  });
});

describe('Necromancer', () => {
  it('summons an own 3 on an empty cell; capturing it gives 3 points, no graveyard entry', () => {
    const g = game({ 0: P('red', '5'), 35: P('red', '1') }, 'necromancer');
    applyRaw(g, { type: 'ability', kind: 'summon', i: 12 });
    expect(g.board[12]).toEqual({ faceUp: true, owner: 'blue', value: '3', summoned: true });
    applyRaw(g, { type: 'attack', from: 0, to: 12 });
    expect(g.scores.red).toBe(3);
    expect(g.graveyard).toEqual([]);
  });

  it('a summoned card on an enemy mine blows up', () => {
    const g = game({}, 'necromancer');
    g.mines[7] = BIT.red;
    applyRaw(g, { type: 'ability', kind: 'summon', i: 7 });
    expect(g.board[7]).toBeNull();
    expect(g.scores.red).toBe(3);
    expect(g.quiet.blue).toBe(0);
  });
});

describe('Avenger', () => {
  it('adds 3 points to the Avenger, the opponent keeps its points', () => {
    const g = game({}, 'avenger', { scores: { blue: 5, red: 12 } });
    expect(abilityTargets(g, 'blue')).toEqual([NO_TARGET]);
    const ev = applyRaw(g, { type: 'ability', kind: 'strike', i: NO_TARGET });
    expect(g.scores).toEqual({ blue: 8, red: 12 });
    expect(ev).toContainEqual({ t: 'ability', p: 'blue', kind: 'strike', pts: 3 });
  });

  it('only while behind: not on a tie (nor at 0:0), not while leading', () => {
    expect(abilityTargets(game({}, 'avenger', { scores: { blue: 3, red: 4 } }), 'blue')).toEqual([NO_TARGET]);
    expect(abilityTargets(game({}, 'avenger', { scores: { blue: 4, red: 4 } }), 'blue')).toEqual([]);
    expect(abilityTargets(game({}, 'avenger'), 'blue')).toEqual([]);
    expect(abilityTargets(game({}, 'avenger', { scores: { blue: 5, red: 4 } }), 'blue')).toEqual([]);
  });

  it('can win the game by reaching 39', () => {
    const g = game({}, 'avenger', { scores: { blue: 36, red: 38 } });
    applyRaw(g, { type: 'ability', kind: 'strike', i: NO_TARGET });
    expect(g.result).toEqual({ winner: 'blue', reason: 'score' });
  });
});

describe('Gargoyle', () => {
  it('a stone card cannot move, attack or be captured, but blocks lines', () => {
    const g = game({ 0: P('blue', '2'), 2: P('red', '1'), 12: P('red', '8'), 18: P('blue', '1') }, 'gargoyle');
    applyRaw(g, { type: 'ability', kind: 'stone', i: 0 });
    expect(moveTargets(g.board, 0)).toEqual([]);
    expect(attackTargets(g.board, 0)).toEqual([]);
    expect(attackTargets(g.board, 2)).toEqual([]);      // red 1 can't capture the stone 2
    expect(attackTargets(g.board, 12)).toEqual([18]);  // the stone card is not a target
  });

  it('can target any face-up card, own or enemy', () => {
    const g = game({ 0: P('blue', '2'), 2: P('red', '1'), 3: HIDDEN('red', '5') }, 'gargoyle');
    expect(abilityTargets(g, 'blue')).toEqual([0, 2]);
  });

  it('own card: lasts 3 opponent turns', () => {
    const g = game({ 0: P('blue', '2'), 5: P('blue', '1'), 35: P('red', '1') }, 'gargoyle');
    applyRaw(g, { type: 'ability', kind: 'stone', i: 0 });
    const left: number[] = [];
    for (let k = 0; k < 3; k++) {
      redPass(g);
      left.push((g.board[0] as Piece).stone ?? 0);
      applyRaw(g, g.board[5] ? { type: 'move', from: 5, to: 11 } : { type: 'move', from: 11, to: 5 });
    }
    expect(left).toEqual([2, 1, 0]);
    expect(moveTargets(g.board, 0).length).toBeGreaterThan(0);
  });

  it('enemy card: frozen for 3 of its owner\'s turns and cannot be captured meanwhile', () => {
    const g = game({ 0: P('blue', '8'), 2: P('red', '5'), 5: P('blue', '1'), 35: P('red', '1') }, 'gargoyle');
    applyRaw(g, { type: 'ability', kind: 'stone', i: 2 });
    expect(g.board[2]).toMatchObject({ stone: 3, stoneBy: 'blue' });
    for (let k = 0; k < 3; k++) {
      expect(listActions(g, 'red').some(a => (a.type === 'move' || a.type === 'attack') && a.from === 2)).toBe(false);
      expect(attackTargets(g.board, 0)).not.toContain(2);
      redPass(g);
      if (k < 2) expect(attackTargets(g.board, 0)).not.toContain(2);
      applyRaw(g, g.board[5] ? { type: 'move', from: 5, to: 11 } : { type: 'move', from: 11, to: 5 });
    }
    expect((g.board[2] as Piece).stone).toBe(0);
    expect(attackTargets(g.board, 0)).toContain(2);   // free again after the owner's 3rd turn
  });
});

describe('Miner: mine lifetime', () => {
  const withTimers = (g: GameCore): GameCore =>
    ({ ...g, mineTurns: { blue: new Array(36).fill(0), red: new Array(36).fill(0) } });

  it('a mine lives 10 own turns of the Miner, then blows up by itself (public event)', () => {
    const g = withTimers(game({ 5: P('blue', '1'), 35: P('red', '1') }, 'miner'));
    applyRaw(g, { type: 'ability', kind: 'mine', i: 20 });
    expect(g.mineTurns!.blue[20]).toBe(10);
    let gone = -1;
    for (let k = 1; k <= 10; k++) {
      redPass(g);
      const ev = applyRaw(g, g.board[5] ? { type: 'move', from: 5, to: 11 } : { type: 'move', from: 11, to: 5 });
      if (ev.some(e => e.t === 'mineGone' && e.p === 'blue' && e.i === 20)) gone = k;
    }
    expect(gone).toBe(10);
    expect(g.mines[20]).toBe(0);
    expect(g.mineTurns!.blue[20]).toBe(0);
  });

  it('a triggered mine clears its timer', () => {
    const g = withTimers(game({ 21: P('red', '5'), 35: P('red', '1') }, 'miner'));
    applyRaw(g, { type: 'ability', kind: 'mine', i: 20 });
    applyRaw(g, { type: 'move', from: 21, to: 20 });
    expect(g.scores.blue).toBe(5);
    expect(g.mineTurns!.blue[20]).toBe(0);
  });
});

describe('Monk', () => {
  it('blesses an own card: +3 strength for 5 own turns (not counting the turn given), points unchanged', () => {
    const g = game({ 0: P('blue', '3'), 2: P('red', '5'), 35: P('red', '1') }, 'monk');
    expect(abilityTargets(g, 'blue')).toEqual([0]);
    applyRaw(g, { type: 'ability', kind: 'bless', i: 0 });
    const c = g.board[0] as Piece;
    expect(c.bless).toBe(5);
    expect(strength(c)).toBe(6);
    expect(piecePoints(c, DEFAULT_RULES)).toBe(3);
    expect(attackTargets(g.board, 0)).toEqual([2]);   // a blessed 3 beats a 5
    const left: number[] = [];
    for (let k = 0; k < 5; k++) {
      redPass(g);
      applyRaw(g, g.board[0] ? { type: 'move', from: 0, to: 6 } : { type: 'move', from: 6, to: 0 });
      left.push(((g.board[0] ?? g.board[6]) as Piece).bless ?? 0);
    }
    expect(left).toEqual([4, 3, 2, 1, 0]);
  });

  it('not on M or an already blessed card', () => {
    const g = game({ 0: P('blue', 'M'), 1: P('blue', '2', { bless: 3 }), 2: P('blue', '8') }, 'monk');
    expect(abilityTargets(g, 'blue')).toEqual([2]);
  });

  it('a 1 still beats a blessed 8', () => {
    expect(canBeat(P('red', '1'), P('blue', '8', { bless: 2 }))).toBe(true);
    expect(canBeat(P('red', '8'), P('blue', '5', { bless: 2 }))).toBe(true);
    expect(canBeat(P('red', '5'), P('blue', '5', { bless: 2 }))).toBe(false);
  });

  it('on a cursed card only lifts the curse', () => {
    const g = game({ 0: P('blue', '5', { curse: 1, curseTurns: 3 }) }, 'monk');
    applyRaw(g, { type: 'ability', kind: 'bless', i: 0 });
    const c = g.board[0] as Piece;
    expect(c.curse ?? 0).toBe(0);
    expect(c.bless ?? 0).toBe(0);
    expect(strength(c)).toBe(5);
  });

  it('the Witch on a blessed card only lifts the blessing (even on a blessed 1)', () => {
    const g = game({ 0: P('blue', '3'), 4: P('red', '1', { bless: 3 }), 5: P('red', '1') }, 'witch');
    expect(abilityTargets(g, 'blue')).toEqual([4]);
    applyRaw(g, { type: 'ability', kind: 'curse', i: 4 });
    const c = g.board[4] as Piece;
    expect(c.bless ?? 0).toBe(0);
    expect(c.curse ?? 0).toBe(0);
    expect(strength(c)).toBe(1);
  });

  it('capturing a blessed card scores its printed value', () => {
    const g = game({ 0: P('blue', 'M'), 5: P('red', '8', { bless: 2 }) }, 'jack');
    applyRaw(g, { type: 'attack', from: 0, to: 5 });
    expect(g.scores.blue).toBe(8);
  });
});

describe('Gravedigger', () => {
  it('turns face-up cards of a 2×2 area face down; stone and summoned cards stay', () => {
    const g = game({
      0: P('blue', '5', { shield: 3 }), 1: P('red', '8', { curse: 1, curseTurns: 2 }),
      6: P('red', '3', { summoned: true }), 7: HIDDEN('red', '2'), 2: P('red', '1'),
    }, 'gravedigger');
    applyRaw(g, { type: 'ability', kind: 'conceal', i: 0 });
    expect(g.board[0]).toMatchObject({ faceUp: false, owner: 'blue', value: '5', effects: { owner: 'blue', shield: 3 } });
    expect(g.board[1]).toMatchObject({ faceUp: false, owner: 'red', value: '8', effects: { owner: 'red', curse: 1 } });
    expect(g.board[6]).toMatchObject({ faceUp: true, summoned: true });
    expect(g.board[7]).toEqual(HIDDEN('red', '2'));
    expect(g.board[2]).toMatchObject({ faceUp: true });
    // A face-down card can't be attacked, but can be flipped back
    expect(attackTargets(g.board, 2)).toEqual([]);
    expect(listActions(g, 'red')).toContainEqual({ type: 'flip', i: 1 });
  });

  it('effects keep counting down face down and come back with what is left when flipped', () => {
    const g = game({ 0: P('blue', '5', { shield: 5 }), 1: P('red', '8', { curse: 1, curseTurns: 5 }), 35: P('red', '1') }, 'gravedigger');
    applyRaw(g, { type: 'ability', kind: 'conceal', i: 0 });   // blue's turn: red's curse doesn't tick
    applyRaw(g, { type: 'move', from: 35, to: 29 });              // red's turn: blue's shield and red's curse tick
    expect(g.board[0]).toMatchObject({ effects: { shield: 4 } });
    expect(g.board[1]).toMatchObject({ effects: { curse: 1, curseTurns: 4 } });
    applyRaw(g, { type: 'flip', i: 1 });                          // blue flips the red 8 back
    expect(g.board[1]).toMatchObject({ faceUp: true, owner: 'red', value: '8', curse: 1, curseTurns: 4 });
    expect(strength(g.board[1] as Piece)).toBe(7);
  });

  it('an effect that runs out face down is gone', () => {
    const g = game({ 0: P('blue', '5', { shield: 1 }), 35: P('red', '1') }, 'gravedigger');
    applyRaw(g, { type: 'ability', kind: 'conceal', i: 0 });
    applyRaw(g, { type: 'move', from: 35, to: 29 });
    expect(g.board[0]).toEqual({ faceUp: false, owner: 'blue', value: '5', known: 'blue5' });
  });

  it('players see the kept effects, not the card', () => {
    const g = createGame({ chars: { blue: 'gravedigger', red: 'jack' }, seed: 3 });
    g.board[0] = P('red', '5', { poison: 3 });
    applyAction(g, { type: 'ability', kind: 'conceal', i: 0 });
    // (the poison already counted blue's turn)
    const seen = getPlayerView(g, 'red').board[0]!;
    expect(seen).toMatchObject({ faceUp: false, effects: { owner: 'red', poison: 2 } });
    expect('value' in seen || 'known' in seen).toBe(false);
  });

  it('only areas with a card it can turn face down are targets', () => {
    const g = game({ 0: P('blue', '5', { stone: 2 }), 35: P('red', '1') }, 'gravedigger');
    expect(abilityTargets(g, 'blue')).toEqual([28]);
  });

  it('a concealed M goes to its owner\'s hand when flipped', () => {
    const g = game({ 0: P('red', 'M'), 35: P('red', '1') }, 'gravedigger');
    applyRaw(g, { type: 'ability', kind: 'conceal', i: 0 });
    applyRaw(g, { type: 'flip', i: 0 });
    expect(g.hand.red).toBe(1);
    expect(g.board[0]).toBeNull();
  });

  it('players see a concealed card as an ordinary face-down card', () => {
    const s = createGame({ chars: { blue: 'gravedigger', red: 'jack' }, seed: 7 });
    const i = s.board.findIndex(c => c && !c.faceUp && c.value !== 'G' && c.value !== 'M');
    applyAction(s, { type: 'flip', i });
    applyAction(s, listActions(s, 'red').find(a => a.type === 'flip')!);
    const corner = Math.min(i % 6, 4) + 6 * Math.min(Math.floor(i / 6), 4);
    applyAction(s, { type: 'ability', kind: 'conceal', i: corner });
    expect(s.board[i]).toMatchObject({ faceUp: false });
    expect(getPlayerView(s, 'red').board[i]).toEqual({ faceUp: false });
  });
});

describe('Jester', () => {
  it('starts with a random ability of another character (never none)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = createGame({ chars: { blue: 'jester', red: 'jester' }, seed });
      for (const p of ['blue', 'red'] as const) expect(JESTER_ABILITIES).toContain(currentAbility(g, p));
    }
    expect(JESTER_ABILITIES).not.toContain(null);
    expect(JESTER_ABILITIES).toHaveLength(15);
  });

  it('a ready ability changes after its own move about half the time, never to the same one', () => {
    let changes = 0, turns = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const s = createGame({ chars: { blue: 'jack', red: 'jester' }, seed });
      for (let k = 0; k < 10 && !s.result; k++) {
        // The opponent's move never changes it
        const before = currentAbility(s, 'red');
        expect(applyAction(s, listActions(s, 'blue').find(a => a.type === 'flip')!).some(e => e.t === 'jester')).toBe(false);
        expect(currentAbility(s, 'red')).toBe(before);
        if (s.result) break;
        const ev = applyAction(s, listActions(s, 'red').find(a => a.type === 'flip')!);
        turns++;
        const ch = ev.find(e => e.t === 'jester');
        if (ch) {
          changes++;
          expect(ch).toMatchObject({ p: 'red', kind: currentAbility(s, 'red') });
          expect(currentAbility(s, 'red')).not.toBe(before);
        } else expect(currentAbility(s, 'red')).toBe(before);
      }
    }
    expect(changes / turns).toBeGreaterThan(0.3);
    expect(changes / turns).toBeLessThan(0.7);
  });

  it('does not change during the cooldown, and uses the current ability', () => {
    const s = createGame({ chars: { blue: 'jester', red: 'jack' }, seed: 11 });
    s.jester = { blue: 'strike' };
    s.scores.red = 5;
    const ev = applyAction(s, { type: 'ability', kind: 'strike', i: NO_TARGET });
    expect(ev).toContainEqual({ t: 'ability', p: 'blue', kind: 'strike', pts: 3 });
    expect(ev.some(e => e.t === 'jester')).toBe(false);
    for (let k = 0; k < 12 && !s.result; k++) {
      applyAction(s, listActions(s, 'red').find(a => a.type === 'flip')!);
      if (s.result) break;
      expect(applyAction(s, listActions(s, 'blue').find(a => a.type === 'flip')!).some(e => e.t === 'jester')).toBe(false);
      expect(currentAbility(s, 'blue')).toBe('strike');
    }
  });

  it('is deterministic for a seed', () => {
    const run = () => {
      const s = createGame({ chars: { blue: 'jack', red: 'jester' }, seed: 42 });
      const seen: string[] = [];
      for (let k = 0; k < 12 && !s.result; k++) {
        applyAction(s, listActions(s, s.turn).find(a => a.type === 'flip')!);
        seen.push(currentAbility(s, 'red')!);
      }
      return seen;
    };
    expect(run()).toEqual(run());
  });
});

describe('Kamikaze', () => {
  it('beats any card; after a capture it destroys itself and the opponent scores it', () => {
    const g = game({ 0: P('blue', '2'), 3: P('red', '8'), 35: P('red', '1') }, 'kamikaze');
    expect(attackTargets(g.board, 0)).toEqual([]);
    applyRaw(g, { type: 'ability', kind: 'kamikaze', i: 0 });
    expect((g.board[0] as Piece).kamikaze).toBe(3);
    redPass(g);
    expect(attackTargets(g.board, 0)).toEqual([3]);
    const ev = applyRaw(g, { type: 'attack', from: 0, to: 3 });
    expect(g.scores).toEqual({ blue: 8, red: 2 });
    expect(g.board[3]).toBeNull();
    expect(g.board[0]).toBeNull();
    expect(ev).toContainEqual(expect.objectContaining({ t: 'kamikaze', p: 'blue', i: 3, pts: 2 }));
    expect(g.graveyard).toEqual([{ owner: 'red', value: '8' }, { owner: 'blue', value: '2' }]);
  });

  it('an attack reflected by a shield destroys it too', () => {
    const g = game({ 0: P('blue', '5', { kamikaze: 2 }), 3: P('red', '8', { shield: 2 }) }, 'jack');
    applyRaw(g, { type: 'attack', from: 0, to: 3 });
    expect(g.board[0]).toBeNull();
    expect(g.board[3]).toMatchObject({ value: '8', shield: 0 });
    expect(g.scores.red).toBe(5);
  });

  it('a poisoned victim kills it once (no double points)', () => {
    const g = game({ 0: P('blue', '5', { kamikaze: 2 }), 3: P('red', '8', { poison: 2 }) }, 'jack');
    applyRaw(g, { type: 'attack', from: 0, to: 3 });
    expect(g.scores).toEqual({ blue: 8, red: 5 });
  });

  it('destroys itself at the end of its owner\'s 3rd turn after the buff', () => {
    const g = game({ 0: P('blue', '3'), 5: P('blue', '1'), 35: P('red', '1') }, 'kamikaze');
    applyRaw(g, { type: 'ability', kind: 'kamikaze', i: 0 });
    const left: number[] = [];
    let boom = -1;
    for (let k = 1; k <= 3; k++) {
      redPass(g);
      const ev = applyRaw(g, g.board[5] ? { type: 'move', from: 5, to: 11 } : { type: 'move', from: 11, to: 5 });
      left.push((g.board[0] as Piece | null)?.kamikaze ?? 0);
      if (ev.some(e => e.t === 'kamikaze')) boom = k;
    }
    expect(left).toEqual([2, 1, 0]);
    expect(boom).toBe(3);
    expect(g.board[0]).toBeNull();
    expect(g.scores.red).toBe(3);
  });

  it('not on M or an already kamikaze card', () => {
    const g = game({ 0: P('blue', 'M'), 1: P('blue', '2', { kamikaze: 1 }), 2: P('blue', '8') }, 'kamikaze');
    expect(abilityTargets(g, 'blue')).toEqual([2]);
  });

  it('a concealed Kamikaze card keeps counting down and destroys itself face down', () => {
    const g = game({ 0: P('blue', '5', { kamikaze: 1 }), 35: P('red', '1') }, 'gravedigger');
    applyRaw(g, { type: 'ability', kind: 'conceal', i: 0 });   // blue's turn: the kamikaze ticks to 0
    expect(g.board[0]).toBeNull();
    expect(g.scores.red).toBe(5);
  });
});

describe('Escaper', () => {
  it('turns its card face down and swaps it with a random face-down card (effects are lost)', () => {
    const s = createGame({ chars: { blue: 'escaper', red: 'jack' }, seed: 9 });
    s.board[0] = P('blue', '8', { shield: 3 });
    const before = s.board.map(c => (c && !c.faceUp ? `${c.owner}${c.value}` : null));
    const ev = applyAction(s, { type: 'ability', kind: 'escape', i: 0 });
    expect(ev).toContainEqual(expect.objectContaining({ t: 'ability', kind: 'escape', i: 0 }));
    expect(s.board[0]).toMatchObject({ faceUp: false });
    const j = s.board.findIndex((c, k) => k !== 0 && c && !c.faceUp && c.owner === 'blue' && c.value === '8' && before[k] !== 'blue8');
    expect(j).toBeGreaterThan(0);
    expect(s.board[j]).toEqual({ faceUp: false, owner: 'blue', value: '8' });
    expect(`${(s.board[0] as { owner: string }).owner}${(s.board[0] as { value: string }).value}`).toBe(before[j]);
    // Nobody sees where it went
    expect(getPlayerView(s, 'blue').board[j]).toEqual({ faceUp: false });
    expect(getPlayerView(s, 'blue').board[0]).toEqual({ faceUp: false });
  });

  it('with no face-down card it just turns face down', () => {
    const g = game({ 0: P('blue', '5', { poison: 2 }), 35: P('red', '1') }, 'escaper');
    applyRaw(g, { type: 'ability', kind: 'escape', i: 0 }, { rng: () => 0.5 });
    expect(g.board[0]).toEqual({ faceUp: false, owner: 'blue', value: '5' });
  });

  it('not on stone or summoned cards; an escaped M goes to the hand when found', () => {
    const g = game({ 0: P('blue', '5', { stone: 2 }), 1: P('blue', '3', { summoned: true }), 2: P('blue', 'M'), 35: P('red', '1') }, 'escaper');
    expect(abilityTargets(g, 'blue')).toEqual([2]);
    applyRaw(g, { type: 'ability', kind: 'escape', i: 2 });
    applyRaw(g, { type: 'flip', i: 2 });
    expect(g.hand.blue).toBe(1);
  });
});

describe('Jumper', () => {
  it('jumps two cells over any cell onto an empty cell', () => {
    const g = game({ 0: P('blue', '2'), 1: HIDDEN('red', '8'), 6: P('red', '1'), 35: P('red', '1') }, 'jumper');
    const jumps = listActions(g, 'blue').filter(a => a.type === 'ability');
    expect(jumps).toEqual([{ type: 'ability', kind: 'jump', i: 0, j: 2 }, { type: 'ability', kind: 'jump', i: 0, j: 12 }]);
    applyRaw(g, { type: 'ability', kind: 'jump', i: 0, j: 2 });
    expect(g.board[0]).toBeNull();
    expect(g.board[2]).toMatchObject({ owner: 'blue', value: '2' });
  });

  it('captures an enemy it beats by jumping onto it (a loud move); not one it can\'t beat', () => {
    const g = game({ 0: P('blue', '5'), 1: P('blue', '1'), 2: P('red', '3'), 12: P('red', '8') }, 'jumper');
    // From cell 0: over the own 1 onto the red 3 (beats it); not down onto the red 8
    expect(listActions(g, 'blue').filter(a => a.type === 'ability' && a.i === 0)).toEqual([{ type: 'ability', kind: 'jump', i: 0, j: 2 }]);
    g.quiet.blue = 4;
    applyRaw(g, { type: 'ability', kind: 'jump', i: 0, j: 2 });
    expect(g.board[2]).toMatchObject({ owner: 'blue', value: '5' });
    expect(g.scores.blue).toBe(3);
    expect(g.quiet.blue).toBe(0);
  });

  it('a jump onto an enemy mine blows up', () => {
    const g = game({ 0: P('blue', '5') }, 'jumper');
    g.mines[2] = BIT.red;
    applyRaw(g, { type: 'ability', kind: 'jump', i: 0, j: 2 });
    expect(g.board[2]).toBeNull();
    expect(g.scores.red).toBe(5);
  });
});
