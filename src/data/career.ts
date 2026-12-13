import type { LevelConfig, MapConfig, ShipConfig, ShipId } from './types';
import type { ContentReport } from './content';
import { buildGenerated, CAREER_COUNT, careerId, generatedMeta, HANDMADE_COUNT, type CareerMeta } from '../world/levelgen';

/**
 * Kariyer (D-07): 99 bölüm, sırayla açılır. 1–6 elle tasarlanmış JSON dosyaları, 7–99 deterministik üretici.
 * Üretilen bölüm ilk istendiğinde kurulur ve oturum boyunca önbellekte tutulur.
 */
export { CAREER_COUNT, careerId };
export type { CareerMeta };

const cache = new Map<number, { level: LevelConfig; map: MapConfig }>();

const themeOfHandmade: Record<number, string> = { 1: 'theme.basics', 2: 'theme.basics', 3: 'theme.basics', 4: 'theme.basics', 5: 'theme.basics', 6: 'theme.narrow' };

export function careerList(content: ContentReport): CareerMeta[] {
  const out: CareerMeta[] = [];
  for (let n = 1; n <= CAREER_COUNT; n++) {
    if (n <= HANDMADE_COUNT) {
      const lv = content.levels.find((l) => l.order === n && l.id === careerId(n));
      if (!lv) continue;
      out.push({ order: n, id: lv.id, title: lv.title, shipId: lv.shipIds[0]!, timeOfDay: lv.timeOfDay ?? 'day', themeKey: themeOfHandmade[n]! });
    } else out.push(generatedMeta(n));
  }
  return out;
}

export function catalogOf(content: ContentReport): Record<string, ShipConfig> {
  return Object.fromEntries(content.ships.map((s) => [s.id, s]));
}

/** Bölümün tam tanımı ve haritası. */
export function careerLevel(order: number, content: ContentReport): { level: LevelConfig; map: MapConfig } {
  const hit = cache.get(order);
  if (hit) return hit;
  let out: { level: LevelConfig; map: MapConfig };
  if (order <= HANDMADE_COUNT) {
    const level = content.levels.find((l) => l.id === careerId(order))!;
    out = { level, map: content.maps.find((m) => m.id === level.mapId)! };
  } else {
    const b = buildGenerated(order, catalogOf(content));
    out = { level: b.level, map: b.map };
  }
  cache.set(order, out);
  return out;
}

/**
 * Tamamlanmış bölümlere göre açılmış olması gereken oyuncu tekneleri (D-16). Eski kayıtlardaki eski gemi
 * listesi korunur; yalnızca eksik yeni tekneler eklenir.
 */
export function reconcileShips(ships: ShipConfig[], completedLevels: readonly string[], unlocked: readonly ShipId[]): ShipId[] {
  const add = ships.filter((s) => s.role === 'player' && s.unlockRule.type === 'level' && completedLevels.includes(s.unlockRule.levelId) && !unlocked.includes(s.id));
  return add.length ? [...unlocked, ...add.map((s) => s.id)] : [...unlocked];
}
