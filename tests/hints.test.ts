import { describe, expect, it } from 'vitest';
import bowrider from '../src/data/ships/bowrider.json';
import centerConsole from '../src/data/ships/center_console.json';
import rib from '../src/data/ships/rib.json';
import type { ShipConfig } from '../src/data/types';
import { CALM, createShipState, stepShip } from '../src/ships/physics';
import { t } from '../src/ui/i18n';

/** İpuçlarındaki sayılar gemi verisiyle tutmalı (D-92): hız ayarı değişince metin eskiyip oyuncuyu yanıltmasın. */
function measure(cfg: ShipConfig): { knots: number; stopM: number } {
  const s = createShipState(cfg, { x: 0, y: 0 }, 0);
  for (let i = 0; i < 3600; i++) stepShip(s, cfg, { order: 'full', rudderTargetDeg: 0 }, CALM, 1 / 60);
  const y = s.pos.y, knots = s.u * 1.944;
  for (let i = 0; i < 3600 && s.u > 0.3; i++) stepShip(s, cfg, { order: 'stop', rudderTargetDeg: 0 }, CALM, 1 / 60);
  return { knots, stopM: Math.abs(s.pos.y - y) };
}
const num = (text: string, re: RegExp) => Number(re.exec(text)?.[1]);

describe('ipucu sayıları gemi verisiyle uyumlu', () => {
  it('şişme bot hızı', () => {
    expect(Math.abs(num(t('hint.rib_wind'), /(\d+) knot/) - measure(rib as unknown as ShipConfig).knots)).toBeLessThan(1.5);
  });
  it('açık konsol hızı ve durma mesafesi', () => {
    const m = measure(centerConsole as unknown as ShipConfig);
    expect(Math.abs(num(t('hint.cc_speed'), /(\d+) knot/) - m.knots)).toBeLessThan(1.5);
    expect(Math.abs(num(t('hint.cc_speed'), /~(\d+) m/) - m.stopM)).toBeLessThan(5);
  });
  it('genel durma mesafesi', () => {
    expect(Math.abs(num(t('hint.stopping_distance'), /(\d+) m/) - measure(bowrider as unknown as ShipConfig).stopM)).toBeLessThan(5);
  });
});
