import { describe, expect, it } from 'vitest';
import { ColregJudge, type Kin } from '../src/rules/colreg';
import { loadContent } from '../src/data/content';
import { careerLevel } from '../src/data/career';
import { turnRadius } from '../src/world/levelgen';

const k = (x: number, y: number, h: number, v: number, L = 10): Kin => ({ pos: { x, y }, headingDeg: h, speed: v, length: L });

/** Baş başa yaklaşma senaryosu: oyuncu kuzeye, hedef güneye; her adımda oyuncu davranışı `act` ile değişir. */
function run(visibility: number, act: (t: number, me: Kin) => void) {
  const j = new ColregJudge();
  const log: { type: string; details: Record<string, unknown> }[] = [];
  const me = k(0, 0, 0, 5), other = k(8, -900, 180, 5);
  for (let t = 0; t < 200; t += 0.5) {
    act(t, me);
    const h = (me.headingDeg * Math.PI) / 180;
    me.pos.x += Math.sin(h) * me.speed * 0.5;
    me.pos.y -= Math.cos(h) * me.speed * 0.5;
    other.pos.y += other.speed * 0.5;
    j.update(t, me, [{ id: 'npc', kin: other }], (type, details) => log.push({ type, details }), visibility);
  }
  j.finish((type, details) => log.push({ type, details }));
  return { rec: j.records[0]!, log };
}

describe('Faz 4 — Kural 19 kısıtlı görüş', () => {
  it('sisde görünmeyen gemi: karşılaşma Kural 19 olarak sınıflanır', () => {
    const { rec } = run(300, () => undefined);
    expect(rec.type).toBe('restricted_visibility');
    expect(rec.rule).toBe(19);
  });
  it('yavaşlayan ve iskeleye dönmeyen oyuncu uyumlu', () => {
    const { rec } = run(300, (t, me) => { if (t > 20) me.speed = 1.5; if (t > 25 && t < 40) me.headingDeg = Math.min(30, me.headingDeg + 2); });
    expect(rec.outcome).toBe('compliant');
  });
  it('sisde iskeleye dönen oyuncu ihlal — gerekçe kayıtlı', () => {
    const { rec, log } = run(300, (t, me) => { if (t > 20 && t < 40) me.headingDeg = (me.headingDeg - 2 + 360) % 360; });
    expect(rec.outcome).toBe('violation');
    expect(rec.reasonKey).toBe('colreg.bad.restricted_port');
    expect(log.some((e) => e.type === 'colreg_violation' && e.details.rule === 19)).toBe(true);
  });
  it('açık havada aynı karşılaşma Kural 14', () => {
    const { rec } = run(10000, () => undefined);
    expect(rec.type).toBe('head_on');
  });
});

describe('Faz 4 — 6 gemi', () => {
  const c = loadContent();
  it('6 gemi tanımlı ve şemaya uyuyor', () => {
    expect(c.ships.map((s) => s.id).sort()).toEqual(['cargo', 'container', 'ferry', 'fishing', 'motorboat', 'tanker']);
    expect(c.errors).toEqual([]);
  });
  it('büyük gemiler daha geniş döner ve daha uzun durur (şartname §4)', () => {
    const by = Object.fromEntries(c.ships.map((s) => [s.id, s]));
    const stop = (id: string) => by[id]!.movement.maxSpeed ** 2 / (2 * by[id]!.movement.deceleration);
    expect(turnRadius(by.tanker!)).toBeGreaterThan(turnRadius(by.cargo!));
    expect(turnRadius(by.cargo!)).toBeGreaterThan(turnRadius(by.ferry!));
    expect(stop('tanker')).toBeGreaterThan(stop('ferry'));
    expect(by.container!.resistance.windArea).toBeGreaterThanOrEqual(Math.max(...c.ships.map((s) => s.resistance.windArea)));
  });
});

describe('Faz 4 — gece ve sis bölümleri müfredatta', () => {
  const c = loadContent();
  it('51–70 arası gece/alacakaranlık; sisli bölümler var', () => {
    const tods = Array.from({ length: 20 }, (_, i) => careerLevel(51 + i, c).level.timeOfDay);
    expect(tods.every((x) => x === 'night' || x === 'dusk')).toBe(true);
    const fogs = Array.from({ length: 99 - 30 }, (_, i) => careerLevel(31 + i, c).level.weatherTimeline[0]!.type).filter((x) => x === 'fog');
    expect(fogs.length).toBeGreaterThan(5);
  }, 120_000);
});
