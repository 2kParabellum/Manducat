// The store apps (Capacitor on Android and iOS): system bars, the Android back button, the splash screen, haptics.
// On the web every function here does nothing.
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { SplashScreen } from '@capacitor/splash-screen';
import { $ } from '../ui/dom';

export const isNative = Capacitor.isNativePlatform();

/** Call once the first screen is drawn. */
export function initNative(): void {
  if (!isNative) return;
  document.documentElement.classList.add('native', `native-${Capacitor.getPlatform()}`);
  void SystemBars.setStyle({ style: SystemBarsStyle.Dark }).catch(() => undefined);   // light icons on the night sky
  void App.addListener('backButton', onBack);
  void SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => undefined);
}

/**
 * Android back: closes an open dialog, otherwise acts like the active screen's back button (`data-back`);
 * in a game it opens or closes the game menu; in the main menu it sends the app to the background.
 */
function onBack(): void {
  for (const id of ['confirm', 'info']) {
    if ($(id).classList.contains('open')) return $(id === 'confirm' ? 'confirm-no' : 'info-ok').click();
  }
  const screen = document.querySelector('.screen.active');
  if (!screen || screen.id === 'screen-menu') return void App.minimizeApp();
  if (screen.id === 'screen-game') return void $('game-menu').classList.toggle('hidden');
  screen.querySelector<HTMLElement>('[data-back]:not([hidden])')?.click();
}

export type HapticKind = 'tap' | 'hit' | 'boom' | 'win' | 'lose';

/** A short vibration for game events. */
export function haptic(kind: HapticKind): void {
  if (!isNative) return;
  const p = kind === 'win' ? Haptics.notification({ type: NotificationType.Success })
    : kind === 'lose' ? Haptics.notification({ type: NotificationType.Error })
    : Haptics.impact({ style: kind === 'boom' ? ImpactStyle.Heavy : kind === 'hit' ? ImpactStyle.Medium : ImpactStyle.Light });
  void p.catch(() => undefined);
}
