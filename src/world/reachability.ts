import type { LevelConfig, ShipConfig } from '../data/types';
import { BUOY_RADIUS, WorldMap } from './map';

/** Karaya oturma için güvenlik payı (m): derinlik < draft + SAFETY_MARGIN → oturur (şartname §10). */
export const SAFETY_MARGIN = 0.3;

export interface ReachabilityResult {
  reachable: boolean;
  /** Kontrol edilen ızgara hücre boyu (m). */
  cellSize: number;
  /** Başlangıç noktası güvenli suda mı? */
  spawnOk: boolean;
  /** Hedef bölgesinde güvenli su var mı? */
  goalOk: boolean;
  visitedCells: number;
  /** Hücre merkezleri olarak bulunan rota (başlangıç → hedef). */
  path: [number, number][];
}

/**
 * Bir seviyenin, verilen gemiyle en az bir güvenli rotası olup olmadığını kontrol eder (şartname §7, T11).
 * Bir hücre geçilebilir sayılır: merkezinde ve gemi genişliğinin yarısı kadar dört yönde
 * derinlik ≥ draft + güvenlik payı ve sert engel yok.
 */
export function checkReachability(level: LevelConfig, map: WorldMap, ship: ShipConfig, extraClearance = 0): ReachabilityResult {
  const half = ship.dimensions.beam / 2 + 0.5 + extraClearance;
  const need = ship.draft + SAFETY_MARGIN;
  const cellSize = Math.max(2, Math.min(ship.dimensions.beam * 1.5, Math.max(map.width, map.height) / 300));
  const cols = Math.ceil(map.width / cellSize);
  const rows = Math.ceil(map.height / cellSize);

  // Küçük engeller (kaya, batık, şamandıra, küçük iskele/sığlık) dört eksen yoklamasının arasından kaçabiliyordu
  // (D-16: küçük teknede 5 m'lik kaya rota üstünde kalıyordu). Bunları sınır çemberleriyle doğrudan denetle (A-45).
  const smalls: { x: number; y: number; r: number }[] = [];
  for (const a of map.areas) {
    const hard = a.kind === 'rock' || a.kind === 'wreck' || a.kind === 'pier' || a.kind === 'land';
    const shallow = a.kind === 'shoal' && (a.depth ?? 0) < need;
    if (!hard && !shallow) continue;
    const bw = a.bounds.maxX - a.bounds.minX, bh = a.bounds.maxY - a.bounds.minY;
    if (Math.max(bw, bh) > 2 * half) continue; // büyük engeli eksen yoklamaları zaten yakalar
    const cx = (a.bounds.minX + a.bounds.maxX) / 2, cy = (a.bounds.minY + a.bounds.maxY) / 2;
    smalls.push({ x: cx, y: cy, r: Math.hypot(bw, bh) / 2 });
  }
  for (const b of map.buoys) smalls.push({ x: b.x, y: b.y, r: BUOY_RADIUS });
  const passCache = new Int8Array(cols * rows); // 0 bilinmiyor, 1 geçilir, 2 geçilmez
  const passable = (c: number, r: number): boolean => {
    const i = r * cols + c;
    if (passCache[i] === 0) {
      const x = (c + 0.5) * cellSize;
      const y = (r + 0.5) * cellSize;
      const probes: [number, number][] = [[x, y], [x + half, y], [x - half, y], [x, y + half], [x, y - half]];
      const ok = probes.every(([px, py]) => !map.hardHit(px, py) && map.depthAt(px, py) >= need) && smalls.every((o) => Math.hypot(x - o.x, y - o.y) >= o.r + half);
      passCache[i] = ok ? 1 : 2;
    }
    return passCache[i] === 1;
  };

  const toCell = (x: number, y: number) => [Math.floor(x / cellSize), Math.floor(y / cellSize)] as const;
  const [sc, sr] = toCell(level.spawn.x, level.spawn.y);
  const spawnOk = sc >= 0 && sr >= 0 && sc < cols && sr < rows && passable(sc, sr);

  const g = level.goal.zone;
  const inGoal = (c: number, r: number) => Math.hypot((c + 0.5) * cellSize - g.x, (r + 0.5) * cellSize - g.y) <= g.radius;
  let goalOk = false;
  for (let r = Math.floor((g.y - g.radius) / cellSize); r <= Math.floor((g.y + g.radius) / cellSize) && !goalOk; r++) {
    for (let c = Math.floor((g.x - g.radius) / cellSize); c <= Math.floor((g.x + g.radius) / cellSize); c++) {
      if (c >= 0 && r >= 0 && c < cols && r < rows && inGoal(c, r) && passable(c, r)) {
        goalOk = true;
        break;
      }
    }
  }

  const base = { cellSize, spawnOk, goalOk, visitedCells: 0, path: [] as [number, number][] };
  if (!spawnOk || !goalOk) return { ...base, reachable: false };

  const prev = new Int32Array(cols * rows).fill(-2);
  const queue = new Int32Array(cols * rows);
  let head = 0;
  let tail = 0;
  const start = sr * cols + sc;
  queue[tail++] = start;
  prev[start] = -1;
  let found = -1;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  while (head < tail) {
    const i = queue[head++]!;
    const c = i % cols;
    const r = (i - c) / cols;
    if (inGoal(c, r)) {
      found = i;
      break;
    }
    for (const [dc, dr] of dirs) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const ni = nr * cols + nc;
      if (prev[ni] !== -2 || !passable(nc, nr)) continue;
      prev[ni] = i;
      queue[tail++] = ni;
    }
  }

  const path: [number, number][] = [];
  for (let i = found; i >= 0; i = prev[i]!) {
    const c = i % cols;
    path.push([(c + 0.5) * cellSize, ((i - c) / cols + 0.5) * cellSize]);
  }
  path.reverse();
  return { ...base, visitedCells: tail, reachable: found >= 0, path };
}
