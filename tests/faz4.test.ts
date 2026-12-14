import { describe, expect, it } from 'vitest';
import { checkReachability } from '../src/world/reachability';
import { WorldMap } from '../src/world/map';
import type { LevelConfig, MapConfig } from '../src/data/types';
import { ColregJudge, type Kin } from '../src/rules/colreg';
import { loadContent } from '../src/data/content';
import { careerLevel, careerList, reconcileShips } from '../src/data/career';
import { PLAYER_SHIP_IDS } from '../src/data/types';
import { BOAT_UNLOCK_ORDER, turnRadius } from '../src/world/levelgen';

const k = (x: number, y: number, h: number, v: number, L = 10): Kin => ({ pos: { x, y }, headingDeg: h, speed: v, length: L });

/** Baş başa yaklaşma senaryosu: oyuncu kuzeye, hedef güneye; her adımda oyuncu davranışı `act` ile değişir. */
function run(visibility: number, act: (t: number, me: Kin) => void) {
  const j = new ColregJudge();
  const log: { type: string; details: Record<string, unknown> }[] = [];
  const me = k(0, 0, 0, 5), other = k(8, -900, 180, 5);
  for (let t = 0; t < 200; t += 0.5) {
    act(t, me);
    const h = (me.headingDeg * Math.PI) / 180;
    me.pos.x += Math.sin(h) * me.speed * 0.5;
    me.pos.y -= Math.cos(h) * me.speed * 0.5;
    other.pos.y += other.speed * 0.5;
    j.update(t, me, [{ id: 'npc', kin: other }], (type, details) => log.push({ type, details }), visibility);
  }
  j.finish((type, details) => log.push({ type, details }));
  return { rec: j.records[0]!, log };
}

describe('Faz 4 — Kural 19 kısıtlı görüş', () => {
  it('sisde görünmeyen gemi: karşılaşma Kural 19 olarak sınıflanır', () => {
    const { rec } = run(300, () => undefined);
    expect(rec.type).toBe('restricted_visibility');
    expect(rec.rule).toBe(19);
  });
  it('yavaşlayan ve iskeleye dönmeyen oyuncu uyumlu', () => {
    const { rec } = run(300, (t, me) => { if (t > 20) me.speed = 1.5; if (t > 25 && t < 40) me.headingDeg = Math.min(30, me.headingDeg + 2); });
    expect(rec.outcome).toBe('compliant');
  });
  it('sisde iskeleye dönen oyuncu ihlal — gerekçe kayıtlı', () => {
    const { rec, log } = run(300, (t, me) => { if (t > 20 && t < 40) me.headingDeg = (me.headingDeg - 2 + 360) % 360; });
    expect(rec.outcome).toBe('violation');
    expect(rec.reasonKey).toBe('colreg.bad.restricted_port');
    expect(log.some((e) => e.type === 'colreg_violation' && e.details.rule === 19)).toBe(true);
  });
  it('açık havada aynı karşılaşma Kural 14', () => {
    const { rec } = run(10000, () => undefined);
    expect(rec.type).toBe('head_on');
  });
});

describe('Faz 4 — 6 gemi', () => {
  const c = loadContent();
  it('7 trafik gemisi (yelkenli dahil) + 10 oyuncu teknesi tanımlı ve şemaya uyuyor (D-16)', () => {
    expect(c.ships.filter((s) => s.role === 'traffic').map((s) => s.id).sort()).toEqual(['cargo', 'container', 'ferry', 'fishing', 'motorboat', 'sailboat', 'tanker']);
    expect(c.ships.filter((s) => s.role === 'player').map((s) => s.id).sort()).toEqual([...PLAYER_SHIP_IDS].sort());
    expect(c.errors).toEqual([]);
  });
  const career = careerList(c);
  it('oyuncu tekneleri 18–31 knot arası (D-50, D-53, D-57), büyük tekne küçükten yavaş; açılış bölümleri JSON ile üreticide aynı (D-16)', () => {
    const KN = 0.5144;
    for (const s of c.ships.filter((x) => x.role === 'player')) {
      const kn = s.movement.maxSpeed / KN;
      expect(kn, s.id).toBeGreaterThanOrEqual(17.95);
      expect(kn, s.id).toBeLessThanOrEqual(31.05);
      if (s.dimensions.length >= 17) expect(kn, s.id).toBeLessThanOrEqual(22);
    }
    const byId = Object.fromEntries(c.ships.map((s) => [s.id, s]));
    for (const [id, order] of BOAT_UNLOCK_ORDER) {
      const rule = byId[id]!.unlockRule;
      if (order === 0) expect(rule.type).toBe('default');
      else {
        const lvl = career.find((l) => l.order === order)!;
        expect(rule, id).toEqual({ type: 'level', levelId: lvl.id });
      }
    }
  });
  it('her bölümün teknesi o bölümde açılmış bir oyuncu teknesi', () => {
    const unlockAt = Object.fromEntries(BOAT_UNLOCK_ORDER);
    for (const l of career) {
      expect(PLAYER_SHIP_IDS, `${l.order}`).toContain(l.shipId);
      expect(unlockAt[l.shipId]!, `${l.order} ${l.shipId}`).toBeLessThan(l.order);
    }
    // her tekne en az bir bölümde kullanılır
    for (const id of PLAYER_SHIP_IDS) expect(career.some((l) => l.shipId === id), id).toBe(true);
  });
  it('büyük gemiler daha geniş döner ve daha uzun durur (şartname §4)', () => {
    const by = Object.fromEntries(c.ships.map((s) => [s.id, s]));
    const stop = (id: string) => by[id]!.movement.maxSpeed ** 2 / (2 * by[id]!.movement.deceleration);
    expect(turnRadius(by.tanker!)).toBeGreaterThan(turnRadius(by.cargo!));
    expect(turnRadius(by.cargo!)).toBeGreaterThan(turnRadius(by.ferry!));
    expect(stop('tanker')).toBeGreaterThan(stop('ferry'));
    expect(by.container!.resistance.windArea).toBeGreaterThanOrEqual(Math.max(...c.ships.map((s) => s.resistance.windArea)));
  });
});

