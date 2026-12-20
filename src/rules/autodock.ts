import { angleDiff, bearing, dist, headingVec, wrap360 } from '../core/math';
import type { Vec2 } from '../data/types';

/**
 * Otomatik yanaşma (D-88): görev başarıyla bittikten sonra tekne hedef dairesinin ortasına yavaşça süzülür.
 * Yalnızca görüntü içindir — puan ve skor doğrulaması hedefe girildiği anda alınmıştır, simülasyon durmuştur.
 * Hız üstel olarak söner (en az 0,6 m/s ile merkeze yaklaşır), baş hedefe (yanaşma hedefinde iskele yönüne) döner.
 */
export interface DockPose {
  pos: Vec2;
  headingDeg: number;
  u: number;
  t: number;
  /** girişteki hız: süzülme bunu aşmaz */
  u0: number;
  done: boolean;
}

export interface DockGoal {
  zone: Vec2 & { radius: number };
  type: string;
  headingDeg?: number;
}

/** En uzun süzülme (s); sonra her durumda durur. */
export const AUTO_DOCK_MAX_S = 4.5;

export function autoDockStart(pos: Vec2, headingDeg: number, u: number): DockPose {
  return { pos: { x: pos.x, y: pos.y }, headingDeg, u: Math.abs(u), u0: Math.max(0.6, Math.abs(u)), t: 0, done: false };
}

export function autoDockStep(p: DockPose, g: DockGoal, dt: number): DockPose {
  if (p.done) return p;
  const t = p.t + dt;
  const d = dist(p.pos, g.zone);
  // hedef baş: merkeze uzaksa merkeze doğru; yakında yanaşma yönüne (varsa)
  const toCenter = d > 1 ? bearing(p.pos, g.zone) : p.headingDeg;
  const want = g.type === 'dock' && g.headingDeg !== undefined && d < Math.max(3, g.zone.radius * 0.5) ? g.headingDeg : toCenter;
  const turn = Math.max(-25 * dt, Math.min(25 * dt, angleDiff(p.headingDeg, want)));
  const headingDeg = wrap360(p.headingDeg + turn);
  // hız: girişteki hız üstel söner; merkeze uzaklığa göre en az bir yaklaşma hızı korunur, yaklaştıkça yavaşlar
  const cruise = p.u * Math.exp(-dt / 1.1);
  const approach = Math.min(2.2, 0.4 + d * 0.25);
  const u = Math.min(Math.max(cruise, approach), p.u0, d * 0.8 + 0.02);
  const f = headingVec(headingDeg);
  const step = Math.min(u * dt, d);
  const pos = { x: p.pos.x + f.x * step, y: p.pos.y + f.y * step };
  const done = t >= AUTO_DOCK_MAX_S || dist(pos, g.zone) < 0.4;
  return { pos, headingDeg, u: done ? 0 : u, u0: p.u0, t, done };
}
