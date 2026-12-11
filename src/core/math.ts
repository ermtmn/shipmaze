import type { Vec2 } from '../data/types';

export const DEG = Math.PI / 180;
export const KNOT = 0.514444; // m/s

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Açıyı [0, 360) aralığına getirir. */
export const wrap360 = (deg: number): number => ((deg % 360) + 360) % 360;

/** a'dan b'ye en kısa işaretli fark, (-180, 180]. */
export const angleDiff = (a: number, b: number): number => {
  const d = wrap360(b - a);
  return d > 180 ? d - 360 : d;
};

/** Denizcilik yönünden (0 = kuzey, saat yönü) birim vektör; +y güney. */
export const headingVec = (deg: number): Vec2 => ({ x: Math.sin(deg * DEG), y: -Math.cos(deg * DEG) });

/** p'den q'ya kerteriz (0 = kuzey). */
export const bearing = (p: Vec2, q: Vec2): number => wrap360(Math.atan2(q.x - p.x, -(q.y - p.y)) / DEG);

export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Üstel yumuşatma katsayısı; kare hızından bağımsız (tau saniye). */
export const smoothFactor = (dt: number, tau: number): number => (tau <= 0 ? 1 : 1 - Math.exp(-dt / tau));

export function pointInPolygon(x: number, y: number, pts: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!;
    const [xj, yj] = pts[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function distToPolygonEdge(x: number, y: number, pts: readonly (readonly [number, number])[]): number {
  let best = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j]!;
    const [bx, by] = pts[i]!;
    const d = distToSegment(x, y, ax, ay, bx, by);
    if (d < best) best = d;
  }
  return best;
}
