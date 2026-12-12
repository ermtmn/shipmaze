import { clamp } from '../core/math';

/**
 * Ekran dümeni (karar D-02: telefon eğimi kaldırıldı, yerine çevrilen dümen tekerleği).
 * Saf fonksiyonlar — tarayıcıya bağlı değil, test edilebilir.
 *
 * Yön sözleşmesi: dümen saat yönünde çevrilince → pozitif → sancak (+) dümen, gemi sağa döner.
 * Tam dümen için tekerlek HELM_FULL_DEG kadar çevrilir; ötesinde mekanik durdurucu vardır.
 * Gerçek gemideki gibi dümen kendiliğinden ortalanmaz; çift dokunuş "midship" (0) yapar.
 */
export const HELM_FULL_DEG = 180;
/** Ortada küçük boşluk: parmak titremesi dümeni oynatmasın. */
export const HELM_DEAD_DEG = 3;

/** İki açı arasındaki en kısa işaretli fark (−180, 180]. Parmak tekerleğin etrafında dönerken kullanılır. */
export function unwrapDelta(prevDeg: number, nextDeg: number): number {
  let d = (nextDeg - prevDeg) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/** Tekerlek açısını durdurucular arasında tutar. */
export function clampWheel(deg: number): number {
  return clamp(deg, -HELM_FULL_DEG, HELM_FULL_DEG);
}

/** Tekerlek açısı → hedef dümen açısı. */
export function rudderFromHelm(wheelDeg: number, maxRudderDeg: number): number {
  const w = Math.abs(wheelDeg) <= HELM_DEAD_DEG ? 0 : wheelDeg - Math.sign(wheelDeg) * HELM_DEAD_DEG;
  return clamp(w / (HELM_FULL_DEG - HELM_DEAD_DEG), -1, 1) * maxRudderDeg;
}

/** Parmağın tekerlek merkezine göre açısı (0 = yukarı, saat yönü pozitif). */
export function pointerAngle(dx: number, dy: number): number {
  return (Math.atan2(dx, -dy) * 180) / Math.PI;
}
