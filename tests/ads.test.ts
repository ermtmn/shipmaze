import { describe, expect, it } from 'vitest';
import { FIXED_DT } from '../src/core/loop';
import type { EngineOrder, LevelConfig, MapConfig, ShipConfig } from '../src/data/types';
import { Mission } from '../src/rules/mission';
import { scoreMission } from '../src/rules/scoring';
import { WorldMap } from '../src/world/map';
import { validateEvent } from '../src/data/validate';
import {
  AD_EVERY_LEVELS,
  afterInterstitial,
  continueNeedsAd,
  countCompletedLevel,
  rewardGranted,
  shouldShowInterstitial,
  type AdState,
} from '../src/services/adPolicy';
import motorboatJson from '../src/data/ships/motorboat.json';
import l1fixture from './fixtures/level_cove.json';
import cove from '../src/data/maps/map_cove.json';

const boat = motorboatJson as ShipConfig;
const lv1 = l1fixture as LevelConfig;
const covemap = cove as MapConfig;
function drive(m: Mission, seconds: number, order: EngineOrder, rudder = 0) {
  for (let i = 0; i < Math.round(seconds / FIXED_DT) && m.status === 'running'; i++) m.step({ order, rudderTargetDeg: rudder }, FIXED_DT);
}

describe('T10 — geçiş reklamı aralığı (REQ-034)', () => {
  const base: AdState = { removeAds: false, levelsSinceAd: 0, sessions: 3 };
  const after = (n: number, s = base) => { let x = s; for (let i = 0; i < n; i++) x = countCompletedLevel(x); return x; };

  it(`${AD_EVERY_LEVELS} tamamlanan bölümde bir gösterilir, sonra sayaç sıfırlanır`, () => {
    expect(shouldShowInterstitial(after(AD_EVERY_LEVELS - 1), { careerOrder: 20 })).toBe(false);
    const due = after(AD_EVERY_LEVELS);
    expect(shouldShowInterstitial(due, { careerOrder: 20 })).toBe(true);
    expect(shouldShowInterstitial(afterInterstitial(due), { careerOrder: 20 })).toBe(false);
  });
  it('3–5 aralığında', () => {
    expect(AD_EVERY_LEVELS).toBeGreaterThanOrEqual(3);
    expect(AD_EVERY_LEVELS).toBeLessThanOrEqual(5);
  });
  it('ilk oturumda ve kariyerin ilk 5 bölümünde yok', () => {
    expect(shouldShowInterstitial(after(10, { ...base, sessions: 1 }), { careerOrder: 30 })).toBe(false);
    expect(shouldShowInterstitial(after(10), { careerOrder: 5 })).toBe(false);
    expect(shouldShowInterstitial(after(10), { careerOrder: 6 })).toBe(true);
    expect(shouldShowInterstitial(after(10), { careerOrder: null })).toBe(true);
  });
  it('reklam kaldırma satın alındıysa hiç yok; devam reklamsız', () => {
    const paid = after(10, { ...base, removeAds: true });
    expect(paid.levelsSinceAd).toBe(0);
    expect(shouldShowInterstitial(paid, { careerOrder: 50 })).toBe(false);
    expect(continueNeedsAd(paid)).toBe(false);
    expect(continueNeedsAd(base)).toBe(true);
  });
});

describe('T09 — ödüllü reklamla devam: tekil ödül (REQ-035, D-31)', () => {
  const grounded = () => {
    const lv: LevelConfig = { ...structuredClone(lv1), spawn: { x: 100, y: 110, headingDeg: 0, engineOrder: 'stop' } };
    const m = new Mission(lv, boat, new WorldMap(covemap));
    drive(m, 20, 'half');
    return m;
  };

  it('ödül yalnız reklam sonuna kadar izlenince', () => {
    expect(rewardGranted('rewarded')).toBe(true);
    expect(rewardGranted('dismissed')).toBe(false);
    expect(rewardGranted('unavailable')).toBe(false);
  });

  it('karaya oturan tekne onarılır, güvenli yere alınır ve görev sürer; ikinci kez olmaz', () => {
    const m = grounded();
    expect(m.status).toBe('failed');
    expect(m.failReason).toBe('grounding');
    expect(m.canRevive()).toBe(true);
    const crashAt = { ...m.state.pos };
    expect(m.revive()).toBe(true);
    expect(m.status).toBe('running');
    expect(m.failReason).toBeNull();
    expect(m.state.hp).toEqual(boat.hpByZone);
    expect(m.state.flood).toBe(0);
    expect(m.state.u).toBe(0);
    expect(Math.hypot(m.state.pos.x - crashAt.x, m.state.pos.y - crashAt.y)).toBeGreaterThanOrEqual(10);
    expect(m.events.some((e) => e.type === 'revive')).toBe(true);
    for (const e of m.events) expect(validateEvent(e).ok, e.type).toBe(true);
    // aynı görevde ikinci devam yok
    drive(m, 60, 'half');
    if (m.status === 'failed') {
      expect(m.canRevive()).toBe(false);
      expect(m.revive()).toBe(false);
    }
  });

  it('süre dolması devam hakkı vermez', () => {
    const lv: LevelConfig = { ...structuredClone(lv1), timeTarget: { ...lv1.timeTarget, failAfterSec: 3 } };
    const m = new Mission(lv, boat, new WorldMap(covemap));
    drive(m, 5, 'stop');
    expect(m.failReason).toBe('timeout');
    expect(m.canRevive()).toBe(false);
  });

  it('devam edilen görevde hasar puanı 0 ve 3 yıldız yok', () => {
    const m = grounded();
    m.revive();
    // hedefe ışınla: başarı
    m.state.pos = { x: lv1.goal.zone.x, y: lv1.goal.zone.y };
    m.state.headingDeg = lv1.goal.type === 'dock' ? lv1.goal.headingDeg : m.state.headingDeg;
    drive(m, 1, 'stop');
    expect(m.status).toBe('success');
    const sc = scoreMission(m);
    expect(sc.lines.find((l) => l.key === 'damage')!.points).toBe(0);
    expect(sc.stars).toBeLessThan(3);
    expect(sc.criticalViolation).toBe(true);
  });
});
