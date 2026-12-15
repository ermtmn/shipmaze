import { describe, expect, it } from 'vitest';

// main.ts tarayıcıya bağlı; formül burada aynısıyla sınanır (D-68)
const uiScale = (w: number, h: number): number => Math.round(Math.min(1.7, Math.max(1, Math.min(w / 430, h / 900))) * 100) / 100;

describe('Tablet arayüz ölçeği (D-68)', () => {
  it('telefonlarda 1, iPad\'lerde büyür, en çok 1,7', () => {
    expect(uiScale(393, 852)).toBe(1);
    expect(uiScale(440, 956)).toBe(1.02);
    expect(uiScale(744, 1133)).toBe(1.26);
    expect(uiScale(1032, 1376)).toBe(1.53);
    expect(uiScale(2000, 3000)).toBe(1.7);
  });
});
