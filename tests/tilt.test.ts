import { describe, expect, it } from 'vitest';
import { applyDeadZone, MAX_TILT_DEG, rollFromOrientation, rudderTargetFromTilt, TiltFilter } from '../src/input/tilt';

const settings = { neutralDeg: 0, sensitivity: 1.5, deadZoneDeg: 2 };

describe('T02 — eğim yönü ve kalibrasyon', () => {
  it('düz tutuşta (gamma 0) eğim 0', () => {
    expect(rollFromOrientation(40, 0)).toBeCloseTo(0, 9);
  });

  it('sağa eğim (gamma +) → pozitif → sancak dümen', () => {
    const tilt = rollFromOrientation(40, 20);
    expect(tilt).toBeGreaterThan(0);
    expect(rudderTargetFromTilt(tilt, settings, 35)).toBeGreaterThan(0);
  });

  it('sola eğim (gamma −) → negatif → iskele dümen', () => {
    const tilt = rollFromOrientation(40, -20);
    expect(rudderTargetFromTilt(tilt, settings, 35)).toBeLessThan(0);
  });

  it('masaya düz konmuş telefonda (beta 0) eğim = gamma', () => {
    expect(rollFromOrientation(0, 15)).toBeCloseTo(15, 6);
  });

  it('telefon dike yaklaşsa da işaret korunur ve patlamaz', () => {
    for (const beta of [60, 80, 89, 90]) {
      const r = rollFromOrientation(beta, 30);
      expect(Number.isFinite(r)).toBe(true);
      expect(r).toBeGreaterThanOrEqual(0);
    }
  });

  it('ters dik ekranda (180°) yön çevrilir — ters kontrol hatası önlenir', () => {
    expect(rollFromOrientation(40, 20, 180)).toBeLessThan(0);
  });

  it('nötr açıda dümen 0 (kalibrasyon)', () => {
    const neutral = rollFromOrientation(45, 7);
    expect(rudderTargetFromTilt(neutral, { ...settings, neutralDeg: neutral }, 35)).toBe(0);
  });

  it('nötrün sağına/soluna eşit eğim simetrik dümen verir', () => {
    const s = { ...settings, neutralDeg: 5 };
    expect(rudderTargetFromTilt(15, s, 35)).toBeCloseTo(-rudderTargetFromTilt(-5, s, 35), 9);
  });
});

describe('Ölü bölge, hassasiyet ve sınır', () => {
  it('ölü bölge içinde 0', () => {
    expect(applyDeadZone(1.9, 2)).toBe(0);
    expect(applyDeadZone(-2, 2)).toBe(0);
  });

  it('ölü bölge kenarında sıçrama yok (süreklilik)', () => {
    expect(applyDeadZone(2.01, 2)).toBeCloseTo(0.01, 9);
  });

  it('dümen açısı gemi sınırını aşamaz', () => {
    expect(rudderTargetFromTilt(80, settings, 35)).toBe(35);
    expect(rudderTargetFromTilt(-80, settings, 35)).toBe(-35);
  });

  it('aşırı eğim MAX_TILT ile kırpılır', () => {
    expect(rudderTargetFromTilt(200, { ...settings, sensitivity: 0.1 }, 35)).toBeCloseTo((MAX_TILT_DEG - 2) * 0.1, 9);
  });
});

describe('Düşük geçiren filtre', () => {
  it('ani sıçramayı yumuşatır ama hedefe yakınsar', () => {
    const f = new TiltFilter();
    f.update(0, 1 / 60);
    const first = f.update(20, 1 / 60);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(10);
    for (let i = 0; i < 120; i++) f.update(20, 1 / 60);
    expect(f.value!).toBeCloseTo(20, 3);
  });

  it('kare hızından bağımsız: 30 ve 120 Hz aynı sürede aynı değere gelir', () => {
    const a = new TiltFilter();
    const b = new TiltFilter();
    a.update(0, 1 / 30);
    b.update(0, 1 / 120);
    for (let i = 0; i < 3; i++) a.update(10, 1 / 30); // 0.1 s
    for (let i = 0; i < 12; i++) b.update(10, 1 / 120); // 0.1 s
    expect(a.value!).toBeCloseTo(b.value!, 6);
  });
});
