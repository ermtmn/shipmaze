import { describe, expect, it } from 'vitest';
import { FIXED_DT } from '../src/core/loop';
import type { EngineOrder, LevelConfig, MapConfig, ShipConfig } from '../src/data/types';
import { Mission } from '../src/rules/mission';
import { currentAt, weatherAt } from '../src/rules/weather';
import { WorldMap } from '../src/world/map';
import { validateEvent } from '../src/data/validate';
import { autopilotRun } from './helpers/autopilot';
import motorboatJson from '../src/data/ships/motorboat.json';
import l1 from '../src/data/levels/proto_001.json';
import coveExit from '../src/data/maps/map_cove_exit.json';
import l1fixture from './fixtures/level_cove.json';
import l2 from '../src/data/levels/proto_002.json';
import l3 from '../src/data/levels/proto_003.json';
import cove from '../src/data/maps/map_cove.json';
import strait from '../src/data/maps/map_strait.json';
import harbor from '../src/data/maps/map_harbor.json';
import ferryMap from '../src/data/maps/map_ferry_port.json';
import l4 from '../src/data/levels/proto_004.json';
import l5 from '../src/data/levels/proto_005.json';
import ferryShipD14 from '../src/data/ships/ferry.json';
import fishingJson from '../src/data/ships/fishing.json';
import ferryJson from '../src/data/ships/ferry.json';
import l6 from '../src/data/levels/proto_006.json';
import archi from '../src/data/maps/map_archipelago.json';

const boat = motorboatJson as ShipConfig;
const lv1 = l1fixture as LevelConfig;
const lv2 = l2 as unknown as LevelConfig;
const lv3 = l3 as LevelConfig;
const covemap = cove as MapConfig;

function drive(m: Mission, seconds: number, order: EngineOrder, rudder = 0) {
  for (let i = 0; i < Math.round(seconds / FIXED_DT) && m.status === 'running'; i++) m.step({ order, rudderTargetDeg: rudder }, FIXED_DT);
}

describe('Harita derinliği ve engeller', () => {
  const w = new WorldMap(covemap);
  it('açık suda harita derinliği', () => {
    expect(w.depthAt(84, 180)).toBeCloseTo(covemap.waterDepth, 5);
  });
  it('kara içinde derinlik 0', () => {
    expect(w.depthAt(5, 150)).toBe(0);
  });
  it('kıyıya yaklaştıkça derinlik azalır', () => {
    const far = w.depthAt(60, 150);
    const near = w.depthAt(45, 150);
    expect(near).toBeLessThan(far);
  });
  it('sığlık içinde tanımlı derinlik', () => {
    expect(w.depthAt(100, 61)).toBeCloseTo(0.6, 5);
  });
  it('iskele sert engel, yanı derin', () => {
    expect(w.hardHit(72, 240)?.kind).toBe('pier');
    expect(w.depthAt(77, 240)).toBeGreaterThan(boat.draft + 0.3);
  });
  it('kaya ve şamandıra sert engel', () => {
    expect(w.hardHit(78, 120)?.kind).toBe('rock');
    expect(w.hardHit(58, 28)?.kind).toBe('buoy');
  });
  it('harita dışı sınır', () => {
    expect(w.hardHit(-1, 50)?.kind).toBe('edge');
  });
});

describe('T05 — sığlıkta karaya oturma', () => {
  it('draft altı sığlığa giren tekne oturur, hasar alır, olay kaydedilir', () => {
    // Sığlığın güneyinden kuzeye, doğrudan üzerine
    const lv: LevelConfig = { ...structuredClone(lv1), spawn: { x: 100, y: 110, headingDeg: 0, engineOrder: 'stop' } };
    const m = new Mission(lv, boat, new WorldMap(covemap));
    drive(m, 20, 'half');
    expect(m.status).toBe('failed');
    expect(m.failReason).toBe('grounding');
    const ev = m.events.find((e) => e.type === 'grounding')!;
    expect(ev).toBeDefined();
    expect(ev.details.depth as number).toBeLessThan(boat.draft + 0.3);
    expect(ev.details.zone).toBe('bow');
    expect(m.state.hp.bow).toBeLessThan(boat.hpByZone.bow);
    expect(validateEvent(ev).ok).toBe(true);
  });

  it('daha hızlı oturma daha çok hasar verir', () => {
    const run = (order: EngineOrder) => {
      const lv: LevelConfig = { ...structuredClone(lv1), spawn: { x: 100, y: 110, headingDeg: 0, engineOrder: 'stop' } };
      const m = new Mission(lv, boat, new WorldMap(covemap));
      drive(m, 30, order);
      return boat.hpByZone.bow - m.state.hp.bow;
    };
    expect(run('full')).toBeGreaterThan(run('slow'));
  });
});

