import { distToPolygonEdge, pointInPolygon } from '../core/math';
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
    this.areas = [...config.areas, ...propAreas(config.props)].map((a) => ({ ...a, bounds: boundsOf(a.points) }));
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
      if (pointInPolygon(x, y, a.points)) return 0;
      if (sheer) continue;
      depth = Math.min(depth, distToPolygonEdge(x, y, a.points) * shoreSlope);
    }
    return depth;
  }

  /** Sert engel teması: iskele, kaya, kara, şamandıra veya harita sınırı. */
  hardHit(x: number, y: number): HardHit | null {
    if (x < 0 || y < 0 || x > this.width || y > this.height) return { kind: 'edge' };
    for (const a of this.areas) {
      if (a.kind === 'shoal') continue;
      if (!nearBounds(a.bounds, x, y, 0)) continue;
      if (pointInPolygon(x, y, a.points)) return { kind: a.kind };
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
