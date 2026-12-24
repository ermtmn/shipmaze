import { describe, expect, it } from 'vitest';
import { loadContent } from '../src/data/content';
import { CAREER_COUNT, careerLevel, careerList, catalogOf } from '../src/data/career';
import { validateLevel, validateMap } from '../src/data/validate';
import { bigShipRoom, buildCustom, buildGenerated, careerFullSec, careerSubSeed, HANDMADE_COUNT, shipForOrder } from '../src/world/levelgen';
import { autopilotRun } from './helpers/autopilot';

const content = loadContent();
const catalog = catalogOf(content);

describe('Kariyer — 99 bölüm (D-07)', () => {
  it('liste 1..99 sıralı, kimlikler benzersiz', () => {
    const list = careerList(content);
    expect(list).toHaveLength(CAREER_COUNT);
    expect(list.map((m) => m.order)).toEqual(Array.from({ length: 99 }, (_, i) => i + 1));
    expect(new Set(list.map((m) => m.id)).size).toBe(99);
  });

  it('gemiler açıldıkları bölümden sonra kullanılır', () => {
    const unlockAt: Record<string, number> = {};
    for (const s of content.ships) if (s.unlockRule.type === 'level') unlockAt[s.id] = careerList(content).find((m) => m.id === (s.unlockRule as { levelId: string }).levelId)!.order;
    for (let n = 1; n <= CAREER_COUNT; n++) {
      const sid = n <= HANDMADE_COUNT ? careerList(content)[n - 1]!.shipId : shipForOrder(n);
      if (unlockAt[sid] !== undefined) expect(n, `${n}: ${sid}`).toBeGreaterThan(unlockAt[sid]!);
    }
  });

  it('üretilen 93 bölümün tamamı şemaya uyar ve doğrulayıcıdan geçer (geçilebilir rota, trafik rotaları)', () => {
    const bad: string[] = [];
    for (let n = HANDMADE_COUNT + 1; n <= CAREER_COUNT; n++) {
      const b = buildGenerated(n, catalog);
      if (b.errors.length) bad.push(`${n}: ${b.errors.join(', ')}`);
      if (careerSubSeed(n) !== b.attempts - 1) bad.push(`SUB_SEED ${n}: ${b.attempts - 1} olmalı`);
      const lv = validateLevel(b.level), mp = validateMap(b.map);
      if (!lv.ok) bad.push(`${n} level şeması: ${lv.errors.join(', ')}`);
      if (!mp.ok) bad.push(`${n} map şeması: ${mp.errors.join(', ')}`);
      if (b.level.timeTarget.goldSec > b.level.timeTarget.parSec) bad.push(`${n}: altın > hedef`);
    }
    expect(bad).toEqual([]);
  }, 180_000);

  it('31. bölümden sonra yalnız 12 m üstü teknelerde kanal genişler (D-103)', () => {
    expect(bigShipRoom(30, 28)).toBe(1);
    expect(bigShipRoom(60, 12)).toBe(1);
    expect(bigShipRoom(31, 12.5)).toBeGreaterThanOrEqual(1.3);
    expect(bigShipRoom(97, 28)).toBeGreaterThan(bigShipRoom(97, 16));
  });

  it('süreler onaylı aralıkta ve kesintisiz artar; gemiler konumla başlar (D-107)', () => {
    for (const [n, sec] of [[7, 120], [20, 150], [30, 180], [50, 240], [90, 300], [99, 360]] as const) expect(careerFullSec(n)).toBeCloseTo(sec, 5);
    for (let n = 8; n <= 99; n++) expect(careerFullSec(n)).toBeGreaterThan(careerFullSec(n - 1));
    for (const n of [7, 25, 60, 99]) {
      const { level, map } = careerLevel(n, content);
      const s = catalog[level.shipIds[0]!]!;
      // düz çizgide tam yol süresi hedefin altına inmez, kıvrımla birlikte %15'ten fazla aşmaz
      const straight = (level.spawn.y - level.goal.zone.y) / (s.movement.maxSpeed * s.movement.engineOrderRatios.full);
      expect(straight).toBeGreaterThan(careerFullSec(n) * 0.85);
      expect(straight).toBeLessThan(careerFullSec(n) * 1.15);
      expect(level.traffic!.length).toBeGreaterThanOrEqual(2);
      for (const tr of level.traffic!) { expect(tr.triggerY).toBeGreaterThan(0); expect(tr.triggerY).toBeLessThanOrEqual(map.size.h); }
      expect(level.timeTarget.failAfterSec!).toBeLessThan(20 * 60);
    }
  });

  it('üretim deterministik', () => {
    const a = buildGenerated(42, catalog), b = buildGenerated(42, catalog);
    expect(JSON.stringify(a.level)).toBe(JSON.stringify(b.level));
    expect(JSON.stringify(a.map)).toBe(JSON.stringify(b.map));
  });

  it.each([7, 12, 23, 37])('örnek bölüm %i gerçek fizikle otopilotla bitirilir', (n) => {
    const { level, map } = careerLevel(n, content);
    const ship = catalog[level.shipIds[0]!]!;
    const m = autopilotRun(level, map, ship, { maxSec: level.timeTarget.failAfterSec ?? 900 });
    const fail = m.events.find((e) => e.type === 'level_failed');
    expect(fail?.details, `bölüm ${n}: ${JSON.stringify(fail)}`).toBeUndefined();
    expect(m.status).toBe('success');
  }, 120_000);
});

