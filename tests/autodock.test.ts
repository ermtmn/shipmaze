import { describe, expect, it } from 'vitest';
import { AUTO_DOCK_MAX_S, autoDockStart, autoDockStep } from '../src/rules/autodock';

const run = (p: ReturnType<typeof autoDockStart>, g: Parameters<typeof autoDockStep>[1]) => {
  let s = p;
  for (let i = 0; i < 60 * 10 && !s.done; i++) s = autoDockStep(s, g, 1 / 60);
  return s;
};

describe('otomatik yanaşma (D-88)', () => {
  it('hedef dairesine girişten merkeze süzülür ve durur, süre sınırını aşmaz', () => {
    const g = { zone: { x: 0, y: 0, radius: 12 }, type: 'reach' };
    const s = run(autoDockStart({ x: 0, y: 11 }, 0, 4), g); // güneyden kuzeye (baş 0°) giriyor
    expect(s.done).toBe(true);
    expect(s.t).toBeLessThanOrEqual(AUTO_DOCK_MAX_S + 1 / 60 + 1e-9);
    expect(Math.hypot(s.pos.x, s.pos.y)).toBeLessThan(4);
    expect(s.u).toBe(0);
  });

  it('yanaşma hedefinde başı iskele yönüne çevirir', () => {
    const g = { zone: { x: 0, y: 0, radius: 15 }, type: 'dock', headingDeg: 90 };
    const s = run(autoDockStart({ x: -3, y: 4 }, 60, 2), g);
    expect(Math.abs(((s.headingDeg - 90 + 540) % 360) - 180)).toBeLessThan(15);
  });

  it('hız hiçbir zaman başlangıç hızını aşmaz', () => {
    const g = { zone: { x: 0, y: 0, radius: 10 }, type: 'reach' };
    let s = autoDockStart({ x: 0, y: 9 }, 0, 1.5);
    for (let i = 0; i < 200 && !s.done; i++) { s = autoDockStep(s, g, 1 / 60); expect(s.u).toBeLessThanOrEqual(1.5 + 1e-9); }
  });
});