describe('Çarpışma', () => {
  it('kayaya tam yolla çarpma hasar verir ve tekneyi durdurur', () => {
    // kayanın güneyinden kuzeye
    const lv: LevelConfig = { ...structuredClone(lv1), spawn: { x: 78, y: 175, headingDeg: 0, engineOrder: 'stop' } };
    const m = new Mission(lv, boat, new WorldMap(covemap));
    drive(m, 8, 'full');
    const col = m.events.find((e) => e.type === 'collision');
    expect(col).toBeDefined();
    expect(col!.details.with).toBe('rock');
    expect(m.state.hp.bow).toBeLessThan(boat.hpByZone.bow);
    expect(m.collisions).toBeGreaterThanOrEqual(1);
  });

  it('yavaş temas (yanaşma) hasar vermez', () => {
    // kayanın 2 m güneyinden 0.3 m/s ile süzülerek temas
    const lv: LevelConfig = { ...structuredClone(lv1), spawn: { x: 78, y: 136, headingDeg: 0, engineOrder: 'stop' } };
    const m = new Mission(lv, boat, new WorldMap(covemap));
    m.state.u = 0.35;
    for (let i = 0; i < 600; i++) {
      m.state.u = Math.max(m.state.u, 0.3); // sabit sürünme hızı
      m.step({ order: 'stop', rudderTargetDeg: 0 }, FIXED_DT);
    }
    expect(m.status).toBe('running');
    expect(m.state.hp.bow).toBe(boat.hpByZone.bow);
  });

  it('art arda sert çarpışmalar su aldırır ve tekne batar', () => {
    const lv: LevelConfig = { ...structuredClone(lv1), spawn: { x: 78, y: 175, headingDeg: 0, engineOrder: 'stop' } };
    const m = new Mission(lv, boat, new WorldMap(covemap));
    for (let k = 0; k < 10 && m.status === 'running'; k++) {
      // geri çekil (sınamada konumu doğrudan ayarlıyoruz) ve tekrar çarp
      m.state.pos = { x: 78, y: 175 };
      m.state.headingDeg = 0;
      m.state.u = 0;
      drive(m, 8, 'full');
    }
    drive(m, 300, 'stop');
    expect(m.status).toBe('failed');
    expect(m.failReason).toBe('sinking');
    expect(m.events.some((e) => e.type === 'damage' && e.details.flooding === true)).toBe(true);
  });
});

describe('Süre ve hedef koşulları', () => {
  it('süre sınırı aşılırsa başarısız', () => {
    const lv: LevelConfig = { ...structuredClone(lv1), timeTarget: { parSec: 5, goldSec: 3, failAfterSec: 5 } };
    const m = new Mission(lv, boat, new WorldMap(covemap));
    drive(m, 6, 'stop');
    expect(m.failReason).toBe('timeout');
  });

  it('yanaşmada daireye ok yönünde girmek yeterli — hızlı giriş de kabul (D-11)', () => {
    const lv: LevelConfig = {
      ...structuredClone(lv1),
      spawn: { x: 80, y: 60, headingDeg: 0, engineOrder: 'stop' },
      goal: { type: 'dock', zone: { x: 80, y: 30, radius: 12 }, headingDeg: 0, headingToleranceDeg: 30, maxSpeedOnArrival: 1 },
    };
    const m = new Mission(lv, boat, new WorldMap(covemap));
    for (let i = 0; i < 60 * 6 && m.status === 'running'; i++) m.step({ order: 'full', rudderTargetDeg: 0 }, FIXED_DT);
    expect(m.status).toBe('success');
    expect(m.goalHint()).toBeNull();
  });

  it('yanaşmada ters yönde girilirse kabul edilmez, yön ipucu verilir', () => {
    const lv: LevelConfig = {
      ...structuredClone(lv1),
      spawn: { x: 80, y: 20, headingDeg: 180, engineOrder: 'stop' },
      goal: { type: 'dock', zone: { x: 80, y: 30, radius: 12 }, headingDeg: 0, headingToleranceDeg: 30, maxSpeedOnArrival: 1 },
    };
    const m = new Mission(lv, boat, new WorldMap(covemap));
    let sawHint = false;
    for (let i = 0; i < 60 * 3 && m.status === 'running'; i++) {
      m.step({ order: 'slow', rudderTargetDeg: 0 }, FIXED_DT);
      if (m.goalHint() === 'wrong_heading') sawHint = true;
    }
    expect(sawHint).toBe(true);
    expect(m.events.some((e) => e.type === 'goal_reached')).toBe(false);
  });
});

