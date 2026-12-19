// Installable web app (PWA): the service worker for offline play, persistent storage, the "Install app" button.
// public/sw.js and public/manifest.webmanifest are the other half; the store apps (Capacitor) will skip all of this.
import { $, showInfo } from '../ui/dom';
import { isNative } from './native';

/** Chrome's install prompt event (not in the DOM typings). */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const standalone = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** iPhone / iPad Safari: no install prompt, only "Share → Add to Home Screen". iPadOS reports itself as a Mac. */
const isIos = (): boolean =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function initPwa(): void {
  if (isNative) return;   // the store app bundles its files and is installed already
  // Production builds served over http(s) only: the dev server and a single file opened from disk are left alone.
  if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* no offline mode, the game still works */ });
    });
  }
  // Ask the browser not to clear the profile and game history under storage pressure (granted silently for installed apps).
  if (standalone()) void navigator.storage?.persist?.().catch(() => false);
  initInstallButton();
}

function initInstallButton(): void {
  const btn = $<HTMLButtonElement>('btn-install');
  if (standalone()) return;
  let deferred: InstallPromptEvent | null = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    btn.hidden = false;
  });
  window.addEventListener('appinstalled', () => { deferred = null; btn.hidden = true; });
  if (isIos()) btn.hidden = false;
  btn.onclick = async () => {
    if (deferred) {
      const prompt = deferred;
      deferred = null;
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === 'accepted') btn.hidden = true;
    } else if (isIos()) {
      showInfo('<p><b>Install Manducat</b></p><p>In Safari tap <b>Share</b>, then ' +
        '<b>Add to Home Screen</b>. The game opens full screen and works offline.</p>');
    }
  };
}
