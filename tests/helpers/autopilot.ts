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
export function autopilotRun(level: LevelConfig, mapCfg: MapConfig, ship: ShipConfig, opts: { cruise?: EngineOrder; clearance?: number; maxSec?: number; catalog?: Partial<Record<string, ShipConfig>>; trace?: [number, number, number][]; recorder?: import('../../src/replay/replay').ReplayRecorder } = {}) {
  const world = new WorldMap(mapCfg);
  // Mümkün olan en geniş emniyet payıyla rota ara (dar koylarda pay küçülür)
  const route = [opts.clearance ?? Math.max(14, ship.dimensions.beam * 1.5), 14, 8, 4]
    .map((c) => checkReachability(level, world, ship, c))
    .find((r) => r.reachable);
  if (!route) throw new Error(`${level.id}: otopilot için güvenli rota bulunamadı`);
  const path = route.path;
  const m = new Mission(level, ship, world, 'autopilot', opts.catalog);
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
    let want = bearing(p, tgt);
    // COLREG: yol veren durumdaysa sancağa kaç ve yavaşla (Kural 14/15/13); rotasını koruyorsa sürdür (Kural 17)
    const giveWay = m.colreg.current.some((r) => r.type === 'head_on' || r.type === 'crossing_give_way');
    // yetişen gemi: dar geçitte sollamak yerine öndeki açılana kadar yavaşla (Kural 13: yetişen uzak durur)
    const overtaking = m.colreg.current.some((r) => r.type === 'overtaking');
    // önde yakın gemi varsa dur (test otopilotu basit bir gözcü kullanır)
    const ahead = m.npcs.find((n) => {
      const d = dist(p, n.state.pos);
      const rel = Math.abs(angleDiff(m.state.headingDeg, bearing(p, n.state.pos)));
      return d < (ship.dimensions.length + n.cfg.dimensions.length) * 1.5 + 25 && rel < 45;
    });
    // duran gemiyi yandan dolaş, hareket edene yol ver
    const blocked = !!ahead && ahead.state.u > 0.5;
    if (ahead && !blocked) {
      for (const off of [30, -30, 50, -50]) {
        const h = ((m.state.headingDeg + off) * Math.PI) / 180;
        const okSide = [12, 25, 40].every((d) => { const x = p.x + Math.sin(h) * d, y = p.y - Math.cos(h) * d; return !world.hardHit(x, y) && world.depthAt(x, y) > ship.draft + 1; });
        if (okSide) { want = m.state.headingDeg + off; break; }
      }
    }
    if (giveWay) {
      // kaçış yönü güvenli mi? değilse rotada kal, yavaşla
      const L = ship.dimensions.length;
      const ok = [L * 2, L * 4, 40].every((d) => {
        const h = ((want + 25) * Math.PI) / 180;
        const x = p.x + Math.sin(h) * d, y = p.y - Math.cos(h) * d;
        return !world.hardHit(x, y) && world.depthAt(x, y) > ship.draft + 1.5;
      });
      if (ok) want += 25;
    }
    const err = angleDiff(course, want);
    const toGoal = dist(p, level.goal.zone);
    let order: EngineOrder = opts.cruise ?? 'half';
    if (Math.abs(err) > 60 || giveWay) order = 'slow';
    if (overtaking) order = 'dead_slow';
    if (blocked) order = 'stop';
    // yavaşlama mesafeleri gemi boyu ve durma mesafesiyle ölçeklenir
    const L = ship.dimensions.length;
    const stopDist = (ship.movement.maxSpeed * 0.6) ** 2 / (2 * ship.movement.deceleration);
    if (level.goal.maxSpeedOnArrival !== undefined && toGoal < level.goal.zone.radius + Math.max(60, stopDist * 1.1 + 2 * L)) order = 'slow';
    if (level.goal.maxSpeedOnArrival !== undefined && toGoal < level.goal.zone.radius + Math.max(25, 3 * L)) order = 'dead_slow';
    // gerekirse tornistanla fren (geri yol, Kural 8(e)): hedefe kadar normal yavaşlama yetmiyorsa
    const vArr = level.goal.maxSpeedOnArrival;
    if (vArr !== undefined && m.state.u > vArr * 0.9) {
      const need = (m.state.u ** 2 - (vArr * 0.8) ** 2) / (2 * ship.movement.deceleration);
      if (toGoal - level.goal.zone.radius < need * 1.2 + L) order = 'astern_half';
    }
    let rud = clamp(err * 1.5 - m.state.r * 0.8, -35, 35);
    if (opts.recorder) {
      rud = Math.round(rud * 10) / 10;
      opts.recorder.record(order, rud);
    }
    m.step({ order, rudderTargetDeg: rud }, FIXED_DT);
    if (opts.trace && i % 30 === 0) opts.trace.push([m.state.pos.x, m.state.pos.y, m.state.headingDeg]);
  }
  return m;
}
