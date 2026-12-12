import { describe, expect, it } from 'vitest';
import { FIXED_DT } from '../src/core/loop';
import { CALM, createShipState, orderRatio, stepShip } from '../src/ships/physics';
import type { EngineOrder, ShipConfig } from '../src/data/types';
import motorboat from '../src/data/ships/motorboat.json';
import ferry from '../src/data/ships/ferry.json';

const run = (cfg: ShipConfig, plan: [EngineOrder, number, number][]) => {
  const s = createShipState(cfg, { x: 0, y: 0 }, 0);
  for (const [order, rudder, sec] of plan) for (let i = 0; i < sec / FIXED_DT; i++) stepShip(s, cfg, { order, rudderTargetDeg: rudder }, CALM, FIXED_DT);
  return s;
};

describe('Geri yol (ASTERN, tornistan)', () => {
  for (const cfg of [motorboat as unknown as ShipConfig, ferry as unknown as ShipConfig]) {
    it(`${cfg.id}: geri kademeler ters yönde ve ileriden zayıf`, () => {
      expect(orderRatio(cfg, 'astern_full')).toBeLessThan(0);
      expect(Math.abs(orderRatio(cfg, 'astern_full'))).toBeLessThan(orderRatio(cfg, 'full'));
      expect(orderRatio(cfg, 'astern_half')).toBeGreaterThan(orderRatio(cfg, 'astern_full'));
    });

    it(`${cfg.id}: durgun haldeyken ASTERN gemiyi geriye götürür`, () => {
      const s = run(cfg, [['astern_half', 0, 40]]);
      expect(s.u).toBeLessThan(-0.3);
      expect(s.pos.y).toBeGreaterThan(5); // kuzeye bakarken geri = güneye (+y)
    });

    it(`${cfg.id}: tam ileriden ASTERN FULL, STOP'tan daha kısa mesafede durdurur`, () => {
      const cruise: [EngineOrder, number, number] = ['full', 0, 120];
      const stopDist = (o: EngineOrder) => {
        const s = createShipState(cfg, { x: 0, y: 0 }, 0);
        for (let i = 0; i < cruise[2] / FIXED_DT; i++) stepShip(s, cfg, { order: 'full', rudderTargetDeg: 0 }, CALM, FIXED_DT);
        const y0 = s.pos.y;
        let n = 0;
        while (s.u > 0.05 && n++ < 60 * 600) stepShip(s, cfg, { order: o, rudderTargetDeg: 0 }, CALM, FIXED_DT);
        return y0 - s.pos.y;
      };
      const dStop = stopDist('stop'), dAstern = stopDist('astern_full');
      expect(dAstern).toBeLessThan(dStop * 0.75);
    });

    it(`${cfg.id}: geri giderken sancak dümen kıçı sancağa, başı iskeleye çevirir (ters etki)`, () => {
      const s = run(cfg, [['astern_half', 0, 30], ['astern_half', 35, 20]]);
      expect(s.u).toBeLessThan(0);
      expect(s.headingDeg).toBeGreaterThan(180); // baş iskeleye (sola) döndü
    });
  }
});
