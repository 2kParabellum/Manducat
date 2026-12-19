// Device storage for the profile, settings and game history.
// The web keeps them in localStorage. The store apps (Capacitor) also mirror every key into a file of the app's
// own data folder: iOS may clear a WebView's localStorage under storage pressure, the files stay. On start
// restoreStorage() puts back any key localStorage lost; reads and writes stay synchronous for the rest of the client.
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';

const native = Capacitor.isNativePlatform();
const DIR = 'store';
const fileOf = (key: string): string => `${DIR}/${encodeURIComponent(key)}`;

/** Latest value to write per key (null = remove) and the key's write chain, so files end up in write order. */
const latest = new Map<string, string | null>();
const chains = new Map<string, Promise<void>>();

function mirror(key: string, value: string | null): void {
  if (!native) return;
  const queued = latest.has(key);
  latest.set(key, value);
  if (queued) return;   // a write of this key is waiting already; it will take the newest value
  const prev = chains.get(key) ?? Promise.resolve();
  chains.set(key, prev.then(async () => {
    const v = latest.get(key)!;
    latest.delete(key);
    try {
      if (v === null) await Filesystem.deleteFile({ path: fileOf(key), directory: Directory.Data });
      else await Filesystem.writeFile({ path: fileOf(key), data: v, directory: Directory.Data, encoding: Encoding.UTF8, recursive: true });
    } catch { /* the file copy is a backup: localStorage still has the value */ }
  }));
}

export const store = {
  get(key: string): string | null {
    return localStorage.getItem(key);
  },
  /** Throws like localStorage.setItem when storage is full (history.ts relies on it). */
  set(key: string, value: string): void {
    localStorage.setItem(key, value);
    mirror(key, value);
  },
  remove(key: string): void {
    localStorage.removeItem(key);
    mirror(key, null);
  },
};

/** Store apps: puts back the keys localStorage lost from their file copies. Call once before reading anything. */
export async function restoreStorage(): Promise<void> {
  if (!native) return;
  const saved = new Set<string>();
  try {
    const { files } = await Filesystem.readdir({ path: DIR, directory: Directory.Data });
    await Promise.all(files.map(async f => {
      const key = decodeURIComponent(f.name);
      saved.add(key);
      if (localStorage.getItem(key) !== null) return;
      const { data } = await Filesystem.readFile({ path: fileOf(key), directory: Directory.Data, encoding: Encoding.UTF8 });
      try { localStorage.setItem(key, data as string); } catch { /* full: the file stays for the next start */ }
    }));
  } catch { /* first start: no folder yet */ }
  // Keys that have no file copy yet (written before the mirror existed, or a file write failed) get one now.
  for (let k = 0; k < localStorage.length; k++) {
    const key = localStorage.key(k)!;
    if (!saved.has(key)) mirror(key, localStorage.getItem(key));
  }
}
