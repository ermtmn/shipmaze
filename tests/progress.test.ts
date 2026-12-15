import { describe, expect, it } from 'vitest';
import { createNewSave } from '../src/data/save/save';
import { awardBadges, BADGES, rankFor, saveBadges } from '../src/rules/progress';

describe('Rütbe ve rozetler (D-69)', () => {
  it('rütbe yıldıza göre artar, ilerleme 0..1', () => {
    expect(rankFor(0).rank.key).toBe('deckhand');
    expect(rankFor(10).rank.key).toBe('sailor');
    expect(rankFor(297).rank.key).toBe('master');
    expect(rankFor(297).next).toBeNull();
    expect(rankFor(20).progress).toBeCloseTo(0.5, 5);
  });
  it('kayıttan rozetler türetilir ve bir kez verilir', () => {
    const s = createNewSave('p');
    s.completedLevels = ['a', 'b'];
    s.stars = { a: 3, b: 1 };
    s.endless.bestStreak = 6;
    const ctx = { orderOf: (id: string) => ({ a: 1, b: 55 })[id], playerShipCount: 10 };
    const got = saveBadges(s, ctx);
    expect(got).toEqual(expect.arrayContaining(['first_voyage', 'three_stars', 'night', 'endless_5']));
    expect(got).not.toContain('levels_10');
    expect(awardBadges(s, got).length).toBe(got.length);
    expect(awardBadges(s, got)).toEqual([]);
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
  });
});