describe('Hava ve akıntı', () => {
  it('geçiş süresi boyunca rüzgâr kısa yoldan döner', () => {
    const tl = [
      { atSec: 0, type: 'clear', intensity: 0, direction: 350, windSpeed: 4, transitionDuration: 0, visibilityMeters: 10000, waveState: 'calm' },
      { atSec: 10, type: 'rain', intensity: 0.5, direction: 30, windSpeed: 8, transitionDuration: 10, visibilityMeters: 2000, waveState: 'slight' },
    ] as LevelConfig['weatherTimeline'];
    const w = weatherAt(tl, 15);
    expect(w.windFromDeg).toBeCloseTo(10, 6);
    expect(w.windSpeed).toBeCloseTo(6, 6);
    expect(weatherAt(tl, 25).visibilityMeters).toBe(2000);
  });

  it('alanlı akıntı yalnızca kendi alanında etkili', () => {
    const fields = lv3.currents;
    expect(currentAt(fields, { x: 300, y: 500 }).x).toBeCloseTo(0.5, 6);
    expect(currentAt(fields, { x: 300, y: 200 }).x).toBe(0);
  });
});

describe('Bitirilebilirlik — 3 prototip görev gerçek fizik ve kurallarla tamamlanır', () => {
  const cases: [string, LevelConfig, MapConfig][] = [
    ['proto_001 Koydan Çıkış', l1 as unknown as LevelConfig, coveExit as MapConfig],
    ['proto_002 Kayalık Geçit', lv2, strait as MapConfig],
    ['proto_003 Limana Yanaşma', lv3, harbor as MapConfig],
  ];
  const extra: [string, LevelConfig, MapConfig, ShipConfig][] = [
    ['proto_004 Yağmurda Dönüş (balıkçı)', l4 as LevelConfig, strait as MapConfig, fishingJson as ShipConfig],
    ['proto_005 Feribotla İskeleye (feribot)', l5 as LevelConfig, ferryMap as MapConfig, ferryJson as ShipConfig],
    ["proto_006 Adalar Labirenti (trafik + COLREG)", l6 as unknown as LevelConfig, archi as MapConfig, motorboatJson as ShipConfig],
  ];
  const catalog = { motorboat: motorboatJson as ShipConfig, fishing: fishingJson as ShipConfig, ferry: ferryJson as ShipConfig };
  for (const [name, lv, map, ship] of extra) {
    it(name, () => {
      // Trafikli bölümde bitirilebilirlik haritaya göre ölçülür; trafik davranışı ayrıca test edilir (aşağıda)
      const m = autopilotRun(lv, map, ship, { maxSec: 1200, catalog: lv.traffic?.length ? undefined : catalog });
      const fail = m.events.find((e) => e.type === 'level_failed');
      expect(fail?.details, `başarısız: ${JSON.stringify(fail)} t=${m.time.toFixed(1)}`).toBeUndefined();
      expect(m.status).toBe('success');
      expect(m.collisions).toBe(0);
      expect(m.time).toBeLessThan(lv.timeTarget.parSec * 1.2);
    });
  }
  for (const [name, lv, map] of cases) {
    it(name, () => {
      const m = autopilotRun(lv, map, boat, { catalog: { fishing: fishingJson as ShipConfig, ferry: ferryJson as ShipConfig } });
      const fail = m.events.find((e) => e.type === 'level_failed');
      expect(fail?.details, `başarısız: ${JSON.stringify(fail)} t=${m.time.toFixed(1)}`).toBeUndefined();
      expect(m.status).toBe('success');
      expect(m.collisions).toBe(0);
      // Bölüm süresi şartnamedeki ölçekte olmalı (proto bölümleri ≤ 5 dk)
      expect(m.time).toBeLessThan(300);
    });
  }

  it('trafik gemileri rotalarını karaya oturmadan, harita dışına çıkmadan tamamlar', () => {
    for (const [lv, map] of [[lv2, strait as MapConfig], [l6 as unknown as LevelConfig, archi as MapConfig]] as const) {
      const m = new Mission(lv, boat, new WorldMap(map), 'npc', catalog);
      const w = new WorldMap(map);
      let minClear = Infinity;
      for (let i = 0; i < 60 * 600 && m.status === 'running'; i++) {
        m.step({ order: 'stop', rudderTargetDeg: 0 }, FIXED_DT);
        for (const n of m.npcs) {
          if (n.mode === 'waiting') continue;
          expect(w.isInBounds(n.state.pos), `${n.def.id} harita dışında`).toBe(true);
          expect(w.hardHit(n.state.pos.x, n.state.pos.y), `${n.def.id} engelde`).toBeNull();
          minClear = Math.min(minClear, w.depthAt(n.state.pos.x, n.state.pos.y) - n.cfg.draft);
        }
      }
      expect(minClear).toBeGreaterThan(0.3);
      for (const n of m.npcs) expect(['done', 'route', 'avoid'], n.def.id).toContain(n.mode);
    }
  });

  it('aynı girdilerle iki koşu birebir aynı sonucu verir (deterministik replay)', () => {
    const a = autopilotRun(lv2, strait as MapConfig, boat);
    const b = autopilotRun(lv2, strait as MapConfig, boat);
    expect(b.time).toBe(a.time);
    expect(b.state.pos).toEqual(a.state.pos);
    expect(b.events).toEqual(a.events);
  });
});

