import { describe, expect, it } from 'vitest';
import { createNewSave } from '../src/data/save/save';
import { RANKS } from '../src/rules/progress';
import { activeLivery, LIVERIES, nextStreakReward, openLiveries, rankLivery } from '../src/rules/livery';
import { addDays, completeDaily, currentStreak } from '../src/rules/streak';
import { reminderTimes } from '../src/services/reminders';
import { t } from '../src/ui/i18n';

const empty = createNewSave('p').daily;

describe('günlük seri (D-95)', () => {
  it('art arda günler uzatır, aynı gün tekrar sayılmaz', () => {
    let d = completeDaily(empty, '2026-12-30');
    d = completeDaily(d, '2026-12-31');
    d = completeDaily(d, '2026-12-31');
    d = completeDaily(d, '2027-01-01');
    expect(d.streak).toBe(3);
    expect(currentStreak(d, '2027-01-02')).toBe(3);
  });
  it('gün atlanınca sıfırlanır, en uzun seri kalır', () => {
    let d = completeDaily(completeDaily(empty, '2026-03-28'), '2026-03-29');
    expect(currentStreak(d, '2026-03-31')).toBe(0);
    d = completeDaily(d, '2026-03-31');
    expect([d.streak, d.bestStreak]).toEqual([1, 2]);
  });
  it('saati geri almak seriyi değiştirmez', () => {
    const d = completeDaily(empty, '2026-12-30');
    expect(completeDaily(d, '2026-12-29')).toEqual(d);
  });
  it('gün hesabı yıl ve ay sonunda doğru', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });
});

describe('tekne boyaları (D-95)', () => {
  it('yeni oyuncuda yalnız klasik açık', () => {
    expect(openLiveries(createNewSave('p'))).toEqual(['classic']);
  });
  it('ilk rütbe dışında her rütbenin bir boyası var', () => {
    RANKS.forEach((_, i) => expect(!!rankLivery(i)).toBe(i > 0));
  });
  it('yıldız ve seri boyayı açar; seri bozulsa da boya kalır', () => {
    const s = createNewSave('p');
    s.stars = Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`l${i}`, 3 as const]));
    s.daily = { ...s.daily, streak: 1, bestStreak: 7 };
    expect(openLiveries(s)).toEqual(['classic', 'sky', 'coral', 'turquoise']);
    expect(nextStreakReward(s)?.days).toBe(14);
  });
  it('kilitli ya da bilinmeyen boya seçiliyse klasik kullanılır', () => {
    const s = createNewSave('p');
    s.cosmetics = { paint: 'gold' };
    expect(activeLivery(s).id).toBe('classic');
    s.cosmetics = { paint: 'yok' };
    expect(activeLivery(s).id).toBe('classic');
  });
  it('her boyanın adı var', () => {
    // İngilizce sözlükte eksik anahtar derlemede yakalanır; burada Türkçe karşılığa bakılır
    for (const x of LIVERIES) expect(t(`paint.${x.id}`)).not.toBe(`paint.${x.id}`);
  });
});

describe('hatırlatma saatleri (D-96)', () => {
  it('bugün 19.00 öncesi: bugün dahil 7 gün', () => {
    const r = reminderTimes(new Date(2026, 11, 23, 12, 0), false);
    expect(r).toHaveLength(7);
    expect(r[0]!.getDate()).toBe(23);
    expect(r[0]!.getHours()).toBe(19);
  });
  it('bugünün görevi bittiyse ya da saat geçtiyse yarından başlar', () => {
    expect(reminderTimes(new Date(2026, 11, 23, 12, 0), true)[0]!.getDate()).toBe(24);
    expect(reminderTimes(new Date(2026, 11, 23, 20, 0), false)[0]!.getDate()).toBe(24);
  });
});
