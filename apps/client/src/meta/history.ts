// Game history on this device: every game's record (moves + the AI's thinking) in localStorage.
// An index of short summaries is kept separately, so the list opens without parsing every record.
import { RECORD_VERSION } from '@manducat/core';
import type { CharacterId, GameRecord, GameResult, PerPlayer } from '@manducat/core';
import { store } from './storage';

export interface GameSummary {
  id: string;
  date: string;
  title?: string;
  mode: GameRecord['mode'];
  series?: GameRecord['series'];
  chars: PerPlayer<CharacterId>;
  /** Which color the AI played (null in hot-seat and online). */
  ai: 'blue' | 'red' | null;
  /** Online: this device's color and the players' nicknames. */
  me?: 'blue' | 'red';
  names?: PerPlayer<string>;
  result: GameResult | null;
  scores: PerPlayer<number>;
  moves: number;
  /** Uploaded to GitHub (path in the repo). */
  uploaded?: string;
}

const INDEX_KEY = 'manducat.history.v1';
const RECORD_KEY = (id: string) => `manducat.game.${id}`;
/** The oldest games are dropped beyond this (and when the storage is full). */
const MAX_GAMES = 200;

export function summarize(rec: GameRecord): GameSummary {
  return {
    id: rec.id, date: rec.date, title: rec.title, mode: rec.mode, series: rec.series, chars: { ...rec.chars },
    ai: rec.players.blue.kind === 'ai' ? 'blue' : rec.players.red.kind === 'ai' ? 'red' : null,
    result: rec.result, scores: { ...rec.scores }, moves: rec.moves.length,
    ...(rec.mode === 'online' ? { me: rec.me, names: { blue: rec.players.blue.name ?? 'Blue', red: rec.players.red.name ?? 'Red' } } : {}),
  };
}

/** All saved games, newest first. */
export function listGames(): GameSummary[] {
  try {
    const raw = store.get(INDEX_KEY);
    return raw ? (JSON.parse(raw) as GameSummary[]) : [];
  } catch {
    return [];
  }
}

function writeIndex(list: GameSummary[]): void {
  store.set(INDEX_KEY, JSON.stringify(list));
}

export function loadGame(id: string): GameRecord | null {
  try {
    const raw = store.get(RECORD_KEY(id));
    return raw ? (JSON.parse(raw) as GameRecord) : null;
  } catch {
    return null;
  }
}

/** Saves (or overwrites) a record. Returns false if it could not be stored at all. */
export function saveGame(rec: GameRecord): boolean {
  const json = JSON.stringify(rec);
  const old = listGames().find(g => g.id === rec.id);
  let list = [{ ...summarize(rec), uploaded: old?.uploaded }, ...listGames().filter(g => g.id !== rec.id)];
  list.sort((a, b) => b.id.localeCompare(a.id));
  while (list.length > MAX_GAMES) removeRecord(list.pop()!.id);
  for (;;) {
    try {
      store.set(RECORD_KEY(rec.id), json);
      writeIndex(list);
      return true;
    } catch {
      // Storage full: drop the oldest other game and retry
      const victim = [...list].reverse().find(g => g.id !== rec.id);
      if (!victim) return false;
      removeRecord(victim.id);
      list = list.filter(g => g.id !== victim.id);
    }
  }
}

function removeRecord(id: string): void {
  try { store.remove(RECORD_KEY(id)); } catch { /* ignore */ }
}

export function deleteGame(id: string): void {
  removeRecord(id);
  try { writeIndex(listGames().filter(g => g.id !== id)); } catch { /* ignore */ }
}

export function markUploaded(id: string, path: string): void {
  try { writeIndex(listGames().map(g => (g.id === id ? { ...g, uploaded: path } : g))); } catch { /* ignore */ }
}

/** Checks that parsed JSON looks like a game record (imported files, files from GitHub). */
export function asRecord(data: unknown): GameRecord {
  const r = data as GameRecord;
  if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !Array.isArray(r.moves) || !Array.isArray(r.layout) || !r.chars || !r.rules) {
    throw new Error('not a Manducat game record');
  }
  if (r.v > RECORD_VERSION) throw new Error(`record version ${r.v} is newer than this game supports`);
  return r;
}
