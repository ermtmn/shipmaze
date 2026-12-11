import { angleDiff, bearing, clamp, dist } from '../../src/core/math';
import { FIXED_DT } from '../../src/core/loop';
import type { EngineOrder, LevelConfig, MapConfig, ShipConfig } from '../../src/data/types';
import { Mission } from '../../src/rules/mission';
import { WorldMap } from '../../src/world/map';
import { checkReachability } from '../../src/world/reachability';

/**
 * Test amaçlı basit otopilot: geçilebilirlik rotasını (geniş emniyet payıyla) takip eder.
 * Seviyenin gerçek fizikle ve gerçek görev kurallarıyla bitirilebildiğini kanıtlar.
 * Oyuncuya sunulmaz (oyunda otomatik dümen yok — şartname §11).
 */
export function autopilotRun(level: LevelConfig, mapCfg: MapConfig, ship: ShipConfig, opts: { cruise?: EngineOrder; clearance?: number; maxSec?: number } = {}) {
  const world = new WorldMap(mapCfg);
  // Mümkün olan en geniş emniyet payıyla rota ara (dar koylarda pay küçülür)
  const route = [opts.clearance ?? Math.max(14, ship.dimensions.beam * 1.5), 14, 8, 4]
    .map((c) => checkReachability(level, world, ship, c))
    .find((r) => r.reachable);
  if (!route) throw new Error(`${level.id}: otopilot için güvenli rota bulunamadı`);
  const path = route.path;
  const m = new Mission(level, ship, world, 'autopilot');
  let near = 0;
  const maxSteps = Math.round((opts.maxSec ?? 600) / FIXED_DT);

  for (let i = 0; i < maxSteps && m.status === 'running'; i++) {
    const p = m.state.pos;
    // Pure pursuit: rotada en yakın noktayı bul (yalnızca ileri), sonra en az `look` metre ötesini hedefle.
    const at = (k: number) => ({ x: path[k]![0], y: path[k]![1] });
    for (let k = near; k < Math.min(path.length, near + 40); k++) if (dist(p, at(k)) < dist(p, at(near))) near = k;
    const toGoalNow = dist(p, level.goal.zone);
    const look = toGoalNow < Math.max(60, 4 * ship.dimensions.length) ? Math.max(14, ship.dimensions.length) : Math.max(30, 2.5 * ship.dimensions.length);
    let idx = near;
    while (idx < path.length - 1 && dist(p, at(idx)) < look) idx++;
    const tgt = at(idx);
    // Akıntı/rüzgâr kaymasını telafi et: dümen hatası, burun yönüne değil fiili ilerleme yönüne (COG) göre
    const prev = m.prevState.pos;
    const moved = dist(prev, p);
    const course = moved > 0.005 && m.state.u > 0.8 ? bearing(prev, p) : m.state.headingDeg;
    const err = angleDiff(course, bearing(p, tgt));
    const toGoal = dist(p, level.goal.zone);
    let order: EngineOrder = opts.cruise ?? 'half';
    if (Math.abs(err) > 60) order = 'slow';
    // yavaşlama mesafeleri gemi boyu ve durma mesafesiyle ölçeklenir
    const L = ship.dimensions.length;
    const stopDist = (ship.movement.maxSpeed * 0.6) ** 2 / (2 * ship.movement.deceleration);
    if (level.goal.maxSpeedOnArrival !== undefined && toGoal < level.goal.zone.radius + Math.max(60, stopDist * 1.1 + 2 * L)) order = 'slow';
    if (level.goal.maxSpeedOnArrival !== undefined && toGoal < level.goal.zone.radius + Math.max(25, 3 * L)) order = 'dead_slow';
    m.step({ order, rudderTargetDeg: clamp(err * 1.5 - m.state.r * 0.8, -35, 35) }, FIXED_DT);
  }
  return m;
}
