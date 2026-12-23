import { describe, expect, it } from 'vitest';
import { ColregJudge, type Kin, type SeaRoom } from '../src/rules/colreg';
import { adviceKey, pickAdvice } from '../src/ui/hud';

/** D-93: kıyıyı gören kaptan ve adil kural puanı. */
const k = (x: number, y: number, h: number, v: number, L = 10): Kin => ({ pos: { x, y }, headingDeg: h, speed: v, length: L });
const open: SeaRoom = () => false;
const turn = (from: number, to: number) => ((to - from + 540) % 360) - 180;

/** Karşılaşmayı 0,1 s adımla oynatır; oyuncunun durumunu verilen işlev belirler. */
function run(other: (t: number) => Kin, me: (t: number) => Kin, blocked: SeaRoom, sec: number) {
  const j = new ColregJudge();
  for (let i = 0; i <= sec * 10; i++) j.update(i / 10, me(i / 10), [{ id: 'n', kin: other(i / 10) }], () => undefined, Infinity, blocked);
  j.finish(() => undefined);
  return j.records;
}

describe('yol hakkı bizdeyken kanal dönemeci', () => {
  // iskeleden gelip arkamızdan geçen gemi; oyuncu 5. saniyede 30° iskeleye kıvrılır
  const other = (t: number) => k(-300 + 5 * t, -230, 90, 5);
  const me = (t: number): Kin => {
    const h = t < 5 ? 0 : 330, u = 5, d = Math.max(0, t - 5);
    return k(-Math.sin(Math.PI / 6) * u * d, -u * Math.min(t, 5) - Math.cos(Math.PI / 6) * u * d, h, u);
  };
  it('açık denizde iskeleye dönüş ihlaldir', () => {
    const [r] = run(other, me, open, 70);
    expect(r?.type).toBe('crossing_stand_on');
    expect(r?.outcome).toBe('violation');
  });
  it('eski rota kıyıya çıkıyorsa ihlal sayılmaz (yakın geçiş yoksa)', () => {
    const [r] = run(other, me, (h) => Math.abs(turn(0, h)) < 10, 70);
    expect(r?.forced).toBe(true);
    if (r!.minDist >= r!.safe * 0.4) expect(r?.outcome).toBe('compliant');
    else expect(r?.outcome).toBe('violation');
  });
});

describe('baş başa, sancakta kıyı', () => {
  const other = (t: number) => k(20, -400 + 5 * t, 180, 5);
  const shore: SeaRoom = (h) => turn(0, h) > 15 && turn(0, h) < 90;
  const slow = (t: number) => k(-14, -(t < 5 ? 5 * t : 25 + 1.5 * (t - 5)), 0, t < 5 ? 5 : 1.5);
  it('yavaşlamak yeterlidir', () => {
    const [r] = run(other, slow, shore, 90);
    expect(r?.type).toBe('head_on');
    expect(r?.noStbdRoom).toBe(true);
    expect(r?.reasonKey).toBe('colreg.ok.slowed_no_room');
    expect(r?.outcome).toBe('compliant');
  });
  it('yer varken yalnız yavaşlamak tam puan almaz', () => {
    expect(run(other, slow, open, 90)[0]?.outcome).not.toBe('compliant');
  });
});

describe('kaptan önerisi', () => {
  const base = { tight: false, forced: false, mayAct: false };
  it('sancakta kıyı varsa "sancağa dön" demez', () => {
    expect(adviceKey({ ...base, type: 'head_on' })).toBe('asst.head_on');
    expect(adviceKey({ ...base, type: 'head_on', tight: true })).toBe('asst.head_on_tight');
    expect(adviceKey({ ...base, type: 'crossing_give_way', tight: true })).toBe('asst.crossing_give_way_tight');
  });
  it('yol verilmiyorsa kaçınmayı söyler', () => {
    expect(adviceKey({ ...base, type: 'crossing_stand_on', mayAct: true })).toBe('asst.stand_on_act');
    expect(adviceKey({ ...base, type: 'crossing_stand_on', forced: true })).toBe('asst.stand_on_bend');
  });
});

describe('kaptan iki gemi arasında gidip gelmez (D-100)', () => {
  it('aciliyet her saniye yer değiştirse de seçilen gemi en az 7 s izlenir', () => {
    let f: ReturnType<typeof pickAdvice> = null;
    const seen: string[] = [];
    for (let t = 0; t < 30; t += 0.5) {
      const a = { id: 'a', u: 30 + (t % 2) }, b = { id: 'b', u: 31 - (t % 2) };
      f = pickAdvice([a, b].sort((x, y) => x.u - y.u), f, t);
      if (seen.at(-1) !== f!.id) seen.push(f!.id);
    }
    expect(seen.length).toBeLessThanOrEqual(5);
  });
  it('çok daha acil tehlikeye hemen geçer', () => {
    expect(pickAdvice([{ id: 'b', u: 6 }, { id: 'a', u: 40 }], { id: 'a', since: 0 }, 1)?.id).toBe('b');
  });
});
