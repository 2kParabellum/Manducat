// Where the online server and the web version live.
import { store } from '../meta/storage';

/** The production server, baked in at build time: VITE_SERVER_URL=wss://…/ws npm run build. */
const BUILT_IN = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? '';
/** The web version (GitHub Pages): invite links open it, or the app once app links are set up. */
const WEB_URL = 'https://2kparabellum.github.io/Manducat/';
const OVERRIDE_KEY = 'manducat.server';

/** Settings → Online server: a different server for testing (empty = the built-in one). */
export const serverOverride = (): string => store.get(OVERRIDE_KEY) ?? '';
export function setServerOverride(url: string): void {
  const u = url.trim();
  if (u) store.set(OVERRIDE_KEY, u); else store.remove(OVERRIDE_KEY);
}

/** The WebSocket URL to use, or '' when no server is set up. */
export function serverUrl(): string {
  const url = serverOverride() || BUILT_IN;
  if (url) return url;
  // The dev server: the game server runs next to it
  if (import.meta.env.DEV) return `ws://${location.hostname}:2567/ws`;
  return '';
}

/** The link a friend opens to join a room. */
export function inviteLink(code: string): string {
  const here = location.protocol.startsWith('http') && !/^(localhost|127\.)/.test(location.hostname) ? location.origin + location.pathname : WEB_URL;
  return `${here}?join=${code}`;
}
