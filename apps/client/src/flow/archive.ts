// Keeps every played game: saves its record in the history on this device and, if set up, uploads it to GitHub.
import type { GameRecord } from '@manducat/core';
import { markUploaded, saveGame } from '../meta/history';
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
