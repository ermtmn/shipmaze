import { describe, expect, it } from 'vitest';
import { checkContent, loadContent } from '../src/data/content';
import motorboat from '../src/data/ships/motorboat.json';
import level from '../src/data/levels/proto_001.json';

describe('Oyun içeriği doğrulayıcı (src/data altındaki tüm dosyalar)', () => {
  const report = loadContent();

  it('hiç içerik hatası yok', () => {
    expect(report.errors).toEqual([]);
  });

  it('en az bir gemi ve bir seviye var', () => {
    expect(report.ships.length).toBeGreaterThan(0);
    expect(report.levels.length).toBeGreaterThan(0);
  });
});

describe('Çapraz kontroller', () => {
  it('seviyede tanımsız gemi yakalanır', () => {
    const lv = { ...structuredClone(level), shipIds: ['tanker'] };
    const r = checkContent({ './ships/motorboat.json': motorboat }, { './levels/proto_001.json': lv });
    expect(r.errors.some((e) => e.includes('tanımsız gemi: tanker'))).toBe(true);
  });

  it('dosya adı ile id uyuşmazlığı yakalanır', () => {
    const r = checkContent({ './ships/tekne.json': motorboat }, {});
    expect(r.errors.some((e) => e.includes('dosya adı id ile aynı'))).toBe(true);
  });

  it('goldSec > parSec yakalanır', () => {
    const lv = structuredClone(level);
    lv.timeTarget.goldSec = 999;
    const r = checkContent({ './ships/motorboat.json': motorboat }, { './levels/proto_001.json': lv });
    expect(r.errors.some((e) => e.includes('goldSec'))).toBe(true);
  });

  it('aynı order numarası iki kez kullanılamaz', () => {
    const lv2 = { ...structuredClone(level), id: 'proto_002' };
    const r = checkContent(
      { './ships/motorboat.json': motorboat },
      { './levels/proto_001.json': level, './levels/proto_002.json': lv2 },
    );
    expect(r.errors.some((e) => e.includes('order 1'))).toBe(true);
  });

  it('makine kademeleri artan sırada olmalı', () => {
    const s = structuredClone(motorboat);
    s.movement.engineOrderRatios.slow = 0.9;
    const r = checkContent({ './ships/motorboat.json': s }, {});
    expect(r.errors.some((e) => e.includes('engineOrderRatios'))).toBe(true);
  });
});
