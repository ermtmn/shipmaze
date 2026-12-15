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

export const SUPPORT_EMAIL = 'support@azaleasan.com';

/** Cihaz özeti (geri bildirim e-postasına eklenir; kişisel veri yok). */
export async function deviceSummary(): Promise<string> {
  if (isNative()) {
    try {
      const { Device } = await import('@capacitor/device');
      const i = await Device.getInfo();
      return `${i.manufacturer} ${i.model} · ${i.operatingSystem} ${i.osVersion}`;
    } catch {
      /* düşer */
    }
  }
  return `${platform()} · ${navigator.userAgent.slice(0, 120)}`;
}

/** Kullanıcının e-posta uygulamasını hazır konu ve gövdeyle açar. Sunucu gerekmez. */
export function mailtoUrl(subject: string, body: string): string {
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** App Store'daki uygulama numarası (Apple ID, gizli değil). */
export const APP_STORE_ID = '6847072629';
export const WRITE_REVIEW_URL = `https://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`;
export const PRIVACY_URL = 'https://azaleasan.com/shipmaze/privacy/';
export const TERMS_URL = 'https://azaleasan.com/shipmaze/terms/';

/** Dış bağlantıyı açar: telefonda Safari/App Store, tarayıcıda yeni sekme. */
export async function openExternal(url: string): Promise<void> {
  if (isNative()) {
    try {
      const { AppLauncher } = await import('@capacitor/app-launcher');
      await AppLauncher.openUrl({ url });
      return;
    } catch {
      /* web yoluna düş */
    }
  }
  window.open(url, '_blank', 'noopener');
}

export async function openMail(subject: string, body: string): Promise<void> {
  const url = mailtoUrl(subject, body);
  if (isNative()) {
    try {
      const { AppLauncher } = await import('@capacitor/app-launcher');
      await AppLauncher.openUrl({ url });
      return;
    } catch {
      /* web yoluna düş */
    }
  }
  window.location.href = url;
}

/**
 * Mağazanın kendi puanlama penceresi (iOS SKStoreReviewController, Android In-App Review).
 * Sistem gösterip göstermeyeceğine kendi karar verir; ödül bağlanmaz (mağaza kuralları).
 * Tarayıcıda yoktur: false döner.
 */
export async function requestStoreReview(): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const { InAppReview } = await import('@capacitor-community/in-app-review');
    await InAppReview.requestReview();
    return true;
  } catch {
    return false;
  }
}
