import { clamp, headingVec, smoothFactor } from '../core/math';
import type { Vec2 } from '../data/types';

/**
 * Hibrit kamera (şartname §1, §6):
 *  - Harita, gemi en az FULL_MIN_SHIP_PX piksel boyunda görünecek şekilde ekrana sığıyorsa → tam görünüm.
 *  - Sığmıyorsa → gemiyi yumuşak takip, gemi boyu FOLLOW_SHIP_PX piksel; mini harita açılır.
 */
export const FULL_MIN_SHIP_PX = 14;
export const FOLLOW_SHIP_PX = 22;
/** Takipte kamera, geminin hızına göre bu kadar saniye ilerisine bakar. */
export const LOOK_AHEAD_SEC = 2.5;
const FOLLOW_TAU = 0.45;

export interface Viewport {
  /** CSS piksel */
  width: number;
  height: number;
  /** HUD'un kapladığı üst/alt pay (oyun alanı bunların arasında) */
  insetTop: number;
  insetBottom: number;
}

export type CameraMode = 'full' | 'follow';

export function chooseCamera(mapW: number, mapH: number, shipLength: number, vp: Viewport): { mode: CameraMode; ppm: number } {
  const usableH = Math.max(100, vp.height - vp.insetTop - vp.insetBottom);
  const fit = Math.min((vp.width - 8) / mapW, (usableH - 8) / mapH);
  if (fit * shipLength >= FULL_MIN_SHIP_PX) return { mode: 'full', ppm: fit };
  return { mode: 'follow', ppm: Math.max(fit, FOLLOW_SHIP_PX / shipLength) };
}

export class Camera {
  mode: CameraMode = 'full';
  /** piksel / metre */
  ppm = 1;
  /** Ekran merkezine gelen dünya noktası */
  center: Vec2 = { x: 0, y: 0 };
  private mapW = 0;
  private mapH = 0;
  private vp: Viewport = { width: 1, height: 1, insetTop: 0, insetBottom: 0 };

  configure(mapW: number, mapH: number, shipLength: number, vp: Viewport, shipPos: Vec2): void {
    this.mapW = mapW;
    this.mapH = mapH;
    this.vp = vp;
    const c = chooseCamera(mapW, mapH, shipLength, vp);
    this.mode = c.mode;
    this.ppm = c.ppm;
    this.center = this.mode === 'full' ? this.fullCenter() : this.clampCenter({ ...shipPos });
  }

  /** Oyun alanının ekran merkezi (HUD payları hariç). */
  get screenCenter(): Vec2 {
    return { x: this.vp.width / 2, y: this.vp.insetTop + (this.vp.height - this.vp.insetTop - this.vp.insetBottom) / 2 };
  }

  private fullCenter(): Vec2 {
    return { x: this.mapW / 2, y: this.mapH / 2 };
  }

  /** Görünür alan harita dışına taşmasın (harita ekrandan büyükse). */
  private clampCenter(c: Vec2): Vec2 {
    const sc = this.screenCenter;
    const halfLeft = sc.x / this.ppm;
    const halfRight = (this.vp.width - sc.x) / this.ppm;
    const halfTop = sc.y / this.ppm;
    const halfBottom = (this.vp.height - sc.y) / this.ppm;
    const x = this.mapW > halfLeft + halfRight ? clamp(c.x, halfLeft, this.mapW - halfRight) : this.mapW / 2;
    const y = this.mapH > halfTop + halfBottom ? clamp(c.y, halfTop, this.mapH - halfBottom) : this.mapH / 2;
    return { x, y };
  }

  update(shipPos: Vec2, headingDeg: number, speed: number, dt: number): void {
    if (this.mode === 'full') return;
    const f = headingVec(headingDeg);
    const ahead = Math.max(0, speed) * LOOK_AHEAD_SEC;
    const target = this.clampCenter({ x: shipPos.x + f.x * ahead, y: shipPos.y + f.y * ahead });
    const k = smoothFactor(dt, FOLLOW_TAU);
    this.center.x += (target.x - this.center.x) * k;
    this.center.y += (target.y - this.center.y) * k;
  }

  worldToScreen(p: Vec2): Vec2 {
    const sc = this.screenCenter;
    return { x: (p.x - this.center.x) * this.ppm + sc.x, y: (p.y - this.center.y) * this.ppm + sc.y };
  }

  /** Canvas dönüşümü: dünya metresi → CSS piksel (dpr dışarıda uygulanır). */
  transform(): [number, number, number, number, number, number] {
    const sc = this.screenCenter;
    return [this.ppm, 0, 0, this.ppm, sc.x - this.center.x * this.ppm, sc.y - this.center.y * this.ppm];
  }
}
