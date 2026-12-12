import { describe, expect, it } from 'vitest';
import { loadContent } from '../src/data/content';
import { CAREER_COUNT, careerLevel, careerList, catalogOf } from '../src/data/career';
import { validateLevel, validateMap } from '../src/data/validate';
import { buildGenerated, HANDMADE_COUNT, shipForOrder } from '../src/world/levelgen';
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
      const lv = validateLevel(b.level), mp = validateMap(b.map);
      if (!lv.ok) bad.push(`${n} level şeması: ${lv.errors.join(', ')}`);
      if (!mp.ok) bad.push(`${n} map şeması: ${mp.errors.join(', ')}`);
      if (b.level.timeTarget.goldSec > b.level.timeTarget.parSec) bad.push(`${n}: altın > hedef`);
    }
    expect(bad).toEqual([]);
  }, 180_000);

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
