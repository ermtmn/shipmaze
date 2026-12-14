import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { loadContent } from '../src/data/content';
import { buildShipModel } from '../src/ui/ships3d';

describe('Oyuncu tekneleri C&C tarzı modellerle kurulur (D-26)', () => {
  beforeAll(() => {
    // fener halesi dokusu için tarayıcı tuvali yerine boş işlem yapan sahte tuval
    const ctx = new Proxy({}, { get: (_t, k) => (k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => undefined) });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
  });
  const ships = loadContent().ships.filter((s) => s.role === 'player');
  for (const s of ships) {
    it(`${s.id}: gövde, kokpit, dümen, kaptan`, () => {
      const g = buildShipModel(s);
      const names = new Set<string>();
      g.traverse((o) => { if ((o as THREE.Mesh).isMesh) names.add(o.name); });
      // boya bantlı jelkot gövde, ayna kıç ve paslanmaz parçalar var
      for (const k of ['hull', 'hullt', 'steel']) expect(names, `${s.id} ${k}`).toContain(k);
      expect(g.userData.helm).toBeDefined();
      expect(g.userData.wheel).toBeInstanceOf(THREE.Object3D);
      expect(g.userData.captain).toBeInstanceOf(THREE.Object3D);
      expect((g.userData.shell as THREE.Object3D).visible).toBe(false);
      // boyut: boya bantlı gövde, gemi verisindeki boy ve ene uyar (fener haleleri, motorlar ve platform hariç)
      const box = new THREE.Box3();
      g.traverse((o) => { if (o.name === 'hull') box.expandByObject(o); });
      const len = box.max.z - box.min.z, beam = box.max.x - box.min.x;
      expect(len).toBeGreaterThan(s.dimensions.length * 0.97);
      expect(len).toBeLessThan(s.dimensions.length * 1.03);
      expect(beam).toBeGreaterThan(s.dimensions.beam * 0.8);
      expect(beam).toBeLessThan(s.dimensions.beam * 1.02);
    });
  }
});
