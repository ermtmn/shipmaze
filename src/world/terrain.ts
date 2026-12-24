import { distToPolygonEdge, pointInPolygon } from '../core/math';
import { fbm } from '../core/noise';
import type { WorldMap } from './map';

/**
 * 3D çizim için yükseklik alanı. Su altı yükseklikleri doğrudan fizikteki derinlik modelinden
 * (WorldMap.depthAt) gelir: ekranda görülen sığlık = gemiyi oturtan sığlık.
 * Kara ve kaya içi yükseklikler görseldir (kıyıdan uzaklık + gürültü), oynanışı etkilemez.
 */
export interface HeightField {
  cols: number;
  rows: number;
  cell: number;
  /** Izgaranın sol-üst köşesinin dünya koordinatı (harita dışına taşan pay dahil). */
  originX: number;
  originZ: number;
  heights: Float32Array;
}

export const TERRAIN_MARGIN = 0.25;

export function landHeight(distInside: number, x: number, z: number, kind: 'land' | 'rock'): number {
  const n = fbm(x * 0.025 + 5, z * 0.025 + 9, 4);
  if (kind === 'rock') return 1.2 + Math.min(distInside * 0.9, 3.5) + (n - 0.5) * 1.6;
  const base = 0.7 + Math.min(distInside * 0.16, 16);
  return Math.max(0.4, base + (n - 0.45) * 9 * Math.min(1, distInside / 20));
}

/** Bir noktanın görsel yüksekliği (m): su < 0, kara > 0. İskele ayrı model olduğu için burada su sayılır. */
export function sampleHeight(world: WorldMap, x: number, z: number): number {
  // Harita dışı: kenardaki değerle devam et (sonsuz ufuk yerine sakin kenar)
  const cx = Math.min(Math.max(x, 0), world.width);
  const cz = Math.min(Math.max(z, 0), world.height);
  for (const a of world.areas) {
    if (a.kind !== 'land' && a.kind !== 'rock') continue;
    const b = a.bounds;
    if (cx < b.minX || cx > b.maxX || cz < b.minY || cz > b.maxY) continue;
    if (pointInPolygon(cx, cz, a.points)) return landHeight(distToPolygonEdge(cx, cz, a.points), x, z, a.kind);
  }
  return -world.depthAt(cx, cz);
}

export function buildHeightField(world: WorldMap, maxCells = 320): HeightField {
  const w = world.width * (1 + 2 * TERRAIN_MARGIN);
  const h = world.height * (1 + 2 * TERRAIN_MARGIN);
  // uzun ve dar haritada kıyı kabalaşmasın (D-107): hücre sayısı uzun kenara değil alana göre sınırlı
  const cell = Math.max(1.5, Math.min(Math.max(w, h) / maxCells, Math.sqrt((w * h) / (0.5 * maxCells * maxCells))));
  const cols = Math.ceil(w / cell) + 1;
  const rows = Math.ceil(h / cell) + 1;
  const originX = -world.width * TERRAIN_MARGIN;
  const originZ = -world.height * TERRAIN_MARGIN;
  const heights = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) heights[r * cols + c] = sampleHeight(world, originX + c * cell, originZ + r * cell);
  }
  return { cols, rows, cell, originX, originZ, heights };
}

/** Çift doğrusal örnekleme (ağaç/şamandıra yerleşimi için). */
export function heightAt(f: HeightField, x: number, z: number): number {
  const fx = Math.min(Math.max((x - f.originX) / f.cell, 0), f.cols - 1.001);
  const fz = Math.min(Math.max((z - f.originZ) / f.cell, 0), f.rows - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const H = f.heights, C = f.cols;
  const a = H[j * C + i]!, b = H[j * C + i + 1]!, c = H[(j + 1) * C + i]!, d = H[(j + 1) * C + i + 1]!;
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