describe('Faz 4 — gece ve sis bölümleri müfredatta', () => {
  const c = loadContent();
  it('51–70 arası gece/alacakaranlık; sisli bölümler var', () => {
    const tods = Array.from({ length: 20 }, (_, i) => careerLevel(51 + i, c).level.timeOfDay);
    expect(tods.every((x) => x === 'night' || x === 'dusk')).toBe(true);
    const fogs = Array.from({ length: 99 - 30 }, (_, i) => careerLevel(31 + i, c).level.weatherTimeline[0]!.type).filter((x) => x === 'fog');
    expect(fogs.length).toBeGreaterThan(5);
  }, 120_000);
});

describe('Eski kayıtların tekneleri (D-16)', () => {
  const c = loadContent();
  it('tamamlanan bölümlere göre açılması gereken yeni tekneler eklenir, eski liste korunur', () => {
    const got = reconcileShips(c.ships, ['proto_001', 'proto_002', 'proto_003', 'proto_004', 'career_009'], ['motorboat']);
    expect(got).toEqual(expect.arrayContaining(['motorboat', 'rib', 'center_console', 'cabin_cruiser']));
    expect(got).not.toContain('pilot_boat');
    expect(reconcileShips(c.ships, [], ['bowrider'])).toEqual(['bowrider']);
  });
});

describe('Rota bulucu küçük engelleri kaçırmaz (A-45)', () => {
  it('küçük teknenin rotası tam önündeki 5 m kayadan ve şamandıradan güvenli mesafede geçer', () => {
    const c = loadContent();
    const boat = c.ships.find((s) => s.id === 'rib')!;
    const oct = (cx: number, cy: number, r: number) => Array.from({ length: 8 }, (_, i) => [Math.round(cx + Math.cos((i / 8) * Math.PI * 2) * r), Math.round(cy + Math.sin((i / 8) * Math.PI * 2) * r)] as [number, number]);
    const map = { id: 'm', size: { w: 200, h: 400 }, waterDepth: 8, areas: [{ kind: 'rock', points: oct(100, 200, 5) }], buoys: [{ x: 100, y: 120, type: 'isolated_danger' }], currents: [] } as unknown as MapConfig;
    const level = { id: 'x', spawn: { x: 100, y: 370, headingDeg: 0, engineOrder: 'stop' }, goal: { type: 'reach_zone', zone: { x: 100, y: 30, radius: 15 } } } as unknown as LevelConfig;
    const world = new WorldMap(map);
    for (const clr of [0, 4, 14]) {
      const r = checkReachability(level, world, boat, clr);
      expect(r.reachable, `pay ${clr}`).toBe(true);
      const hull = boat.dimensions.beam / 2;
      const minRock = Math.min(...r.path.map(([x, y]) => Math.hypot(x - 100, y - 200)));
      const minBuoy = Math.min(...r.path.map(([x, y]) => Math.hypot(x - 100, y - 120)));
      expect(minRock, `pay ${clr}`).toBeGreaterThan(5 + hull);
      expect(minBuoy, `pay ${clr}`).toBeGreaterThan(1.2 + hull);
    }
  });
});
