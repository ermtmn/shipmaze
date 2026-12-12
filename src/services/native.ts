import { Capacitor } from '@capacitor/core';

/**
 * Yerel uygulama (Capacitor, D-05) köprüsü. Tarayıcıda her işlev sessizce web karşılığına düşer,
 * böylece aynı kod hem GitHub Pages prototipinde hem iOS/Android uygulamasında çalışır.
 * Eklentiler tembel yüklenir: web paketinde gereksiz kod çalışmaz.
 */
export const isNative = (): boolean => Capacitor.isNativePlatform();
export const platform = (): string => Capacitor.getPlatform();

/** Uygulama açılışında bir kez: durum çubuğunu gizle, Android geri tuşunu bağla. */
export async function initNative(onBack: () => void): Promise<void> {
  if (!isNative()) return;
  document.documentElement.classList.add('native', `native-${platform()}`);
  try {
    const { StatusBar } = await import('@capacitor/status-bar');
    await StatusBar.hide();
  } catch {
    /* eklenti yoksa önemli değil */
  }
  try {
    const { App } = await import('@capacitor/app');
    await App.addListener('backButton', () => onBack());
  } catch {
    /* yalnızca Android'de anlamlı */
  }
}

/** Kısa titreşim. iOS Safari navigator.vibrate desteklemez; uygulamada Haptics kullanılır. */
export function haptic(kind: 'tick' | 'impact' | 'heavy'): void {
  if (isNative()) {
    void import('@capacitor/haptics')
      .then(({ Haptics, ImpactStyle }) => Haptics.impact({ style: kind === 'tick' ? ImpactStyle.Light : kind === 'impact' ? ImpactStyle.Medium : ImpactStyle.Heavy }))
      .catch(() => undefined);
    return;
  }
  navigator.vibrate?.(kind === 'tick' ? 12 : kind === 'impact' ? 120 : 300);
}

type WakeLockSentinel = { release: () => Promise<void> };

/** Seyir sırasında ekranı açık tut. Döndürülen işlev kilidi bırakır. */
export async function keepScreenOn(): Promise<() => void> {
  if (isNative()) {
    try {
      const { KeepAwake } = await import('@capacitor-community/keep-awake');
      await KeepAwake.keepAwake();
      return () => void KeepAwake.allowSleep().catch(() => undefined);
    } catch {
      return () => undefined;
    }
  }
  try {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinel> } };
    const lock = (await nav.wakeLock?.request('screen')) ?? null;
    return () => void lock?.release().catch(() => undefined);
  } catch {
    return () => undefined;
  }
}
