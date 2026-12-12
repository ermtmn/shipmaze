import type { LevelConfig, MapConfig, ShipConfig } from './types';
import { validateLevel, validateMap, validateShip } from './validate';
import { WorldMap } from '../world/map';
import { checkReachability, SAFETY_MARGIN } from '../world/reachability';
import { CAREER_COUNT, careerId, HANDMADE_COUNT } from '../world/levelgen';

/**
 * Oyun içeriğini (gemiler, haritalar, seviyeler) yükler ve doğrular.
 * Hem çalışma anında hem de `npm run validate` testinde aynı kod kullanılır (şartname §7, T11).
 * Geçilebilirlik (BFS) kontrolü pahalıdır; yalnızca testte/araçlarda `deep: true` ile çalışır.
 */

const shipModules = import.meta.glob('./ships/*.json', { eager: true, import: 'default' });
const mapModules = import.meta.glob('./maps/*.json', { eager: true, import: 'default' });
const levelModules = import.meta.glob('./levels/*.json', { eager: true, import: 'default' });

export interface ContentReport {
  ships: ShipConfig[];
  maps: MapConfig[];
  levels: LevelConfig[];
  errors: string[];
}

export interface RawContent {
  ships: Record<string, unknown>;
  maps?: Record<string, unknown>;
  levels: Record<string, unknown>;
}

function fileId(path: string): string {
  return path.split('/').pop()!.replace(/\.json$/, '');
}

function collect<T extends { id: string }>(
  label: string,
  raw: Record<string, unknown>,
  validate: (d: unknown) => { ok: boolean; value?: T; errors: string[] },
  errors: string[],
): T[] {
  const out: T[] = [];
  for (const [path, data] of Object.entries(raw)) {
    const r = validate(data);
    if (!r.ok) errors.push(...r.errors.map((e) => `[${label} ${path}] ${e}`));
    else if (r.value!.id !== fileId(path)) errors.push(`[${label} ${path}] dosya adı id ile aynı olmalı (${r.value!.id})`);
    else out.push(r.value!);
  }
  return out;
}

/** Saf fonksiyon: verilen ham veriyi doğrular; testler kendi verisiyle çağırabilir. */
export function checkContent(raw: RawContent, opts: { deep?: boolean } = {}): ContentReport {
  const errors: string[] = [];
  const ships = collect('ship', raw.ships, validateShip, errors);
  const maps = collect('map', raw.maps ?? {}, validateMap, errors);
  const levels = collect('level', raw.levels, validateLevel, errors);

  const shipById = new Map(ships.map((s) => [s.id, s]));
  const worldById = new Map(maps.map((m) => [m.id, new WorldMap(m)]));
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
      if (!shipById.has(sid)) errors.push(`[level ${lv.id}] tanımsız gemi: ${sid}`);
    }
    if (lv.timeTarget.goldSec > lv.timeTarget.parSec) errors.push(`[level ${lv.id}] goldSec, parSec'ten büyük olamaz`);
    if (lv.timeTarget.failAfterSec !== null && lv.timeTarget.failAfterSec < lv.timeTarget.parSec) {
      errors.push(`[level ${lv.id}] failAfterSec, parSec'ten küçük olamaz`);
    }
    const times = lv.weatherTimeline.map((w) => w.atSec);
    if (times[0] !== 0) errors.push(`[level ${lv.id}] weatherTimeline 0. saniyeden başlamalı`);
    if (times.some((t, i) => i > 0 && t <= times[i - 1]!)) errors.push(`[level ${lv.id}] weatherTimeline zamanları artan sırada olmalı`);

    if (raw.maps === undefined) continue; // eski testler harita vermeden çağırabilir
    const world = worldById.get(lv.mapId);
    if (!world) {
      errors.push(`[level ${lv.id}] tanımsız harita: ${lv.mapId}`);
      continue;
    }
    if (!world.isInBounds(lv.spawn) || !world.isInBounds(lv.goal.zone)) {
      errors.push(`[level ${lv.id}] başlangıç veya hedef harita dışında`);
      continue;
    }
    // Trafik rotaları: harita içinde ve gemi su çekimine yetecek derinlikte
    for (const tr of lv.traffic ?? []) {
      const tcfg = shipById.get(tr.shipId);
      if (!tcfg) { errors.push(`[level ${lv.id}] trafik ${tr.id}: tanımsız gemi ${tr.shipId}`); continue; }
      const need = tcfg.draft + SAFETY_MARGIN + 0.5;
      const pts = tr.loop ? [...tr.route, tr.route[0]!] : tr.route;
      let bad = false;
      for (let i = 0; i < pts.length - 1 && !bad; i++) {
        const [ax, ay] = pts[i]!, [bx, by] = pts[i + 1]!;
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 8));
        for (let k = 0; k <= n; k++) {
          const x = ax + ((bx - ax) * k) / n, y = ay + ((by - ay) * k) / n;
          if (!world.isInBounds({ x, y }) || world.hardHit(x, y) || world.depthAt(x, y) < need) {
            errors.push(`[level ${lv.id}] trafik ${tr.id}: rota (${x.toFixed(0)}, ${y.toFixed(0)}) noktasında geçilemez`);
            bad = true;
            break;
          }
        }
      }
    }
    for (const sid of lv.shipIds) {
      const ship = shipById.get(sid);
      if (!ship) continue;
      const depth = world.depthAt(lv.spawn.x, lv.spawn.y);
      if (depth < ship.draft + SAFETY_MARGIN) errors.push(`[level ${lv.id}] ${sid} başlangıçta sığ suda (derinlik ${depth.toFixed(2)} m)`);
      if (opts.deep) {
        const r = checkReachability(lv, world, ship);
        if (!r.spawnOk) errors.push(`[level ${lv.id}] ${sid}: başlangıç hücresi güvenli değil`);
        else if (!r.goalOk) errors.push(`[level ${lv.id}] ${sid}: hedef bölgesinde güvenli su yok`);
        else if (!r.reachable) errors.push(`[level ${lv.id}] ${sid}: başlangıçtan hedefe güvenli rota yok`);
      }
    }
  }

  // üretilen kariyer bölümleri (7–99) de geçerli kilit hedefidir
  const careerIds = new Set(Array.from({ length: CAREER_COUNT - HANDMADE_COUNT }, (_, i) => careerId(HANDMADE_COUNT + 1 + i)));
  for (const s of ships) {
    if (s.unlockRule.type === 'level' && !levelIds.has(s.unlockRule.levelId) && !careerIds.has(s.unlockRule.levelId)) {
      errors.push(`[ship ${s.id}] unlockRule tanımsız seviyeye bağlı: ${s.unlockRule.levelId}`);
    }
    const r = s.movement.engineOrderRatios;
    if (!(r.dead_slow < r.slow && r.slow < r.half && r.half < r.full)) {
      errors.push(`[ship ${s.id}] engineOrderRatios artan sırada olmalı (dead_slow < slow < half < full)`);
    }
  }

  ships.sort((a, b) => a.id.localeCompare(b.id));
  levels.sort((a, b) => a.order - b.order);
  return { ships, maps, levels, errors };
}

export function loadContent(opts: { deep?: boolean } = {}): ContentReport {
  return checkContent({ ships: shipModules, maps: mapModules, levels: levelModules }, opts);
}
