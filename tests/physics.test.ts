import { describe, expect, it } from 'vitest';
import motorboatJson from '../src/data/ships/motorboat.json';
import type { EngineOrder, ShipConfig } from '../src/data/types';
import { FIXED_DT, FixedStepper } from '../src/core/loop';
import { angleDiff, headingVec } from '../src/core/math';
import { CALM, cloneShipState, createShipState, hullPointWorld, hullPoints, stepShip, type Environment } from '../src/ships/physics';

const boat = motorboatJson as ShipConfig;

/** T04 için sentetik ağır gemi (gerçek tanker verisi Faz 2/4'te gelecek). */
const heavy: ShipConfig = {
  ...structuredClone(boat),
  dimensions: { length: 180, beam: 30 },
  draft: 10,
  massClass: 'very_heavy',
  movement: { ...boat.movement, maxSpeed: 7, acceleration: 0.03, deceleration: 0.025 },
  rudder: { limitDeg: 35, rateDegSec: 2.5, yawGain: 1, yawDamping: 0.25 },
};

function run(cfg: ShipConfig, seconds: number, order: EngineOrder, rudder = 0, env: Environment = CALM) {
  const s = createShipState(cfg, { x: 0, y: 0 }, 0);
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) stepShip(s, cfg, { order, rudderTargetDeg: rudder }, env, FIXED_DT);
  return s;
}

describe('Makine ve hız', () => {
  it('tam yolda en yüksek hıza ulaşır, aşmaz', () => {
    const s = run(boat, 20, 'full');
    expect(s.u).toBeCloseTo(boat.movement.maxSpeed, 5);
  });

  it('makine kademeleri artan hız üretir', () => {
    const speeds = (['dead_slow', 'slow', 'half', 'full'] as EngineOrder[]).map((o) => run(boat, 20, o).u);
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]!).toBeGreaterThan(speeds[i - 1]!);
  });

  it('kuzeye (heading 0) giderken y azalır', () => {
    const s = run(boat, 5, 'half');
    expect(s.pos.y).toBeLessThan(-2);
    expect(Math.abs(s.pos.x)).toBeLessThan(1e-9);
  });
});

function stoppingDistance(cfg: ShipConfig): number {
  const s = run(cfg, 600, 'full');
  const start = { ...s.pos };
  let t = 0;
  while (s.u > 0.01 && t < 3600) {
    stepShip(s, cfg, { order: 'stop', rudderTargetDeg: 0 }, CALM, FIXED_DT);
    t += FIXED_DT;
  }
  return Math.hypot(s.pos.x - start.x, s.pos.y - start.y);
}

describe('T04 — durma mesafesi', () => {
  it('tam yoldan stop: ağır gemi küçük tekneden çok daha uzun mesafede durur', () => {
    const small = stoppingDistance(boat);
    const big = stoppingDistance(heavy);
    expect(small).toBeGreaterThan(10);
    expect(small).toBeLessThan(80);
    expect(big).toBeGreaterThan(small * 10);
  });
});

describe('Dümen ve dönüş', () => {
  it('sancak dümen (+) → saat yönünde döner (heading artar)', () => {
    const s = run(boat, 2, 'half', 20);
    expect(s.headingDeg).toBeGreaterThan(2);
    expect(s.headingDeg).toBeLessThan(180);
  });

  it('iskele dümen (−) → saat yönünün tersine döner', () => {
    const s = run(boat, 2, 'half', -20);
    expect(angleDiff(0, s.headingDeg)).toBeLessThan(-2);
  });

  it('dururken ve makine stop iken dümen gemiyi döndürmez', () => {
    const s = run(boat, 5, 'stop', 35);
    expect(s.headingDeg).toBe(0);
  });

  it('düşük hızda dönüş, yüksek hızdakinden yavaştır (hıza bağlı dümen)', () => {
    const slow = run(boat, 1.5, 'dead_slow', 35);
    const fast = run(boat, 1.5, 'full', 35);
    // aynı süreyi tam yolda tam hıza ulaşmadan ölçmemek için önce hızlandır
    const pre = (o: EngineOrder) => {
      const s = run(boat, 15, o);
      for (let i = 0; i < 60; i++) stepShip(s, boat, { order: o, rudderTargetDeg: 35 }, CALM, FIXED_DT);
      return s.r;
    };
    expect(pre('dead_slow')).toBeLessThan(pre('full'));
    expect(slow.headingDeg).toBeLessThan(fast.headingDeg);
  });

  it('dümen hedefe anında değil, rudderRate hızıyla ulaşır', () => {
    const s = createShipState(boat, { x: 0, y: 0 }, 0);
    stepShip(s, boat, { order: 'half', rudderTargetDeg: 35 }, CALM, FIXED_DT);
    expect(s.rudderDeg).toBeCloseTo(boat.rudder.rateDegSec * FIXED_DT, 6);
  });

  it('dümen sınırı aşılamaz', () => {
    const s = run(boat, 3, 'half', 90);
    expect(s.rudderDeg).toBeLessThanOrEqual(boat.rudder.limitDeg);
  });

  it('ağır gemide aynı dümen çok daha yavaş dönüş oluşturur (atalet)', () => {
    const a = run(boat, 20, 'full');
    const b = run(heavy, 600, 'full');
    for (let i = 0; i < 120; i++) {
      stepShip(a, boat, { order: 'full', rudderTargetDeg: 35 }, CALM, FIXED_DT);
      stepShip(b, heavy, { order: 'full', rudderTargetDeg: 35 }, CALM, FIXED_DT);
    }
    expect(Math.abs(b.r)).toBeLessThan(Math.abs(a.r) / 5);
  });
});

