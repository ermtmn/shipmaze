import { describe, expect, it } from 'vitest';
import { FIXED_DT } from '../src/core/loop';
import type { EngineOrder, LevelConfig, MapConfig, ShipConfig } from '../src/data/types';
import { Mission } from '../src/rules/mission';
import { scoreMission } from '../src/rules/scoring';
import { WorldMap } from '../src/world/map';
import { validateEvent } from '../src/data/validate';
import motorboatJson from '../src/data/ships/motorboat.json';
import l1fixture from './fixtures/level_cove.json';
import cove from '../src/data/maps/map_cove.json';

const boat = motorboatJson as ShipConfig;
const lv1 = l1fixture as LevelConfig;
const covemap = cove as MapConfig;
function drive(m: Mission, seconds: number, order: EngineOrder, rudder = 0) {
  for (let i = 0; i < Math.round(seconds / FIXED_DT) && m.status === 'running'; i++) m.step({ order, rudderTargetDeg: rudder }, FIXED_DT);
}

describe('T09 — kazadan sonra devam: görev başına bir kez (REQ-035, D-31, D-110)', () => {
  const grounded = () => {
    const lv: LevelConfig = { ...structuredClone(lv1), spawn: { x: 100, y: 110, headingDeg: 0, engineOrder: 'stop' } };
    const m = new Mission(lv, boat, new WorldMap(covemap));
    drive(m, 20, 'half');
    return m;
  };

  it('karaya oturan tekne onarılır, güvenli yere alınır ve görev sürer; ikinci kez olmaz', () => {
    const m = grounded();
    expect(m.status).toBe('failed');
    expect(m.failReason).toBe('grounding');
    expect(m.canRevive()).toBe(true);
    const crashAt = { ...m.state.pos };
    expect(m.revive()).toBe(true);
    expect(m.status).toBe('running');
    expect(m.failReason).toBeNull();
    expect(m.state.hp).toEqual(boat.hpByZone);
    expect(m.state.flood).toBe(0);
    expect(m.state.u).toBe(0);
    expect(Math.hypot(m.state.pos.x - crashAt.x, m.state.pos.y - crashAt.y)).toBeGreaterThanOrEqual(10);
    expect(m.events.some((e) => e.type === 'revive')).toBe(true);
    for (const e of m.events) expect(validateEvent(e).ok, e.type).toBe(true);
    // aynı görevde ikinci devam yok
    drive(m, 60, 'half');
    if (m.status === 'failed') {
      expect(m.canRevive()).toBe(false);
      expect(m.revive()).toBe(false);
    }
  });

  it('süre dolması devam hakkı vermez', () => {
    const lv: LevelConfig = { ...structuredClone(lv1), timeTarget: { ...lv1.timeTarget, failAfterSec: 3 } };
    const m = new Mission(lv, boat, new WorldMap(covemap));
    drive(m, 5, 'stop');
    expect(m.failReason).toBe('timeout');
    expect(m.canRevive()).toBe(false);
  });

  it('devam edilen görevde hasar puanı 0 ve 3 yıldız yok', () => {
    const m = grounded();
    m.revive();
    // hedefe ışınla: başarı
    m.state.pos = { x: lv1.goal.zone.x, y: lv1.goal.zone.y };
    m.state.headingDeg = lv1.goal.type === 'dock' ? lv1.goal.headingDeg : m.state.headingDeg;
    drive(m, 1, 'stop');
    expect(m.status).toBe('success');
    const sc = scoreMission(m);
    expect(sc.lines.find((l) => l.key === 'damage')!.points).toBe(0);
    expect(sc.stars).toBeLessThan(3);
    expect(sc.criticalViolation).toBe(true);
  });
});
