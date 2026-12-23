import { describe, expect, it } from 'vitest';
import { FIXED_DT } from '../src/core/loop';
import { assessRisk, classify, ColregJudge, cpa, mustGiveWay, type Kin } from '../src/rules/colreg';
import { NpcShip, insideHull } from '../src/rules/traffic';
import { CALM, createShipState } from '../src/ships/physics';
import type { LevelConfig, MapConfig, ShipConfig, TrafficShip } from '../src/data/types';
import { Mission } from '../src/rules/mission';
import { WorldMap } from '../src/world/map';
import { scoreMission } from '../src/rules/scoring';
import motorboat from '../src/data/ships/motorboat.json';
import fishing from '../src/data/ships/fishing.json';
import l2 from '../src/data/levels/proto_002.json';
import strait from '../src/data/maps/map_strait.json';

const k = (x: number, y: number, h: number, v: number, L = 10): Kin => ({ pos: { x, y }, headingDeg: h, speed: v, length: L });

describe('CPA / TCPA', () => {
  it('karşılıklı gelen iki gemi: CPA ≈ yanal ofset, TCPA = mesafe / kapanma hızı', () => {
    const r = cpa(k(0, 0, 0, 5), k(10, -500, 180, 5));
    expect(r.tcpa).toBeCloseTo(50, 6);
    expect(r.dcpa).toBeCloseTo(10, 6);
  });
  it('uzaklaşan gemi: tcpa < 0', () => {
    expect(cpa(k(0, 0, 0, 5), k(0, 200, 180, 5)).tcpa).toBeLessThan(0);
  });
});

describe('Karşılaşma sınıflandırma', () => {
  it('Kural 14: baş başa', () => {
    expect(classify(k(0, 0, 0, 5), k(5, -400, 182, 5))).toBe('head_on');
  });
  it('Kural 15: diğeri sancağımda → yol veririm', () => {
    // ben kuzeye, o doğudan batıya gidiyor ve sancağımda
    expect(classify(k(0, 0, 0, 5), k(300, -300, 270, 5))).toBe('crossing_give_way');
  });
  it('Kural 17: diğeri iskelemde → rotamı korurum', () => {
    expect(classify(k(0, 0, 0, 5), k(-300, -300, 90, 5))).toBe('crossing_stand_on');
  });
  it('Kural 13: arkadan daha hızlı yaklaşan yetişen gemidir', () => {
    const slow = k(0, -200, 0, 3), fast = k(0, 0, 0, 8);
    expect(classify(fast, slow)).toBe('overtaking');
    expect(classify(slow, fast)).toBe('being_overtaken');
  });
  it('risk: yakın CPA ve yaklaşma', () => {
    expect(assessRisk(k(0, 0, 0, 5), k(10, -500, 180, 5)).risk).toBe(true);
    expect(assessRisk(k(0, 0, 0, 5), k(900, -500, 180, 5)).risk).toBe(false);
  });
});

