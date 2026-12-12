// Elle tasarlanmış haritalara yolda kalmış tekne ve fener yerleştirir (D-12).
// Çalıştırmak için: cp tools/place-props.test.ts tests/_place.test.ts && npx vitest run tests/_place.test.ts && rm tests/_place.test.ts — haritaları yeniden yazar; her bölüm geçilebilir ve otopilotla çarpmadan bitirilebilir kalır.
import { it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { WorldMap } from '../src/world/map';
import { checkReachability } from '../src/world/reachability';
import type { LevelConfig, MapConfig, MapProp, ShipConfig } from '../src/data/types';
import { validateBuilt } from '../src/world/levelgen';
import { autopilotRun } from './helpers/autopilot';

const ship = (id: string) => JSON.parse(readFileSync(`src/data/ships/${id}.json`, 'utf8')) as ShipConfig;
const cat = Object.fromEntries(['motorboat', 'fishing', 'ferry'].map((i) => [i, ship(i)]));
const lv = (id: string) => JSON.parse(readFileSync(`src/data/levels/${id}.json`, 'utf8')) as LevelConfig;

/** Her harita için: yol boyunca kenara yolda kalmış tekneler ve kıyı yakınına fener koy; tüm bölümler geçilebilir kalsın. */
const plan: Record<string, { levels: string[]; wrecks: number[]; light: number; side: number }> = {
  map_cove_exit: { levels: ['proto_001'], wrecks: [0.33, 0.66], light: 0.88, side: 1 },
  map_strait: { levels: ['proto_002', 'proto_004'], wrecks: [0.3, 0.62], light: 0.85, side: 1 },
  map_harbor: { levels: ['proto_003'], wrecks: [0.45], light: 0.78, side: -1 },
  map_ferry_port: { levels: ['proto_005'], wrecks: [0.4], light: 0.75, side: 1 },
  map_archipelago: { levels: ['proto_006'], wrecks: [0.25, 0.5, 0.72], light: 0.9, side: -1 },
};

it('place', () => {
  const report: string[] = [];
  for (const [mapId, pl] of Object.entries(plan)) {
    const path = `src/data/maps/${mapId}.json`;
    const map = JSON.parse(readFileSync(path, 'utf8')) as MapConfig;
    delete map.props;
    const levels = pl.levels.map(lv);
    const ok = (m: MapConfig) => levels.every((l) => {
      const s = cat[l.shipIds[0]!]!;
      const r = checkReachability(l, new WorldMap(m), s, s.dimensions.beam * 0.6);
      if (!r.reachable) return false;
      if (validateBuilt({ level: l, map: m }, cat).length) return false;
      // gerçek fizikle otopilot da çarpmadan bitirebilmeli
      const run = autopilotRun(l, m, s, { maxSec: 1200 });
      return run.status === 'success' && run.collisions === 0;
    });
    const base = checkReachability(levels[0]!, new WorldMap(map), cat[levels[0]!.shipIds[0]!]!).path;
    const props: MapProp[] = [];
    const tryAdd = (frac: number, type: MapProp['type'], sideSign: number) => {
      const i = Math.floor(base.length * frac);
      const a = base[Math.max(0, i - 3)]!, b = base[Math.min(base.length - 1, i + 3)]!;
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const hd = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360 + (type === 'wreck' ? 15 : 0)) % 360;
      // oyuncu gemisinin rotasından yeterince yana: gemi genişliği + tekne boyunun yarısı + pay
      const maxB = Math.max(...levels.map((l) => cat[l.shipIds[0]!]!.dimensions.beam));
      const minOff = type === 'wreck' ? maxB * 1.4 + 14 : maxB * 1.4 + 18;
      for (const off of [0, 6, 12, 18, 26].map((d) => minOff + d)) {
        for (const sg of [sideSign, -sideSign]) {
          const x = Math.round(base[i]![0] + nx * off * sg), y = Math.round(base[i]![1] + ny * off * sg);
          const w = new WorldMap(map);
          if (w.hardHit(x, y) || w.depthAt(x, y) < (type === 'wreck' ? 2.5 : 1)) continue;
          // trafik rotalarından en az 16 m uzak
          const segD = (ax: number, ay: number, bx: number, by: number) => { const vx = bx - ax, vy = by - ay; const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(x - ax - vx * t, y - ay - vy * t); };
          if (levels.some((l) => (l.traffic ?? []).some((tr) => tr.route.some((pt, k) => k > 0 && segD(tr.route[k - 1]![0], tr.route[k - 1]![1], pt[0], pt[1]) < 16)))) continue;
          const p: MapProp = type === 'wreck' ? { type, x, y, headingDeg: Math.round(hd), shipId: props.length % 2 ? 'motorboat' : 'fishing' } : { type, x, y };
          const cand = { ...map, props: [...props, p] };
          if (ok(cand)) { props.push(p); return `${type}@${x},${y}`; }
        }
      }
      return `${type} yerleşmedi`;
    };
    pl.wrecks.forEach((f, k) => report.push(`${mapId} ${tryAdd(f, 'wreck', k % 2 ? -pl.side : pl.side)}`));
    report.push(`${mapId} ${tryAdd(pl.light, 'lighthouse', pl.side)}`);
    map.props = props;
    writeFileSync(path, JSON.stringify(map, null, 2) + '\n');
  }
  console.log(report.join('\n'));
}, 600_000);
