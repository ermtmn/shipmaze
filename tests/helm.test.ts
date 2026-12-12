import { describe, expect, it } from 'vitest';
import { clampWheel, HELM_DEAD_DEG, HELM_FULL_DEG, pointerAngle, rudderFromHelm, unwrapDelta } from '../src/input/helm';

describe('Ekran dümeni (D-02)', () => {
  it('ortada dümen 0', () => {
    expect(rudderFromHelm(0, 35)).toBe(0);
    expect(rudderFromHelm(HELM_DEAD_DEG, 35)).toBe(0);
  });

  it('saat yönünde çevirme → sancak (+), tersi → iskele (−)', () => {
    expect(rudderFromHelm(90, 35)).toBeGreaterThan(0);
    expect(rudderFromHelm(-90, 35)).toBeLessThan(0);
  });

  it('tam çevirme tam dümen, ötesi durdurucuda', () => {
    expect(rudderFromHelm(HELM_FULL_DEG, 35)).toBeCloseTo(35, 9);
    expect(rudderFromHelm(9999, 35)).toBe(35);
    expect(clampWheel(400)).toBe(HELM_FULL_DEG);
    expect(clampWheel(-400)).toBe(-HELM_FULL_DEG);
  });

  it('simetrik ve sürekli (ölü bölge kenarında sıçrama yok)', () => {
    expect(rudderFromHelm(60, 35)).toBeCloseTo(-rudderFromHelm(-60, 35), 9);
    expect(rudderFromHelm(HELM_DEAD_DEG + 0.01, 35)).toBeLessThan(0.01);
  });

  it('parmak 12 → 3 saat yönünde dönünce açı +90', () => {
    expect(pointerAngle(0, -1)).toBeCloseTo(0, 9);
    expect(pointerAngle(1, 0)).toBeCloseTo(90, 9);
    expect(pointerAngle(-1, 0)).toBeCloseTo(-90, 9);
  });

  it('±180 sınırından geçen parmak hareketi doğru açılır (unwrap)', () => {
    expect(unwrapDelta(170, -170)).toBeCloseTo(20, 9);
    expect(unwrapDelta(-170, 170)).toBeCloseTo(-20, 9);
    expect(unwrapDelta(10, 40)).toBeCloseTo(30, 9);
  });

  it('parmak tekerleğin etrafında tam tur atınca toplam açı birikir (durdurucuya kadar)', () => {
    let wheel = 0, last = 0;
    for (let a = 10; a <= 360 + 90; a += 10) {
      const p = ((a + 180) % 360) - 180;
      wheel = clampWheel(wheel + unwrapDelta(last, p));
      last = p;
    }
    expect(wheel).toBe(HELM_FULL_DEG);
  });
});
