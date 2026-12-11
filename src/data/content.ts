import type { LevelConfig, ShipConfig } from './types';
import { validateLevel, validateShip } from './validate';

/**
 * Oyun içeriğini (gemiler, seviyeler) yükler ve doğrular.
 * Hem çalışma anında hem de `npm run validate` testinde aynı kod kullanılır (şartname §7, T11).
 */

const shipModules = import.meta.glob('./ships/*.json', { eager: true, import: 'default' });
const levelModules = import.meta.glob('./levels/*.json', { eager: true, import: 'default' });

export interface ContentReport {
  ships: ShipConfig[];
  levels: LevelConfig[];
  errors: string[];
}

function fileId(path: string): string {
  return path.split('/').pop()!.replace(/\.json$/, '');
}

/** Saf fonksiyon: verilen ham veriyi doğrular; testler kendi verisiyle çağırabilir. */
export function checkContent(rawShips: Record<string, unknown>, rawLevels: Record<string, unknown>): ContentReport {
  const errors: string[] = [];
  const ships: ShipConfig[] = [];
  const levels: LevelConfig[] = [];

  for (const [path, raw] of Object.entries(rawShips)) {
    const r = validateShip(raw);
    if (!r.ok) errors.push(...r.errors.map((e) => `[ship ${path}] ${e}`));
    else if (r.value!.id !== fileId(path)) errors.push(`[ship ${path}] dosya adı id ile aynı olmalı (${r.value!.id})`);
    else ships.push(r.value!);
  }

  for (const [path, raw] of Object.entries(rawLevels)) {
    const r = validateLevel(raw);
    if (!r.ok) errors.push(...r.errors.map((e) => `[level ${path}] ${e}`));
    else if (r.value!.id !== fileId(path)) errors.push(`[level ${path}] dosya adı id ile aynı olmalı (${r.value!.id})`);
    else levels.push(r.value!);
  }

  // Çapraz kontroller
  const shipIds = new Set(ships.map((s) => s.id));
  const levelIds = new Set<string>();
  const orders = new Map<string, string>();
  for (const lv of levels) {
    if (levelIds.has(lv.id)) errors.push(`[level ${lv.id}] tekrar eden id`);
    levelIds.add(lv.id);
    const prefix = lv.id.split('_')[0]!;
    const orderKey = `${prefix}:${lv.order}`;
    if (orders.has(orderKey)) errors.push(`[level ${lv.id}] order ${lv.order} zaten ${orders.get(orderKey)} tarafından kullanılıyor`);
    orders.set(orderKey, lv.id);
    for (const sid of lv.shipIds) {
      if (!shipIds.has(sid)) errors.push(`[level ${lv.id}] tanımsız gemi: ${sid}`);
    }
    if (lv.timeTarget.goldSec > lv.timeTarget.parSec) errors.push(`[level ${lv.id}] goldSec, parSec'ten büyük olamaz`);
    if (lv.timeTarget.failAfterSec !== null && lv.timeTarget.failAfterSec < lv.timeTarget.parSec) {
      errors.push(`[level ${lv.id}] failAfterSec, parSec'ten küçük olamaz`);
    }
    const times = lv.weatherTimeline.map((w) => w.atSec);
    if (times[0] !== 0) errors.push(`[level ${lv.id}] weatherTimeline 0. saniyeden başlamalı`);
    if (times.some((t, i) => i > 0 && t <= times[i - 1]!)) errors.push(`[level ${lv.id}] weatherTimeline zamanları artan sırada olmalı`);
  }
  for (const s of ships) {
    if (s.unlockRule.type === 'level' && !levelIds.has(s.unlockRule.levelId)) {
      errors.push(`[ship ${s.id}] unlockRule tanımsız seviyeye bağlı: ${s.unlockRule.levelId}`);
    }
    const r = s.movement.engineOrderRatios;
    if (!(r.dead_slow < r.slow && r.slow < r.half && r.half < r.full)) {
      errors.push(`[ship ${s.id}] engineOrderRatios artan sırada olmalı (dead_slow < slow < half < full)`);
    }
  }

  ships.sort((a, b) => a.id.localeCompare(b.id));
  levels.sort((a, b) => a.order - b.order);
  return { ships, levels, errors };
}

export function loadContent(): ContentReport {
  return checkContent(shipModules, levelModules);
}
