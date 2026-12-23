import { describe, expect, it } from 'vitest';
import { loadContent } from '../src/data/content';
import { careerLevel } from '../src/data/career';
import { JETTY_MAX_DEPTH, planShore } from '../src/ui/shore3d';
import { WorldMap } from '../src/world/map';
import { buildHeightField } from '../src/world/terrain';

/** D-98: kıyı süsleri yalnız görüntüdür; oyuncunun yüzebileceği suya taşarsa "içinden geçilen iskele" olur. */
describe('kıyı ayrıntıları', () => {
  const content = loadContent();
  const minDraft = Math.min(...content.ships.filter((s) => s.role === 'player').map((s) => s.draft));
  for (const order of [1, 12, 40, 75]) {
    it(`bölüm ${order}: iskele, kayık ve evler yüzülebilir suda değil`, () => {
      const world = new WorldMap(careerLevel(order, content).map);
      const f = buildHeightField(world);
      const p = planShore(f, order * 7919);
      expect(p.houses.length).toBeGreaterThan(0);
      for (const h of p.houses) expect(world.hardHit(h.x, h.z) !== null || world.depthAt(h.x, h.z) < 0.3 || h.x < 0 || h.z < 0 || h.x > world.width || h.z > world.height).toBe(true);
      const wet = [...p.jetties.map((j) => ({ x: j.x + Math.sin(j.rot) * j.len, z: j.z + Math.cos(j.rot) * j.len })), ...p.boats];
      for (const w of wet) if (w.x > 0 && w.z > 0 && w.x < world.width && w.z < world.height) expect(world.depthAt(w.x, w.z)).toBeLessThan(Math.max(minDraft + 0.3, JETTY_MAX_DEPTH + 0.35));
      expect(planShore(f, order * 7919)).toEqual(p);
    });
  }
});
