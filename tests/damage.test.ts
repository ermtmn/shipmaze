import { describe, expect, it } from 'vitest';
import { FIXED_DT } from '../src/core/loop';
import type { EngineOrder, LevelConfig, MapConfig, ShipConfig } from '../src/data/types';
import { Mission, RUDDER_JAM_BELOW } from '../src/rules/mission';
import { scoreMission, STAR_THRESHOLDS, WEIGHTS } from '../src/rules/scoring';
import { CALM, createShipState, effectiveDraft, stepShip } from '../src/ships/physics';
import { WorldMap } from '../src/world/map';
import { autopilotRun } from './helpers/autopilot';
import motorboatJson from '../src/data/ships/motorboat.json';
import ferryJson from '../src/data/ships/ferry.json';
import fishingJson from '../src/data/ships/fishing.json';
import l1 from '../src/data/levels/proto_001.json';
import l3 from '../src/data/levels/proto_003.json';
import cove from '../src/data/maps/map_cove.json';
import harbor from '../src/data/maps/map_harbor.json';

const boat = motorboatJson as ShipConfig;
const ferry = ferryJson as ShipConfig;
const fishing = fishingJson as ShipConfig;
const lv1 = l1 as LevelConfig;

function drive(m: Mission, seconds: number, order: EngineOrder, rudder = 0) {
  for (let i = 0; i < Math.round(seconds / FIXED_DT) && m.status === 'running'; i++) m.step({ order, rudderTargetDeg: rudder }, FIXED_DT);
}
function stopDist(cfg: ShipConfig) {
  const s = createShipState(cfg, { x: 0, y: 0 }, 0);
  for (let i = 0; i < 60 * 900; i++) stepShip(s, cfg, { order: 'full', rudderTargetDeg: 0 }, CALM, FIXED_DT);
  const y0 = s.pos.y;
  while (s.u > 0.01) stepShip(s, cfg, { order: 'stop', rudderTargetDeg: 0 }, CALM, FIXED_DT);
  return y0 - s.pos.y;
}

describe('T04 — gerçek gemi verisiyle durma mesafesi', () => {
  it('feribot > balıkçı > motorlu tekne', () => {
    const b = stopDist(boat), f = stopDist(fishing), r = stopDist(ferry);
    expect(f).toBeGreaterThan(b);
    expect(r).toBeGreaterThan(f * 4);
    expect(r).toBeGreaterThan(200);
  });
});

describe('T06 — dümen hasarı', () => {
  it('kıç darbeleri dümeni sıkıştırır; sıkışan dümen eğime cevap vermez', () => {
    const m = new Mission(lv1, boat, new WorldMap(cove as MapConfig));
    drive(m, 2, 'slow', 20);
    // kıç bölgesine hasar (ör. iskeleye geri sekerek çarpma)
    (m as unknown as { damage: (z: string, a: number) => void }).damage('stern', boat.systems.rudderHP * (1 - RUDDER_JAM_BELOW) / 0.6 + 1);
    expect(m.state.rudderJammed).toBe(true);
    expect(m.events.some((e) => e.type === 'system_failure' && e.details.system === 'rudder')).toBe(true);
    const jammedAt = m.state.rudderDeg;
    drive(m, 3, 'slow', -35);
    expect(m.state.rudderDeg).toBe(jammedAt);
  });

  it('hasarlı (sıkışmamış) dümen daha yavaş döner ve sınırı küçülür', () => {
    const fresh = createShipState(boat, { x: 0, y: 0 }, 0);
    const hurt = createShipState(boat, { x: 0, y: 0 }, 0);
    hurt.rudderHP = boat.systems.rudderHP * 0.4;
    for (let i = 0; i < 30; i++) {
      stepShip(fresh, boat, { order: 'half', rudderTargetDeg: 35 }, CALM, FIXED_DT);
      stepShip(hurt, boat, { order: 'half', rudderTargetDeg: 35 }, CALM, FIXED_DT);
    }
    expect(hurt.rudderDeg).toBeLessThan(fresh.rudderDeg);
  });
});

describe('Makine arızası ve su alma', () => {
  it('makine tamamen arızalıyken tekne hızlanamaz', () => {
    const s = createShipState(boat, { x: 0, y: 0 }, 0);
    s.engineHP = 0;
    for (let i = 0; i < 600; i++) stepShip(s, boat, { order: 'full', rudderTargetDeg: 0 }, CALM, FIXED_DT);
    expect(s.u).toBe(0);
  });

  it('su alan tekne yavaşlar ve daha derine oturur', () => {
    const a = createShipState(boat, { x: 0, y: 0 }, 0);
    const b = createShipState(boat, { x: 0, y: 0 }, 0);
    b.flood = 0.6;
    for (let i = 0; i < 1200; i++) {
      stepShip(a, boat, { order: 'full', rudderTargetDeg: 0 }, CALM, FIXED_DT);
      stepShip(b, boat, { order: 'full', rudderTargetDeg: 0 }, CALM, FIXED_DT);
    }
    expect(b.u).toBeLessThan(a.u * 0.8);
    expect(effectiveDraft(boat, b)).toBeGreaterThan(boat.draft);
  });

  it('hafif hasar su aldırmaz; %30 üstü hasar su aldırır', () => {
    const m = new Mission(lv1, boat, new WorldMap(cove as MapConfig));
    m.state.hp.port = boat.hpByZone.port * 0.75;
    expect(m.leakRate()).toBe(0);
    m.state.hp.port = boat.hpByZone.port * 0.3;
    expect(m.leakRate()).toBeGreaterThan(0);
  });

  it('kırık bölge ile tekne zamanla batar (olay kaydı ile)', () => {
    const m = new Mission(lv1, boat, new WorldMap(cove as MapConfig));
    m.state.hp.bow = 0;
    drive(m, 120, 'stop');
    expect(m.failReason).toBe('sinking');
    expect(m.metrics.maxFlood).toBe(1);
  });
});

