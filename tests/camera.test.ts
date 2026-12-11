import { describe, expect, it } from 'vitest';
import { Camera, chooseCamera, FOLLOW_SHIP_PX, FULL_MIN_SHIP_PX } from '../src/ui/camera';

const phone = { width: 360, height: 740, insetTop: 96, insetBottom: 120 };
const narrow = { width: 320, height: 568, insetTop: 96, insetBottom: 120 };

describe('Hibrit kamera', () => {
  it('küçük harita (koy) tam görünümde', () => {
    const c = chooseCamera(160, 280, 8, phone);
    expect(c.mode).toBe('full');
    expect(c.ppm * 8).toBeGreaterThanOrEqual(FULL_MIN_SHIP_PX);
  });

  it('büyük harita takip modunda, gemi okunur boyutta', () => {
    const c = chooseCamera(700, 1100, 8, phone);
    expect(c.mode).toBe('follow');
    expect(c.ppm * 8).toBeCloseTo(FOLLOW_SHIP_PX, 6);
  });

  it('320 px dar ekranda da koy oynanabilir boyutta', () => {
    const c = chooseCamera(160, 280, 8, narrow);
    expect(c.ppm * 8).toBeGreaterThanOrEqual(FULL_MIN_SHIP_PX * 0.7);
  });

  it('takipte kamera harita dışını göstermez', () => {
    const cam = new Camera();
    cam.configure(700, 1100, 8, phone, { x: 2, y: 2 });
    for (let i = 0; i < 300; i++) cam.update({ x: 2, y: 2 }, 315, 10, 1 / 60);
    const tl = cam.worldToScreen({ x: 0, y: 0 });
    expect(tl.x).toBeLessThanOrEqual(0.001);
    expect(tl.y).toBeLessThanOrEqual(0.001);
  });

  it('takipte gemi ekran merkezine yakın kalır', () => {
    const cam = new Camera();
    cam.configure(700, 1100, 8, phone, { x: 350, y: 600 });
    for (let i = 0; i < 300; i++) cam.update({ x: 350, y: 600 }, 0, 0, 1 / 60);
    const s = cam.worldToScreen({ x: 350, y: 600 });
    expect(Math.abs(s.x - cam.screenCenter.x)).toBeLessThan(1);
    expect(Math.abs(s.y - cam.screenCenter.y)).toBeLessThan(1);
  });
});