describe('NPC davranışı', () => {
  const route = (pts: [number, number][]): TrafficShip => ({ id: 'npc1', shipId: 'fishing', route: pts, speed: 4, loop: false, startDelaySec: 0 });
  it('çarpışan gemi oyuncu uzaklaşınca yoluna devam eder, dibindeyken bekler (D-102)', () => {
    const npc = new NpcShip(route([[350, 300], [350, 900]]), fishing as ShipConfig);
    const y0 = npc.state.pos.y;
    npc.stop();
    const near = { pos: { x: 350, y: y0 + 12 }, headingDeg: 0, speed: 0, length: 8 };
    for (let i = 0; i < 60 * 20; i++) npc.step(FIXED_DT, i * FIXED_DT, CALM, near);
    expect(npc.mode).toBe('stopped');
    const far = { ...near, pos: { x: 500, y: y0 + 12 } };
    for (let i = 60 * 20; i < 60 * 50; i++) npc.step(FIXED_DT, i * FIXED_DT, CALM, far);
    expect(npc.mode).not.toBe('stopped');
    expect(npc.state.pos.y).toBeGreaterThan(y0 + 40);
  });
  it('baş başa karşılaşmada NPC sancağa döner (Kural 14)', () => {
    const npc = new NpcShip(route([[350, 300], [350, 900]]), fishing as ShipConfig); // güneye
    const player = createShipState(motorboat as ShipConfig, { x: 352, y: 800 }, 0); // kuzeye
    player.u = 5;
    const h0 = npc.state.headingDeg;
    for (let i = 0; i < 60 * 30; i++) {
      npc.step(FIXED_DT, i * FIXED_DT, CALM, { pos: player.pos, headingDeg: 0, speed: 5, length: 8 });
      player.pos.y -= 5 * FIXED_DT;
      if (npc.mode === 'avoid') break;
    }
    expect(npc.mode).toBe('avoid');
    for (let i = 0; i < 60 * 6; i++) npc.step(FIXED_DT, 30 + i * FIXED_DT, CALM, { pos: player.pos, headingDeg: 0, speed: 5, length: 8 });
    // güneye giderken sancak = batı: heading 180'den büyür
    const turned = ((npc.state.headingDeg - h0 + 540) % 360) - 180;
    expect(turned).toBeGreaterThan(15);
  });

  it('rotasını koruyan NPC erken manevra yapmaz (Kural 17a)', () => {
    // NPC kuzeye gidiyor; oyuncu NPC'nin sancağından batıya geliyor → oyuncu NPC'yi iskelesinde görür...
    // NPC açısından oyuncu sancağında değil iskelesinde olmalı: oyuncu batıdan doğuya gelsin
    const npc = new NpcShip(route([[400, 900], [400, 200]]), fishing as ShipConfig);
    let px = 0;
    for (let i = 0; i < 60 * 20; i++) {
      npc.step(FIXED_DT, i * FIXED_DT, CALM, { pos: { x: px, y: 640 }, headingDeg: 90, speed: 5, length: 8 });
      px += 5 * FIXED_DT;
    }
    expect(npc.role === null || npc.role === 'crossing_stand_on').toBe(true);
    expect(npc.mode).toBe('route');
  });

  it('gövde içi testi', () => {
    const s = createShipState(fishing as ShipConfig, { x: 0, y: 0 }, 0);
    expect(insideHull({ x: 0, y: 0 }, s, 14, 4.6)).toBe(true);
    expect(insideHull({ x: 3, y: 0 }, s, 14, 4.6)).toBe(false);
    expect(insideHull({ x: 0, y: -6.9 }, s, 14, 4.6)).toBe(true);
  });
});