describe('Puanlama ve yıldız (§12)', () => {
  it('ağırlıklar 100 eder; COLREG\'siz görevde 25 puan diğerlerine dağıtılır', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
    const m = autopilotRun(lv1, cove as MapConfig, boat);
    const r = scoreMission(m);
    expect(r.lines.some((l) => l.key === 'colreg')).toBe(false);
    expect(r.lines.reduce((a, l) => a + l.max, 0)).toBeCloseTo(100, 1);
    expect(r.total).toBeGreaterThanOrEqual(0);
    expect(r.total).toBeLessThanOrEqual(100);
  });

  it('temiz ve hızlı bitiş yüksek puan ve en az 2 yıldız alır', () => {
    const m = autopilotRun(lv1, cove as MapConfig, boat, { cruise: 'full' });
    const r = scoreMission(m);
    expect(m.status).toBe('success');
    expect(r.total).toBeGreaterThanOrEqual(STAR_THRESHOLDS[1]);
    expect(r.stars).toBeGreaterThanOrEqual(2);
  });

  it('başarısız görev 0 puan, 0 yıldız', () => {
    const m = new Mission({ ...structuredClone(lv1), spawn: { x: 100, y: 110, headingDeg: 0, engineOrder: 'stop' } }, boat, new WorldMap(cove as MapConfig));
    drive(m, 30, 'half');
    const r = scoreMission(m);
    expect(m.status).toBe('failed');
    expect(r.total).toBe(0);
    expect(r.stars).toBe(0);
  });

  it('çarpışma 3 yıldızı engeller ve güvenli seyir puanını düşürür', () => {
    const clean = autopilotRun(lv1, cove as MapConfig, boat, { cruise: 'full' });
    const hit = autopilotRun(lv1, cove as MapConfig, boat, { cruise: 'full' });
    hit.collisions = 1;
    const a = scoreMission(clean), b = scoreMission(hit);
    expect(b.stars).toBeLessThan(3);
    expect(b.lines.find((l) => l.key === 'safety')!.points).toBeLessThan(a.lines.find((l) => l.key === 'safety')!.points);
  });

  it('yanaşmada daha yavaş ve düzgün varış daha yüksek manevra puanı alır', () => {
    const m = autopilotRun(l3 as LevelConfig, harbor as MapConfig, boat);
    const r1 = scoreMission(m);
    m.metrics.arrivalSpeed = 1.7;
    m.metrics.arrivalHeadingError = 28;
    const r2 = scoreMission(m);
    expect(r2.lines.find((l) => l.key === 'maneuver')!.points).toBeLessThan(r1.lines.find((l) => l.key === 'maneuver')!.points);
  });

  it('puan deterministik: aynı koşu aynı puan', () => {
    const a = scoreMission(autopilotRun(lv1, cove as MapConfig, boat));
    const b = scoreMission(autopilotRun(lv1, cove as MapConfig, boat));
    expect(b).toEqual(a);
  });
});

describe('Engel türüne göre darbe', () => {
  it('şamandıraya çarpmak kayaya çarpmaktan çok daha az hasar verir', () => {
    const lvBuoy: LevelConfig = { ...structuredClone(lv1), spawn: { x: 58, y: 60, headingDeg: 0, engineOrder: 'stop' } };
    const lvRock: LevelConfig = { ...structuredClone(lv1), spawn: { x: 78, y: 175, headingDeg: 0, engineOrder: 'stop' } };
    const run = (lv: LevelConfig) => {
      const m = new Mission(lv, boat, new WorldMap(cove as MapConfig));
      for (let i = 0; i < 60 * 8 && m.collisions === 0 && m.status === 'running'; i++) m.step({ order: 'full', rudderTargetDeg: 0 }, FIXED_DT);
      const ev = m.events.find((e) => e.type === 'collision')!;
      return { with: ev.details.with, perV2: Number(ev.details.damage) / Number(ev.details.speed) ** 2 };
    };
    const b = run(lvBuoy), r = run(lvRock);
    expect(b.with).toBe('buoy');
    expect(r.with).toBe('rock');
    expect(b.perV2).toBeLessThan(r.perV2 / 3);
  });
});
