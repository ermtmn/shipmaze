import { describe, expect, it } from 'vitest';
import { shadowCenter } from '../src/ui/scene3d';
import { QUALITY } from '../src/ui/quality';

/** D-105: tekne ilerlerken güvertedeki gölge yanıp sönmesin. */
describe('gölge ızgarası tekneye kilitli', () => {
  it('kamera tekneyi gecikmeli izlese de merkezin tekneye uzaklığı ışık düzleminde tam piksel katıdır', () => {
    const texel = 0.26, h = Math.hypot(0.35, 0.84), rise = 0.42 / Math.hypot(h, 0.42);
    for (let i = 0; i < 200; i++) {
      const bx = 100 + i * 0.07, bz = 900 - i * 0.21, tx = bx + 9 * Math.sin(i / 17), tz = bz - 14 - 3 * Math.cos(i / 11);
      const c = shadowCenter(bx, bz, tx, tz, texel);
      const a = (((c.x - bx) * 0.35 - (c.z - bz) * 0.84) / h) * rise / texel, s = ((c.x - bx) * 0.84 + (c.z - bz) * 0.35) / h / texel;
      expect(Math.abs(a - Math.round(a))).toBeLessThan(1e-6);
      expect(Math.abs(s - Math.round(s))).toBeLessThan(1e-6);
      expect(Math.hypot(c.x - tx, c.z - tz)).toBeLessThan(texel * 2);
    }
  });
  it('düşük kalitede de gölge seyrek yenilenmez, görüntü çok bulanıklaşmaz', () => {
    for (const q of QUALITY) {
      expect(q).not.toHaveProperty('shadowEvery');
      expect(q.pixelRatio).toBeGreaterThanOrEqual(1.3);
    }
  });
});
