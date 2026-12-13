import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MarineLife } from '../src/ui/marine3d';
import { WorldMap } from '../src/world/map';
import type { MapConfig } from '../src/data/types';

describe('Deniz canlıları teknenin içinden geçmez', () => {
  const world = new WorldMap({ id: 'm', size: { w: 1000, h: 1000 }, waterDepth: 30, areas: [], buoys: [], currents: [] } as unknown as MapConfig);
  const ship = { x: 500, z: 500, len: 12.5, beam: 3.8 };
  /** Gövde ekseni (kuzeye bakan) kapsülüne uzaklık. */
  const distToHull = (p: THREE.Vector3) => Math.hypot(p.x - ship.x, Math.max(0, Math.abs(p.z - ship.z) - ship.len / 2));

  it('rotası tam tekneden geçen yunus sürüsü gövdenin dışından geçer', () => {
    const ml = new MarineLife(new THREE.Scene(), world, 7);
    const priv = ml as unknown as { cur: unknown; nextAt: number; dolphins: THREE.Group[] };
    priv.nextAt = 1e9;
    // sürü teknenin tam üstünden, baştan kıça doğru geçsin
    priv.cur = { kind: 'dolphins', t0: 0, dur: 18, x: ship.x, z: ship.z, dir: Math.PI, members: [0, 1, 2, 3].map((i) => ({ off: i * 2 - 3, side: i - 1.5, phase: i * 0.7, period: 2.6 })) };
    let seen = 0;
    for (let t = 0; t < 18; t += 1 / 30) {
      ml.update(t, 1 / 30, ship.x, ship.z, 0, 0.3, 0, 0, ship.len, ship.beam);
      for (const d of priv.dolphins) if (d.visible) { seen++; expect(distToHull(d.position)).toBeGreaterThanOrEqual(ship.beam / 2 + 2.4); }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('balina da teknenin altından/içinden geçmez', () => {
    const ml = new MarineLife(new THREE.Scene(), world, 9);
    const priv = ml as unknown as { cur: unknown; nextAt: number; whale: { group: THREE.Group } };
    priv.nextAt = 1e9;
    priv.cur = { kind: 'whale', t0: 0, dur: 26, x: ship.x, z: ship.z, dir: Math.PI / 2, members: [{ off: 0, side: 0, phase: 0, period: 3 }] };
    for (let t = 0; t < 23; t += 1 / 30) {
      ml.update(t, 1 / 30, ship.x, ship.z, 0, 0.3, 0, 0, ship.len, ship.beam);
      if (priv.whale.group.visible) expect(distToHull(priv.whale.group.position)).toBeGreaterThan(ship.beam / 2 + 6);
    }
  });
});
