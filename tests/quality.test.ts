import { describe, expect, it } from 'vitest';
import { QUALITY, QualityController } from '../src/ui/quality';

/** fpsAt: kalite seviyesine göre telefonun verdiği kare hızı. */
function play(q: QualityController, fpsAt: (level: number) => number, sec: number): number[] {
  const seen = [q.level];
  for (let t = 0; t < sec; ) {
    const dt = 1 / fpsAt(q.level);
    if (q.frame(dt)) seen.push(q.level);
    t += dt;
  }
  return seen;
}

describe('otomatik görüntü kalitesi', () => {
  it('akıcı telefonda kaliteye dokunmaz', () => {
    expect(play(new QualityController(), () => 60, 60)).toEqual([0]);
  });
  it('yavaş telefonda akıcı olana kadar kademeli kısar', () => {
    const q = new QualityController();
    play(q, (l) => [30, 40, 55, 60][l]!, 90);
    expect(q.level).toBe(2);
  });
  it("Düşük Güç Modu (sabit 30 kare): kısmak işe yaramaz, tam kaliteye döner ve orada kalır", () => {
    const q = new QualityController();
    expect(play(q, () => 30, 120)).toEqual([0, 1, 0]);
  });
  it('en düşük seviyenin altına inmez', () => {
    const q = new QualityController();
    play(q, (l) => 10 + l * 5, 300);
    expect(q.level).toBeLessThan(QUALITY.length);
  });
  it('elle seçilen kip sabittir', () => {
    expect(play(new QualityController('high'), () => 20, 60)).toEqual([0]);
    expect(play(new QualityController('saver'), () => 20, 60)).toEqual([2]);
  });
});