describe('Sıkışma güvenlik ağı (D-14)', () => {
  const setup = (x: number, y: number, h: number) => {
    const m = new Mission(l5 as LevelConfig, ferryShipD14 as ShipConfig, new WorldMap(ferryMap as MapConfig), 't');
    m.state.pos = { x, y }; m.prevState.pos = { x, y }; m.state.headingDeg = h;
    return m;
  };
  const run = (m: Mission, sec: number, rudder = 0) => {
    for (let i = 0; i < sec * 60 && m.status === 'running'; i++) m.step({ order: 'full', rudderTargetDeg: rudder }, FIXED_DT);
  };
  it('harita sınırı görünmez duvar gibi kilitlemez: rüzgâr sınıra itse de gemi sınır boyunca ilerler', () => {
    const m = setup(1370, 1450, 0);
    run(m, 30);
    expect(m.status).toBe('running');
    expect(m.state.pos.y).toBeLessThan(1450 - 30);
    expect(m.rescues).toBe(0);
    expect(m.collisions).toBe(0);
  });
  it('sınıra baş vurup kalan gemi 8 s sonra römorkörle geri çekilir; sonra yeniden yol alabilir', () => {
    const m = setup(1300, 1300, 90);
    run(m, 50);
    expect(m.status).toBe('running');
    expect(m.rescues).toBeGreaterThanOrEqual(1);
    expect(m.events.some((e) => e.type === 'rescue')).toBe(true);
    expect(m.state.pos.x).toBeLessThan(1400 - ferryShipD14.dimensions.length / 2);
  });
  it('makine STOP iken kurtarma yapılmaz', () => {
    const m = setup(1300, 1300, 90);
    for (let i = 0; i < 50 * 60; i++) m.step({ order: 'stop', rudderTargetDeg: 0 }, FIXED_DT);
    expect(m.rescues).toBe(0);
  });
});
