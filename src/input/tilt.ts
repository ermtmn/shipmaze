import { clamp, DEG, smoothFactor } from '../core/math';

/**
 * Eğim → dümen dönüşümü (saf fonksiyonlar; tarayıcıya bağlı değil, test edilebilir).
 *
 * Yön sözleşmesi (şartname §5, test T02):
 *   Telefon sağa eğilince (sağ kenar aşağı) → pozitif eğim → sancak (+) dümen.
 *   Telefon sola eğilince → negatif → iskele (−).
 */

/** Eğim açısının üst sınırı (°): bunun ötesi aynı kabul edilir. */
export const MAX_TILT_DEG = 45;
/** Düşük geçiren filtre zaman sabiti (s). Titreşimi bastırır, gecikmeyi küçük tutar. */
export const TILT_FILTER_TAU = 0.08;

/**
 * DeviceOrientation (W3C) beta/gamma açılarından, telefonun kendi uzun ekseni etrafındaki yan eğimini hesaplar.
 * Ham `gamma`, telefon dike yaklaştıkça (beta → 90°) kararsızlaşır; yerçekimi vektörünün cihaz x bileşeni
 * kullanmak her tutuş açısında tutarlı sonuç verir:
 *   yerçekimi (yukarı) cihaz koordinatında u = (−sin γ·cos β, sin β, cos γ·cos β)
 *   yan eğim = asin(sin γ · cos β)
 * @param screenAngle screen.orientation.angle (0 = dik, 180 = ters dik). Yatay oyun desteklenmez.
 */
export function rollFromOrientation(betaDeg: number, gammaDeg: number, screenAngle = 0): number {
  const s = Math.sin(gammaDeg * DEG) * Math.cos(betaDeg * DEG);
  let roll = Math.asin(clamp(s, -1, 1)) / DEG;
  if (screenAngle === 180) roll = -roll;
  return roll;
}

/** Ölü bölge: |x| < dz → 0; dışında süreklilik bozulmadan dz kadar kaydırılır. */
export function applyDeadZone(x: number, dz: number): number {
  if (Math.abs(x) <= dz) return 0;
  return Math.sign(x) * (Math.abs(x) - dz);
}

export interface TiltSettings {
  neutralDeg: number;
  sensitivity: number;
  deadZoneDeg: number;
}

/**
 * RudderTarget = clamp(deadZone(tilt − neutral) × sensitivity, −maxRudder, +maxRudder)  (şartname §5)
 */
export function rudderTargetFromTilt(tiltDeg: number, s: TiltSettings, maxRudderDeg: number): number {
  const rel = clamp(tiltDeg - s.neutralDeg, -MAX_TILT_DEG, MAX_TILT_DEG);
  return clamp(applyDeadZone(rel, s.deadZoneDeg) * s.sensitivity, -maxRudderDeg, maxRudderDeg);
}

/** Kare hızından bağımsız düşük geçiren filtre. */
export class TiltFilter {
  value: number | null = null;

  update(raw: number, dt: number, tau = TILT_FILTER_TAU): number {
    if (this.value === null || !Number.isFinite(this.value)) this.value = raw;
    else this.value += (raw - this.value) * smoothFactor(dt, tau);
    return this.value;
  }

  reset(): void {
    this.value = null;
  }
}
