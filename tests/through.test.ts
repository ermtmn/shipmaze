import { expect, it } from 'vitest';
import { loadContent } from '../src/data/content';
import { careerLevel, catalogOf } from '../src/data/career';
import { NpcShip } from '../src/rules/traffic';
import { CALM } from '../src/ships/physics';
import { WorldMap } from '../src/world/map';

/** D-108: kanaldan geçen gemi (100-180 m) kanalın ortasında durup yolu kapatmasın. */
it.each([9, 16, 23, 60, 99])('bölüm %i: geçen gemiler kanalı boşaltır', (n) => {
  const content = loadContent(), cat = catalogOf(content);
  const { level, map } = careerLevel(n, content);
  const w = new WorldMap(map);
  const sea = { depthAt: (x: number, y: number) => w.depthAt(x, y), isHard: (x: number, y: number) => w.hardHit(x, y) !== null, isOutside: (x: number, y: number) => !w.isInBounds({ x, y }) };
  const cross = level.traffic!.filter((t) => t.id.startsWith('cross'));
  expect(cross.length).toBeGreaterThan(0);
  for (const def of cross) {
    const s = new NpcShip(def, cat[def.shipId]!);
    // oyuncu geçidin 150 m gerisinde durmuş, yol veriyor
    const y = def.route[1]![1], me = { pos: { x: def.route[1]![0], y: y + 150 }, headingDeg: 0, speed: 0, length: 10 };
    for (let k = 0; k < 300 * 60; k++) s.step(1 / 60, k / 60, CALM, me, sea);
    const gone = Math.abs(s.state.pos.x - def.route[1]![0]) - cat[def.shipId]!.dimensions.length / 2;
    expect(gone, `${def.id} ${def.shipId}`).toBeGreaterThan(60);
  }
});
