// Keeps every played game: saves its record in the history on this device and, if set up, uploads it to GitHub.
import type { GameRecord } from '@manducat/core';
import { listGames, loadGame, markUploaded, saveGame } from '../meta/history';
import { canUpload, loadGithub, uploadRecord } from '../meta/github';
import { showToast } from '../ui/dom';

/** Saves a record; a finished game is also uploaded when automatic upload is on. */
export function archiveGame(rec: GameRecord, finished: boolean): void {
  if (rec.moves.length === 0) return;
  if (!saveGame(rec)) showToast('Could not save the game: the browser storage is full');
  const gh = loadGithub();
  if (!finished || !gh.auto || !canUpload(gh)) return;
  uploadRecord(gh, rec).then(
    path => markUploaded(rec.id, path),
    (e: Error) => showToast(`GitHub upload failed: ${e.message}`),
  );
}

let syncing = false;

/**
 * Uploads the games of this device that are not on GitHub yet, one by one (oldest first).
 * finishedOnly — skip games still in progress (the automatic sync); the "Upload all" button sends every game.
 * Returns how many were uploaded; stops at the first error and throws it.
 */
export async function uploadPending(finishedOnly: boolean, onProgress?: (done: number, total: number) => void): Promise<number> {
  const gh = loadGithub();
  if (!canUpload(gh) || syncing) return 0;
  syncing = true;
  try {
    const todo = listGames().filter(g => !g.uploaded && (!finishedOnly || g.result)).reverse();
    let done = 0;
    for (const g of todo) {
      const rec = loadGame(g.id);
      if (!rec || rec.moves.length === 0) continue;
      markUploaded(g.id, await uploadRecord(gh, rec));
      onProgress?.(++done, todo.length);
    }
    return done;
  } finally {
    syncing = false;
  }
}

/** With automatic upload on: sends the finished games that were played before it was set up (or while offline). */
export function syncPending(): void {
  const gh = loadGithub();
  if (!gh.auto || !canUpload(gh)) return;
  uploadPending(true).then(
    n => { if (n) showToast(`Uploaded ${n} game${n > 1 ? 's' : ''} to GitHub`); },
    (e: Error) => showToast(`GitHub upload failed: ${e.message}`),
  );
}
