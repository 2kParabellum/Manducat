// Game records on GitHub: each game is a file games/<id>.json in a repository, written through the GitHub REST API.
// Reading a public repository needs no token; writing needs a fine-grained personal access token with
// "Contents: Read and write" on that one repository. The token is kept only on this device (localStorage, and the app's own files in the store apps).
import { recordToJson } from '@manducat/core';
import type { GameRecord } from '@manducat/core';
import { asRecord } from './history';
import { store } from './storage';

export interface GithubSettings {
  /** owner/name */
  repo: string;
  branch: string;
  folder: string;
  token: string;
  /** Upload every finished game automatically (on by default: it only works once a token is set). */
  auto: boolean;
}

const KEY = 'manducat.github.v1';
const DEFAULTS: GithubSettings = { repo: '2kParabellum/Manducat', branch: 'main', folder: 'games', token: '', auto: true };

export function loadGithub(): GithubSettings {
  try {
    const raw = store.get(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) } as GithubSettings;
  } catch { /* defaults */ }
  return { ...DEFAULTS };
}

export function saveGithub(s: GithubSettings): void {
  try { store.set(KEY, JSON.stringify(s)); } catch { /* not critical */ }
}

export const canUpload = (s: GithubSettings): boolean => !!(s.repo && s.branch && s.token);

const API = 'https://api.github.com';

function headers(s: GithubSettings, raw = false): Record<string, string> {
  const h: Record<string, string> = {
    Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (s.token) h.Authorization = `Bearer ${s.token.trim()}`;
  return h;
}

const folderPath = (s: GithubSettings) => s.folder.replace(/^\/+|\/+$/g, '');
const filePath = (s: GithubSettings, id: string) => `${folderPath(s) ? folderPath(s) + '/' : ''}${id}.json`;
const contentsUrl = (s: GithubSettings, path: string) =>
  `${API}/repos/${s.repo.trim()}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;

async function fail(res: Response, what: string): Promise<never> {
  let msg = '';
  try { msg = ((await res.json()) as { message?: string }).message ?? ''; } catch { /* no body */ }
  const hint = res.status === 401 ? ' (the token is wrong or expired)'
    : res.status === 403 ? ' (no permission or rate limit; the token needs Contents: Read and write)'
    : res.status === 404 ? ' (repository, branch or folder not found — or a private repo without a token)' : '';
  throw new Error(`${what}: GitHub ${res.status}${msg ? ` — ${msg}` : ''}${hint}`);
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
  return btoa(bin);
}

/** Uploads (or overwrites) a game record. Returns its path in the repository. */
export async function uploadRecord(s: GithubSettings, rec: GameRecord): Promise<string> {
  const path = filePath(s, rec.id);
  const url = contentsUrl(s, path);
  // An existing file can only be replaced by naming its current version (sha)
  let sha: string | undefined;
  const head = await fetch(`${url}?ref=${encodeURIComponent(s.branch)}`, { headers: headers(s) });
  if (head.ok) sha = ((await head.json()) as { sha: string }).sha;
  else if (head.status !== 404) await fail(head, 'Upload');
  const vs = (p: 'blue' | 'red') => rec.chars[p] + (rec.players[p].kind === 'ai' ? ' (AI)' : '');
  const res = await fetch(url, {
    method: 'PUT',
    headers: { ...headers(s), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: `Game ${rec.id}: ${vs('blue')} vs ${vs('red')}${rec.result ? `, ${rec.result.winner} wins` : ''}`,
      content: toBase64(recordToJson(rec)),
      branch: s.branch,
      sha,
    }),
  });
  if (!res.ok) await fail(res, 'Upload');
  return path;
}

export interface RemoteGame { id: string; path: string }

/** Game files in the repository folder, newest first. */
export async function listRemote(s: GithubSettings): Promise<RemoteGame[]> {
  const res = await fetch(`${contentsUrl(s, folderPath(s))}?ref=${encodeURIComponent(s.branch)}`, { headers: headers(s) });
  if (res.status === 404) return [];
  if (!res.ok) await fail(res, 'Listing games');
  const items = (await res.json()) as { name: string; path: string; type: string }[];
  return items
    .filter(f => f.type === 'file' && f.name.endsWith('.json'))
    .map(f => ({ id: f.name.slice(0, -5), path: f.path }))
    .sort((a, b) => b.id.localeCompare(a.id));
}

export async function fetchRemote(s: GithubSettings, path: string): Promise<GameRecord> {
  const res = await fetch(`${contentsUrl(s, path)}?ref=${encodeURIComponent(s.branch)}`, { headers: headers(s, true) });
  if (!res.ok) await fail(res, 'Loading the game');
  return asRecord(await res.json());
}