describe('Sonsuz Deniz ve Günlük Görev üretimi (şartname §7)', () => {
  it('rastgele tohumlarla her zorlukta geçerli etap üretilir', () => {
    const bad: string[] = [];
    let seed = 12345;
    for (let leg = 1; leg <= 14; leg++) {
      for (const shipId of ['motorboat', 'fishing', 'ferry', 'cargo', 'container', 'tanker'] as const) {
        seed = (seed * 1103515245 + 12345) >>> 0;
        const b = buildCustom({ id: `endless_${seed}`, title: { tr: 'x', en: 'x' }, seed, difficulty: 10 + (leg - 1) * 7, shipId }, catalog);
        if (b.errors.length) bad.push(`etap ${leg} ${shipId}: ${b.errors.join(', ')}`);
        const v = validateLevel(b.level);
        if (!v.ok) bad.push(`etap ${leg} ${shipId} şema: ${v.errors.join(', ')}`);
      }
    }
    expect(bad).toEqual([]);
  }, 300_000);

  it('günlük görev (slalom, D-42): oyuncu teknelerinin hepsinde geçerli ve kariyerden daha engelli', () => {
    const bad: string[] = [];
    let seed = 777;
    const players = Object.values(catalog).filter((s) => s!.role === 'player').map((s) => s!.id);
    for (let k = 0; k < 20; k++) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      const shipId = players[k % players.length]!;
      const p = { id: `daily_${k}`, title: { tr: 'g', en: 'd' }, seed, difficulty: 35 + (seed % 55), shipId };
      const d = buildCustom({ ...p, slalom: true }, catalog);
      if (d.errors.length) bad.push(`${shipId}: ${d.errors.join(', ')}`);
      const obs = (b: typeof d) => b.map.areas.filter((a) => a.kind === 'rock' || a.kind === 'shoal').length;
      if (obs(d) < 7) bad.push(`${shipId}: engel az (${obs(d)})`);
      if (obs(d) <= obs(buildCustom(p, catalog))) bad.push(`${shipId}: slalom kariyerden engelli değil`);
    }
    expect(bad).toEqual([]);
  }, 300_000);

  it('aynı tohum aynı görevi verir (günlük görev herkes için aynı)', () => {
    const p = { id: 'daily_20261212', title: { tr: 'g', en: 'd' }, seed: 987654321, difficulty: 44, shipId: 'ferry' as const };
    expect(JSON.stringify(buildCustom(p, catalog))).toBe(JSON.stringify(buildCustom(p, catalog)));
  });
});
