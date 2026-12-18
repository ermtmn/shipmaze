import { clamp, headingVec, smoothFactor } from '../core/math';
import type { Vec2 } from '../data/types';

/**
 * Hibrit 3D kamera (şartname §1, §6; karar D-01, D-06): eğik bakış (~45°); varsayılan kuzey yukarı,
 * oyuncu dokunarak 180° çevirebilir ya da iki parmakla hafif çapraz döndürebilir.
 *  - Harita, gemi ekranda en az FULL_MIN_SHIP_PX boyunda kalacak şekilde sığıyorsa → tam görünüm.
 *  - Sığmıyorsa → gemiyi yumuşak takip; mini harita açılır.
 *  - İki parmakla yakınlaştırma: zoom 0.3×–1.8× (kontrolleri etkilemez).
 */
export const PITCH_DEG = 45;
export const FOV_DEG = 46;
/** Kokpit görünümünün dikey görüş açısı (°). */
export const COCKPIT_FOV = 70;
export const FULL_MIN_SHIP_PX = 16;
export const ZOOM_MIN = 0.3;
/** Tam görünüm yalnızca bu boyuttan (m) küçük haritalarda — büyük haritada gemi okunur kalsın. */
export const FULL_MAX_MAP = 500;
export const ZOOM_MAX = 1.8;
const FOLLOW_TAU = 0.5;
const LOOK_AHEAD_SEC = 1.6;
/** Öndeki pay, görüş mesafesinin bu oranını aşmaz: yakınlaştırınca tekne ekranda kalır (D-82). */
const LOOK_AHEAD_MAX = 0.18;

export interface View3D {
  width: number;
  height: number;
}

const tanHalf = () => Math.tan(((FOV_DEG / 2) * Math.PI) / 180);

/** Yaklaşık: D uzaklıktaki L boyundaki geminin ekrandaki piksel boyu. */
export function shipPixels(L: number, D: number, view: View3D): number {
  return (L * view.height) / 2 / (D * tanHalf());
}

/** Takip mesafesi: gemi büyüdükçe kamera uzaklaşır, çevre görünür kalır. */
export function followDistance(L: number): number {
  return clamp(L * 13, 110, 1500);
}

/** Haritanın tamamını gösteren mesafe (portre ekranda genişlik belirleyicidir). */
export function fitDistance(mapW: number, mapH: number, view: View3D): number {
  const aspect = view.width / view.height;
  const hTan = tanHalf() * aspect;
  return Math.max(mapW / (2 * hTan) * 1.08, (mapH * 0.75) / (2 * tanHalf()));
}

export function chooseMode(mapW: number, mapH: number, L: number, view: View3D): { mode: 'full' | 'follow'; distance: number } {
  const fit = fitDistance(mapW, mapH, view);
  if (Math.max(mapW, mapH) <= FULL_MAX_MAP && shipPixels(L, fit, view) >= FULL_MIN_SHIP_PX) return { mode: 'full', distance: fit };
  return { mode: 'follow', distance: followDistance(L) };
}


/** Oturumda seçilen kamera görünümü (dış / kokpit) bölümden bölüme korunur (D-19). */
let sessionView: 'outside' | 'cockpit' = 'outside';

export class CameraRig {
  mode: 'full' | 'follow' = 'follow';
  /** outside: eğik dış kamera; cockpit: dümen başından, konsol ve dümen simidi görünür (D-19). */
  view: 'outside' | 'cockpit' = sessionView;
  /** Kameranın baktığı yön (°): 0 = kuzey, 180 = güney. */
  yaw = 0;
  private yawGoal = 0;
  baseDistance = 110;
  zoom = 1;
  target: Vec2 = { x: 0, y: 0 };
  private mapW = 1;
  private mapH = 1;

  configure(mapW: number, mapH: number, L: number, view: View3D, ship: Vec2): void {
    this.mapW = mapW;
    this.mapH = mapH;
    const c = chooseMode(mapW, mapH, L, view);
    this.mode = c.mode;
    this.baseDistance = c.distance;
    this.target = this.mode === 'full' ? { x: mapW / 2, y: mapH / 2 } : { ...ship };
  }

  get distance(): number {
    return this.baseDistance * this.zoom;
  }

  setZoom(z: number): void {
    this.zoom = clamp(z, ZOOM_MIN, ZOOM_MAX);
  }

  /** Bölüm başında kamerayı geminin baş yönüne çevirir: gemi ekranda hep ileri (yukarı) gider (D-13). */
  faceHeading(deg: number): void {
    this.yaw = this.yawGoal = ((deg % 360) + 360) % 360;
  }

  toggleView(): void {
    this.view = sessionView = this.view === 'outside' ? 'cockpit' : 'outside';
  }

  /** 180° çevir (yumuşak geçiş). Hafif çaprazdaysa en yakın ana yöne göre çevirir. */
  flip(): void {
    const base = Math.abs(((this.yawGoal % 180) + 180) % 180) < 1e-6 ? this.yawGoal : Math.round(this.yawGoal / 180) * 180;
    this.yawGoal = base + 180;
  }

  /** İki parmakla döndürme: anında uygulanır. */
  rotateBy(deg: number): void {
    this.yawGoal += deg;
    this.yaw += deg;
  }

  /** Bakış yönü birim vektörü (dünya: x doğu, y güney). */
  get forward(): Vec2 {
    return headingVec(this.yaw);
  }

  update(ship: Vec2, headingDeg: number, speed: number, dt: number): void {
    let goal: Vec2;
    if (this.mode === 'full' && this.zoom >= 0.95) goal = { x: this.mapW / 2, y: this.mapH / 2 };
    else {
      const f = headingVec(headingDeg);
      const ahead = Math.min(Math.max(0, speed) * LOOK_AHEAD_SEC, this.distance * LOOK_AHEAD_MAX);
      goal = { x: ship.x + f.x * ahead, y: ship.y + f.y * ahead };
    }
    this.yaw += (this.yawGoal - this.yaw) * smoothFactor(dt, 0.18);
    const k = smoothFactor(dt, FOLLOW_TAU);
    this.target.x += (goal.x - this.target.x) * k;
    this.target.y += (goal.y - this.target.y) * k;
  }

  /** Kamera konumu: hedefin bakış yönünün tersinde ve yukarısında. */
  position(): { x: number; y: number; z: number } {
    const p = (PITCH_DEG * Math.PI) / 180;
    const D = this.distance;
    const f = this.forward;
    return { x: this.target.x - f.x * D * Math.cos(p), y: D * Math.sin(p), z: this.target.y - f.y * D * Math.cos(p) };
  }
}
