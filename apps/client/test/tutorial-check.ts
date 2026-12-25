// Helpers for the tutorial tests: playing the scripted part and checking the layout is fair to the player.
// No vitest imports here, so a script can use it too (e.g. to search for a new layout seed).
import { RAYS, applyAction, canBeat, createGame, isLegalAction, rc } from '@manducat/core';
import type { CardIdentity, Cell, GameEvent, GameState, Piece } from '@manducat/core';
import { TUTORIAL, tutorialBotScript } from '../src/content/tutorial';

export const newGame = (layout: ReadonlyArray<CardIdentity | null> = TUTORIAL.layout): GameState =>
  createGame({ chars: { blue: 'jack', red: 'jack' }, seed: 1, layout });

/** Plays the scripted part and returns the events of every blue action. Throws on an illegal action. */
export function playScript(g: GameState): GameEvent[][] {
  const blueEvents: GameEvent[][] = [];
  const replies = tutorialBotScript(TUTORIAL);
  TUTORIAL.steps.forEach((s, k) => {
    if (!isLegalAction(g, 'blue', s.expect)) throw new Error(`step ${k + 1} is illegal`);
    blueEvents.push(applyAction(g, s.expect));
    if (k < replies.length) {
      if (!isLegalAction(g, 'red', replies[k])) throw new Error(`reply ${k + 1} is illegal`);
      applyAction(g, replies[k]);
    }
  });
  return blueEvents;
}

const asPiece = (c: Cell): Piece | null =>
  c && c.owner && c.value && c.value !== 'G' ? { faceUp: true, owner: c.owner, value: c.value } : null;

/**
 * What makes the layout unfair to the player: blue 8s (or 5s) close together (sharing a row or column,
 * or fewer than 4 steps apart), or a blue 5/8 whose first card along a row/column is a red card that beats it —
 * at the start and right after the scripted part (face-down cards counted by what they really are).
 */
export function layoutProblems(layout: ReadonlyArray<CardIdentity | null>): string[] {
  const problems: string[] = [];
  for (const v of ['8', '5'] as const) {
    const [a, b] = layout.flatMap((c, i) => (c?.owner === 'blue' && c.value === v ? [rc(i)] : []));
    if (a[0] === b[0] || a[1] === b[1] || Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 4) problems.push(`blue ${v}s are too close`);
  }
  const check = (board: readonly Cell[], when: string) => board.forEach((c, i) => {
    const me = asPiece(c);
    if (!me || me.owner !== 'blue' || (me.value !== '5' && me.value !== '8')) return;
    for (const ray of RAYS[i]) {
      const j = ray.find(k => board[k] !== null);
      const foe = j === undefined ? null : asPiece(board[j]);
      if (foe && foe.owner === 'red' && canBeat(foe, me)) problems.push(`${when}: red ${foe.value} hits blue ${me.value} at ${i}`);
    }
  });
  const g = newGame(layout);
  check(g.board, 'start');
  playScript(g);
  check(g.board, 'after script');
  return problems;
}