describe('Çevre etkileri', () => {
  it('akıntı duran gemiyi akıntı yönünde taşır', () => {
    const s = run(boat, 10, 'stop', 0, { current: { x: 0.5, y: 0 }, windFromDeg: 0, windSpeed: 0 });
    expect(s.pos.x).toBeCloseTo(0.5 * boat.resistance.currentFactor * 10, 3);
  });

  it('batıdan (270°) esen rüzgâr gemiyi doğuya iter', () => {
    const s = run(boat, 10, 'stop', 0, { current: { x: 0, y: 0 }, windFromDeg: 270, windSpeed: 10 });
    expect(s.pos.x).toBeGreaterThan(0.5);
    expect(Math.abs(s.pos.y)).toBeLessThan(1e-6);
  });
});

describe('T03 — kare hızından bağımsızlık', () => {
  function simulate(fps: number, seconds: number) {
    const s = createShipState(boat, { x: 0, y: 0 }, 0);
    const stepper = new FixedStepper();
    let simTime = 0;
    const frames = Math.round(seconds * fps);
    for (let f = 0; f < frames; f++) {
      stepper.advance(1 / fps, (dt) => {
        // Senaryo simülasyon zamanına bağlı: 3 s düz, sonra sancak, 8 s'de iskele
        const rudder = simTime < 3 ? 0 : simTime < 8 ? 25 : -15;
        stepShip(s, boat, { order: simTime < 6 ? 'full' : 'half', rudderTargetDeg: rudder }, { current: { x: 0.2, y: 0.1 }, windFromDeg: 300, windSpeed: 6 }, dt);
        simTime += dt;
      });
    }
    return { s, simTime };
  }

  it('30, 60 ve 120 FPS aynı sonucu verir', () => {
    const a = simulate(30, 12);
    const b = simulate(60, 12);
    const c = simulate(120, 12);
    for (const other of [a, c]) {
      expect(other.simTime).toBeCloseTo(b.simTime, 6);
      expect(other.s.pos.x).toBeCloseTo(b.s.pos.x, 4);
      expect(other.s.pos.y).toBeCloseTo(b.s.pos.y, 4);
      expect(other.s.headingDeg).toBeCloseTo(b.s.headingDeg, 4);
    }
  });

  it('düzensiz kare süreleri de aynı sonucu verir', () => {
    const s = createShipState(boat, { x: 0, y: 0 }, 0);
    const ref = cloneShipState(s);
    const stepper = new FixedStepper();
    const irregular = [0.031, 0.007, 0.016, 0.025, 0.011, 0.02];
    let n = 0;
    let total = 0;
    while (total < 6 - 1e-9) {
      const d = irregular[n++ % irregular.length]!;
      total += d;
      stepper.advance(d, (dt) => stepShip(s, boat, { order: 'full', rudderTargetDeg: 10 }, CALM, dt));
    }
    const steps = Math.floor(total / FIXED_DT + 1e-6);
    for (let i = 0; i < steps; i++) stepShip(ref, boat, { order: 'full', rudderTargetDeg: 10 }, CALM, FIXED_DT);
    expect(s.pos.x).toBeCloseTo(ref.pos.x, 3);
    expect(s.headingDeg).toBeCloseTo(ref.headingDeg, 3);
  });
});

describe('Gövde noktaları', () => {
  it('baş noktası heading yönünde, sancak noktaları sağda', () => {
    const pts = hullPoints(boat);
    const bow = hullPointWorld(pts[0]!, { x: 0, y: 0 }, 90); // doğuya bakıyor
    expect(bow.x).toBeCloseTo(boat.dimensions.length / 2, 6);
    const stbd = hullPointWorld(pts.find((p) => p.zone === 'starboard')!, { x: 0, y: 0 }, 90);
    expect(stbd.y).toBeGreaterThan(0); // doğuya bakarken sancak = güney (+y)
    const f = headingVec(90);
    expect(f.x).toBeCloseTo(1);
  });
});
