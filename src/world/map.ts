import { distToPolygonEdge, distToSegment, pointInPolygon } from '../core/math';
import type { Buoy, MapArea, MapConfig, MapProp, Vec2 } from '../data/types';

/** Şamandıra çarpışma yarıçapı (m). */
export const BUOY_RADIUS = 1.2;

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface IndexedArea extends MapArea {
  bounds: Bounds;
  /** Çok köşeli kıyılar için kenarların y şeritlerine göre dizini (D-107); küçük şekillerde yok. */
  rows?: Int32Array[];
}

const ROW = 20;
/** Uzun kıyı çokgeni: her 20 m'lik y şeridine değen kenarlar. Sorgu bütün kıyıyı değil yalnız yakınını gezer. */
function indexRows(pts: [number, number][], b: Bounds): Int32Array[] | undefined {
  if (pts.length < 24) return undefined;
  const rows: number[][] = Array.from({ length: Math.floor((b.maxY - b.minY) / ROW) + 1 }, () => []);
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const y0 = Math.min(pts[i]![1], pts[j]![1]), y1 = Math.max(pts[i]![1], pts[j]![1]);
    for (let r = Math.floor((y0 - b.minY) / ROW); r <= Math.floor((y1 - b.minY) / ROW); r++) rows[r]!.push(i);
  }
  return rows.map((r) => Int32Array.from(r));
}

/** `pointInPolygon` ile aynı sonuç, yalnız y şeridindeki kenarlarla. */
function inArea(x: number, y: number, a: IndexedArea): boolean {
  if (!a.rows) return pointInPolygon(x, y, a.points);
  const row = a.rows[Math.floor((y - a.bounds.minY) / ROW)];
  if (!row) return false;
  const p = a.points;
  let inside = false;
  for (const i of row) {
    const [xi, yi] = p[i]!;
    const [xj, yj] = p[i ? i - 1 : p.length - 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Kenara uzaklık; `reach`ten uzaksa en az `reach` olan bir değer (derinlik zaten taban derinliğe ulaşır). */
function edgeDist(x: number, y: number, a: IndexedArea, reach: number): number {
  if (!a.rows) return distToPolygonEdge(x, y, a.points);
  const p = a.points;
  let best = Infinity;
  const r1 = Math.min(a.rows.length - 1, Math.floor((y + reach - a.bounds.minY) / ROW));
  for (let r = Math.max(0, Math.floor((y - reach - a.bounds.minY) / ROW)); r <= r1; r++) {
    for (const i of a.rows[r]!) {
      const A = p[i ? i - 1 : p.length - 1]!, B = p[i]!;
      const d = distToSegment(x, y, A[0], A[1], B[0], B[1]);
      if (d < best) best = d;
    }
  }
  return best;
}

export type HardHit = { kind: 'pier' | 'rock' | 'land' | 'buoy' | 'edge' | 'wreck' };

/** Yolda kalmış tekne ölçüleri (m): boy, en. */
export const WRECK_DIM = { motorboat: [8, 2.8], fishing: [14, 4.6] } as const;
export const LIGHTHOUSE_ISLET_R = 7;

/** Harita nesnelerini sert engel alanlarına çevirir (deterministik). */
export function propAreas(props: MapProp[] | undefined): MapArea[] {
  const out: MapArea[] = [];
  for (const p of props ?? []) {
    if (p.type === 'lighthouse') {
      out.push({ kind: 'rock', points: Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; const r = LIGHTHOUSE_ISLET_R * (i % 2 ? 0.86 : 1); return [p.x + Math.cos(a) * r, p.y + Math.sin(a) * r] as [number, number]; }) });
    } else {
      const [L, B] = WRECK_DIM[p.shipId ?? 'fishing'];
      const h = ((p.headingDeg ?? 0) * Math.PI) / 180;
      const f = { x: Math.sin(h), y: -Math.cos(h) }, r = { x: -f.y, y: f.x };
      const loc: [number, number][] = [[0, L / 2], [B / 2, L / 4], [B / 2, -L / 2], [-B / 2, -L / 2], [-B / 2, L / 4]];
      out.push({ kind: 'wreck', points: loc.map(([s, a]) => [p.x + r.x * s + f.x * a, p.y + r.y * s + f.y * a] as [number, number]) });
    }
  }
  return out;
}

function boundsOf(pts: [number, number][]): Bounds {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

const nearBounds = (b: Bounds, x: number, y: number, margin: number) =>
  x >= b.minX - margin && x <= b.maxX + margin && y >= b.minY - margin && y <= b.maxY + margin;

/**
 * Harita sorguları: derinlik ve sert engel. Tamamen deterministik, DOM'a bağımlı değil.
 */
export class WorldMap {
  readonly config: MapConfig;
  readonly areas: IndexedArea[];
  readonly buoys: Buoy[];

  constructor(config: MapConfig) {
    this.config = config;
    this.areas = [...config.areas, ...propAreas(config.props)].map((a) => { const bounds = boundsOf(a.points); return { ...a, bounds, rows: indexRows(a.points, bounds) }; });
    this.buoys = config.buoys;
  }

  get width() {
    return this.config.size.w;
  }
  get height() {
    return this.config.size.h;
  }

  /** Bir noktadaki su derinliği (m). Kara/iskele/kaya içinde 0. */
  depthAt(x: number, y: number): number {
    const { waterDepth, shoreSlope } = this.config;
    let depth = waterDepth;
    // Kıyıdan uzaklık etkisinin sona erdiği mesafe
    const reach = waterDepth / shoreSlope;

    for (const a of this.areas) {
      if (a.kind === 'shoal') {
        const sd = a.depth!;
        if (!nearBounds(a.bounds, x, y, (waterDepth - sd) / shoreSlope)) continue;
        if (pointInPolygon(x, y, a.points)) {
          depth = Math.min(depth, sd);
        } else {
          depth = Math.min(depth, sd + distToPolygonEdge(x, y, a.points) * shoreSlope);
        }
        continue;
      }
      if (a.kind === 'wreck') continue; // yüzen tekne derinliği değiştirmez, yalnızca sert engel
      const sheer = a.kind !== 'land'; // iskele ve kaya: dik kenar, yanı derin → sert çarpışma
      if (!nearBounds(a.bounds, x, y, sheer ? 0 : reach)) continue;
      if (inArea(x, y, a)) return 0;
      if (sheer) continue;
      depth = Math.min(depth, edgeDist(x, y, a, reach + 1) * shoreSlope);
    }
    return depth;
  }

  /** Sert engel teması: iskele, kaya, kara, şamandıra veya harita sınırı. */
  hardHit(x: number, y: number): HardHit | null {
    if (x < 0 || y < 0 || x > this.width || y > this.height) return { kind: 'edge' };
    for (const a of this.areas) {
      if (a.kind === 'shoal') continue;
      if (!nearBounds(a.bounds, x, y, 0)) continue;
      if (inArea(x, y, a)) return { kind: a.kind };
    }
    for (const b of this.buoys) {
      if (Math.hypot(x - b.x, y - b.y) < BUOY_RADIUS) return { kind: 'buoy' };
    }
    return null;
  }

  isInBounds(p: Vec2): boolean {
    return p.x >= 0 && p.y >= 0 && p.x <= this.width && p.y <= this.height;
  }
}
