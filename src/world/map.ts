import { distToPolygonEdge, pointInPolygon } from '../core/math';
import type { Buoy, MapArea, MapConfig, Vec2 } from '../data/types';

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

export type HardHit = { kind: 'pier' | 'rock' | 'land' | 'buoy' | 'edge' };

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
    this.areas = config.areas.map((a) => ({ ...a, bounds: boundsOf(a.points) }));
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
