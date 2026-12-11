import { rollFromOrientation } from './tilt';

/**
 * Tarayıcı eğim sensörü erişimi (şartname §5).
 *  - HTTPS (güvenli bağlam) zorunlu.
 *  - iOS 13+: DeviceOrientationEvent.requestPermission() bir dokunuşla çağrılmalı.
 *  - Veri gelmezse sahte başarı gösterilmez: durum 'unsupported' olur.
 */

export type SensorStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'denied'
  | 'unsupported'
  | 'insecure';

type PermissionFn = () => Promise<'granted' | 'denied' | 'default'>;

interface OrientationCtor {
  requestPermission?: PermissionFn;
}

/** Sensör verisi bu süre içinde gelmezse desteklenmiyor sayılır (ms). */
const NO_DATA_TIMEOUT_MS = 2500;

export class TiltSensor {
  status: SensorStatus = 'idle';
  /** Son ham yan eğim (°), sensörden. */
  rawTilt = 0;
  lastEventAt = 0;
  private listening = false;

  get needsPermissionTap(): boolean {
    const ctor = (globalThis as { DeviceOrientationEvent?: OrientationCtor }).DeviceOrientationEvent;
    return typeof ctor?.requestPermission === 'function';
  }

  private onOrientation = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    const angle = screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;
    this.rawTilt = rollFromOrientation(e.beta, e.gamma, ((angle % 360) + 360) % 360);
    this.lastEventAt = performance.now();
    if (this.status !== 'active') this.status = 'active';
  };

  /** Bir kullanıcı dokunuşu içinden çağrılmalıdır (iOS izin şartı). */
  async start(): Promise<SensorStatus> {
    if (!window.isSecureContext) {
      this.status = 'insecure';
      return this.status;
    }
    if (!('DeviceOrientationEvent' in window)) {
      this.status = 'unsupported';
      return this.status;
    }
    this.status = 'requesting';
    const ctor = (window as unknown as { DeviceOrientationEvent: OrientationCtor }).DeviceOrientationEvent;
    if (typeof ctor.requestPermission === 'function') {
      try {
        const res = await ctor.requestPermission();
        if (res !== 'granted') {
          this.status = 'denied';
          return this.status;
        }
      } catch {
        // Dokunuş dışında çağrıldı ya da kullanıcı reddetti
        this.status = 'denied';
        return this.status;
      }
    }
    if (!this.listening) {
      window.addEventListener('deviceorientation', this.onOrientation);
      this.listening = true;
    }
    // Gerçekten veri geliyor mu? (Masaüstü tarayıcılar olayı destekler ama veri göndermez.)
    const started = performance.now();
    while (performance.now() - started < NO_DATA_TIMEOUT_MS) {
      if (this.lastEventAt > started) {
        this.status = 'active';
        return this.status;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    this.status = 'unsupported';
    return this.status;
  }

  /** Veri akışı kesildi mi (ör. izin geri alındı)? */
  isStale(now = performance.now()): boolean {
    return this.status === 'active' && now - this.lastEventAt > 1000;
  }

  stop(): void {
    window.removeEventListener('deviceorientation', this.onOrientation);
    this.listening = false;
    this.status = 'idle';
  }
}
