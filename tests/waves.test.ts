import { describe, expect, it } from 'vitest';
import { FIXED_DT } from '../src/core/loop';
import { shipWaveMotion, shoalFactor, waveField, waveHeight } from '../src/core/waves';
import type { LevelConfig, MapConfig, ShipConfig, WaveState } from '../src/data/types';
import { Mission } from '../src/rules/mission';
import { WorldMap } from '../src/world/map';
import motorboat from '../src/data/ships/motorboat.json';
import ferry from '../src/data/ships/ferry.json';
import l2 from '../src/data/levels/proto_002.json';
import strait from '../src/data/maps/map_strait.json';

describe('Dalga alanı', () => {
  it('dalga durumu büyüdükçe genlik artar', () => {
    const amps = (['calm', 'slight', 'moderate', 'rough', 'very_rough'] as WaveState[]).map((s) => waveField(s, 270).amp);
    for (let i = 1; i < amps.length; i++) expect(amps[i]!).toBeGreaterThan(amps[i - 1]!);
  });
  it('yükseklik genlik sınırları içinde ve zamanla değişir', () => {
    const f = waveField('rough', 270);
    const h0 = waveHeight(f, 100, 100, 0), h1 = waveHeight(f, 100, 100, 1.3);
    expect(Math.abs(h0)).toBeLessThanOrEqual(f.amp + 1e-9);
    expect(h1).not.toBeCloseTo(h0, 3);
  });
  it('sığda söner', () => {
    expect(shoalFactor(0)).toBe(0);
    expect(shoalFactor(10)).toBe(1);
  });
  it('uzun gemi kısa dalgada daha az yalpalar ve baş vurur', () => {
    const f = waveField('moderate', 270);
    let small = 0, big = 0;
    for (let t = 0; t < 30; t += 0.25) {
      const a = shipWaveMotion(f, 200, 200, 0, 8, 2.8, t), b = shipWaveMotion(f, 200, 200, 0, 70, 15, t);
      small += Math.abs(a.pitch) + Math.abs(a.roll);
      big += Math.abs(b.pitch) + Math.abs(b.roll);
    }
    expect(big).toBeLessThan(small * 0.5);
  });
});

describe('Dalganın gemiye etkisi (fizik)', () => {
  const run = (wave: WaveState, ship: ShipConfig) => {
    const lv = structuredClone(l2) as unknown as LevelConfig;
    lv.weatherTimeline = [{ ...lv.weatherTimeline[0]!, waveState: wave }];
    const m = new Mission(lv, ship, new WorldMap(strait as MapConfig));
    const headings: number[] = [];
    for (let i = 0; i < 60 * 20; i++) {
      m.step({ order: 'full', rudderTargetDeg: 0 }, FIXED_DT);
      headings.push(m.state.headingDeg > 180 ? m.state.headingDeg - 360 : m.state.headingDeg);
    }
    const wobble = Math.max(...headings) - Math.min(...headings);
    return { wobble, u: m.state.u, mission: m };
  };
  it('dalgalı denizde rota oynar ve hız düşer; sakin denizde neredeyse yok', () => {
    const calm = run('calm', motorboat as ShipConfig), rough = run('very_rough', motorboat as ShipConfig);
    expect(rough.wobble).toBeGreaterThan(calm.wobble * 3);
    expect(rough.u).toBeLessThan(calm.u);
  });
  it('feribot aynı dalgada motorlu tekneden çok daha az etkilenir', () => {
    const a = run('very_rough', motorboat as ShipConfig), b = run('very_rough', ferry as ShipConfig);
    expect(b.wobble).toBeLessThan(a.wobble);
  });
  it('dalga etkisi deterministik', () => {
    const a = run('rough', motorboat as ShipConfig), b = run('rough', motorboat as ShipConfig);
    expect(b.mission.state.pos).toEqual(a.mission.state.pos);
  });
});