describe('Oyuncu değerlendirmesi (T07 — açıklanabilir puan)', () => {
  function headOn(playerTurn: number) {
    const lv = structuredClone(l2) as unknown as LevelConfig;
    lv.spawn = { x: 350, y: 1000, headingDeg: 0, engineOrder: 'half' };
    lv.traffic = [{ id: 'f1', shipId: 'fishing', route: [[352, 480], [352, 1060]], speed: 3, loop: false, startDelaySec: 0 }];
    lv.scoringProfile = { includesColreg: true };
    const m = new Mission(lv, motorboat as ShipConfig, new WorldMap(strait as MapConfig), 't', { fishing: fishing as ShipConfig });
    for (let i = 0; i < 60 * 70 && m.status === 'running'; i++) {
      const rec = m.colreg.current.find((r) => r.type === 'head_on');
      const rud = rec ? playerTurn : 0;
      m.step({ order: 'half', rudderTargetDeg: rud }, FIXED_DT);
    }
    m.colreg.finish(() => undefined);
    return m;
  }
  it('baş başa karşılaşmada sancağa dönen oyuncu uyumlu', () => {
    const m = headOn(+12);
    const rec = m.colreg.records.find((r) => r.type === 'head_on')!;
    expect(rec).toBeDefined();
    expect(rec.outcome).toBe('compliant');
    expect(m.events.some((e) => e.type === 'colreg_warning')).toBe(true);
  });
  it('baş başa karşılaşmada iskeleye dönen oyuncu ihlal (Kural 14) — olay kaydı gerekçeli', () => {
    const m = headOn(-12);
    const rec = m.colreg.records.find((r) => r.type === 'head_on')!;
    expect(rec.outcome).toBe('violation');
    const ev = m.events.find((e) => e.type === 'colreg_violation')!;
    expect(ev.details.rule).toBe(14);
    expect(String(ev.details.reason)).toContain('head_on');
  });
  it('ihlal COLREG puanını düşürür ve 3 yıldızı engeller', () => {
    const good = headOn(+12), bad = headOn(-12);
    const a = scoreMission(good), b = scoreMission(bad);
    const ca = a.lines.find((l) => l.key === 'colreg')!, cb = b.lines.find((l) => l.key === 'colreg')!;
    expect(cb.ratio).toBeLessThan(ca.ratio);
    expect(b.criticalViolation).toBe(true);
  });
  it('gemi–gemi çarpışması kaydedilir ve ihlal sayılır', () => {
    const lv = structuredClone(l2) as unknown as LevelConfig;
    lv.spawn = { x: 350, y: 1030, headingDeg: 0, engineOrder: 'half' };
    lv.traffic = [{ id: 'f1', shipId: 'fishing', route: [[350, 940], [350, 950]], speed: 0.5, loop: false, startDelaySec: 0 }];
    lv.scoringProfile = { includesColreg: true };
    const m = new Mission(lv, motorboat as ShipConfig, new WorldMap(strait as MapConfig), 't', { fishing: fishing as ShipConfig });
    for (let i = 0; i < 60 * 40 && m.collisions === 0 && m.status === 'running'; i++) m.step({ order: 'full', rudderTargetDeg: 0 }, FIXED_DT);
    expect(m.events.some((e) => e.type === 'collision' && e.details.with === 'ship')).toBe(true);
    m.colreg.finish(() => undefined);
    expect(m.colreg.records.some((r) => r.outcome === 'violation')).toBe(true);
  });
  it('trafik deterministik', () => {
    const a = headOn(12), b = headOn(12);
    expect(b.npcs[0]!.state.pos).toEqual(a.npcs[0]!.state.pos);
  });
});

void ColregJudge;

describe('Kural 18 — yelkenli (D-17)', () => {
  const base = { headingDeg: 0, speed: 8, length: 8 };
  it('makineli tekne, iskelesinden kesişen yelkenliye de yol verir', () => {
    const own: Kin = { ...base, pos: { x: 0, y: 0 } };
    const sail: Kin = { pos: { x: -300, y: -300 }, headingDeg: 90, speed: 3, length: 12, sailing: true };
    expect(classify(own, sail)).toBe('sail_give_way');
    expect(classify(sail, own)).toBe('sail_stand_on');
    expect(mustGiveWay(classify(own, sail))).toBe(true);
    expect(mustGiveWay(classify(sail, own))).toBe(false);
  });
  it('baş başa yelkenliyle karşılaşma da Kural 14 değil Kural 18', () => {
    const own: Kin = { ...base, pos: { x: 0, y: 0 } };
    const sail: Kin = { pos: { x: 0, y: -400 }, headingDeg: 180, speed: 3, length: 12, sailing: true };
    expect(classify(own, sail)).toBe('sail_give_way');
  });
  it('yelkenliye yetişen makineli tekne yine Kural 13 ile yol verir (yetişme önce gelir)', () => {
    const own: Kin = { ...base, pos: { x: 0, y: 0 } };
    const sail: Kin = { pos: { x: 0, y: -100 }, headingDeg: 0, speed: 3, length: 12, sailing: true };
    expect(classify(own, sail)).toBe('overtaking');
  });
});
