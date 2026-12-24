import { expect, it } from 'vitest';
import { distToPolygonEdge, pointInPolygon } from '../src/core/math';
import { loadContent } from '../src/data/content';
import { catalogOf } from '../src/data/career';
import { buildCareer } from '../src/world/levelgen';
import { WorldMap } from '../src/world/map';

/** D-107: kıyı dizini yalnız hız içindir; derinlik ve çarpışma, bütün kenarları gezen hesapla birebir aynı olmalı. */
it('dizinli harita sorgusu düz hesapla aynı sonucu verir', () => {
  const cat = catalogOf(loadContent());
  let bad = 0;
  for (const n of [8, 47, 99]) {
    const { map } = buildCareer(n, cat);
    const w = new WorldMap(map);
    let s = 5;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 6000; k++) {
      const x = rnd() * w.width, y = rnd() * w.height;
      let d = map.waterDepth;
      for (const a of map.areas) {
        if (a.kind === 'shoal') d = Math.min(d, pointInPolygon(x, y, a.points) ? a.depth! : a.depth! + distToPolygonEdge(x, y, a.points) * map.shoreSlope);
        else if (pointInPolygon(x, y, a.points)) d = 0;
        else if (a.kind === 'land') d = Math.min(d, distToPolygonEdge(x, y, a.points) * map.shoreSlope);
      }
      // fener adacığı haritaya sonradan eklenir; onun dışındaki her nokta birebir
      if (w.depthAt(x, y) !== d && !w.areas.slice(map.areas.length).some((a) => pointInPolygon(x, y, a.points))) bad++;
    }
  }
  expect(bad).toBe(0);
});
