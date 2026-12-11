import { describe, expect, it } from 'vitest';
import {
  actionText, applyAction, createGame, listActions, mulberry32, newGameId, recordToJson, replayRecord, resign, startRecord, syncRecord,
} from '../src';
import type { CharacterId, GameRecord } from '../src';

/** A random-move game recorded as the client records it. */
function playRecorded(seed: number, chars: { blue: CharacterId; red: CharacterId } = { blue: 'miner', red: 'witch' }, resignAt?: number): { rec: GameRecord; final: string } {
  const g = createGame({ chars: { ...chars }, seed });
  const rec = startRecord(g, { mode: 'hotseat', players: { blue: { kind: 'human' }, red: { kind: 'human' } }, title: 'test' });
  const rnd = mulberry32(seed);
  while (!g.result && rec.moves.length < 400) {
    if (rec.moves.length === resignAt) {
      rec.moves.push({ p: g.turn, resign: true });
      resign(g, g.turn);
      break;
    }
    const acts = listActions(g, g.turn);
    const a = acts[Math.floor(rnd() * acts.length)];
    rec.moves.push({ p: g.turn, a, ai: { model: 'x', value: 1.5, depth: 2, top: [{ a, v: 1.5 }] } });
    applyAction(g, a);
  }
  syncRecord(rec, g);
  return { rec, final: JSON.stringify({ board: g.board, scores: g.scores, result: g.result, mines: g.mines }) };
}

describe('game records', () => {
  it('replaying a record reproduces the game exactly', () => {
    for (const seed of [1, 2, 3]) {
      const { rec, final } = playRecorded(seed);
      const { states, events } = replayRecord(rec);
      expect(states).toHaveLength(rec.moves.length + 1);
      expect(events).toHaveLength(rec.moves.length);
      const last = states[states.length - 1];
      expect(JSON.stringify({ board: last.board, scores: last.scores, result: last.result, mines: last.mines })).toBe(final);
      expect(states[0].moveNumber).toBe(0);
    }
  });

  it('replays the new characters exactly (Jester\'s random abilities, Monk, Gravedigger)', () => {
    for (const [seed, chars] of [[4, { blue: 'jester', red: 'monk' }], [5, { blue: 'gravedigger', red: 'jester' }]] as const) {
      const { rec, final } = playRecorded(seed, chars);
      const last = replayRecord(rec).states.at(-1)!;
      expect(JSON.stringify({ board: last.board, scores: last.scores, result: last.result, mines: last.mines })).toBe(final);
    }
  });

  it('a surrender is replayed', () => {
    const { rec } = playRecorded(5, undefined, 10);
    const { states } = replayRecord(rec);
    expect(states[states.length - 1].result?.reason).toBe('surrender');
    expect(rec.result?.reason).toBe('surrender');
  });

  it('the record keeps the layout and rules, so it does not depend on the seed', () => {
    const { rec, final } = playRecorded(7);
    const copy = { ...rec, seed: 12345 };
    const last = replayRecord(copy).states.at(-1)!;
    expect(JSON.stringify({ board: last.board, scores: last.scores, result: last.result, mines: last.mines })).toBe(final);
  });

  it('readable JSON round-trips, one move per line', () => {
    const { rec } = playRecorded(4);
    const json = recordToJson(rec);
    expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(rec)));
    expect(json.split('\n').filter(l => l.startsWith('    {"p":')).length).toBe(rec.moves.length);
  });

  it('a broken record is rejected', () => {
    const { rec } = playRecorded(1);
    const bad = { ...rec, moves: [rec.moves[1], ...rec.moves] };
    expect(() => replayRecord(bad)).toThrow();
  });

  it('ids are sortable by time and file-name safe', () => {
    const a = newGameId(new Date(2026, 11, 10, 15, 30, 12), () => 0);
    expect(a).toBe('20261210-153012-aaaa');
    expect(newGameId(new Date(2026, 11, 10, 15, 30, 13)) > a).toBe(true);
    expect(newGameId()).toMatch(/^\d{8}-\d{6}-[a-z2-9]{4}$/);
  });

  it('action notation', () => {
    expect(actionText({ type: 'flip', i: 0 })).toBe('flip A1');
    expect(actionText({ type: 'attack', from: 0, to: 6 })).toBe('A1×A2');
    expect(actionText({ type: 'ability', kind: 'swap', i: 0, j: 1 })).toBe('swap A1↔B1');
    expect(actionText({ type: 'ability', kind: 'strike', i: -1 })).toBe('strike');
  });
});
