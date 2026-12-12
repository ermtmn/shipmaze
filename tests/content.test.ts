import { describe, expect, it } from 'vitest';
import { checkContent, loadContent } from '../src/data/content';
import motorboat from '../src/data/ships/motorboat.json';
// Doğrulayıcı testleri sabit küçük koy haritasıyla çalışır (bölüm 1 içerik olarak değişebilir)
import level from './fixtures/level_cove.json';
import cove from '../src/data/maps/map_cove.json';

const ships = { './ships/motorboat.json': motorboat };
const maps = { './maps/map_cove.json': cove };

describe('Oyun içeriği doğrulayıcı — tüm dosyalar, geçilebilirlik dahil (T11)', () => {
  const report = loadContent({ deep: true });

  it('hiç içerik hatası yok', () => {
    expect(report.errors).toEqual([]);
  });

  it('en az bir gemi, harita ve seviye var', () => {
    expect(report.ships.length).toBeGreaterThan(0);
    expect(report.maps.length).toBeGreaterThan(0);
    expect(report.levels.length).toBeGreaterThanOrEqual(3);
  });
});

describe('Çapraz kontroller', () => {
  it('seviyede tanımsız gemi yakalanır', () => {
    const lv = { ...structuredClone(level), shipIds: ['tanker'] };
    const r = checkContent({ ships, maps, levels: { './levels/proto_001.json': lv } });
    expect(r.errors.some((e) => e.includes('tanımsız gemi: tanker'))).toBe(true);
  });

  it('tanımsız harita yakalanır', () => {
    const lv = { ...structuredClone(level), mapId: 'map_yok' };
    const r = checkContent({ ships, maps, levels: { './levels/proto_001.json': lv } });
    expect(r.errors.some((e) => e.includes('tanımsız harita'))).toBe(true);
  });

  it('dosya adı ile id uyuşmazlığı yakalanır', () => {
    const r = checkContent({ ships: { './ships/tekne.json': motorboat }, levels: {} });
    expect(r.errors.some((e) => e.includes('dosya adı id ile aynı'))).toBe(true);
  });

  it('goldSec > parSec yakalanır', () => {
    const lv = structuredClone(level);
    lv.timeTarget.goldSec = 999;
    const r = checkContent({ ships, maps, levels: { './levels/proto_001.json': lv } });
    expect(r.errors.some((e) => e.includes('goldSec'))).toBe(true);
  });

  it('aynı order numarası iki kez kullanılamaz', () => {
    const lv2 = { ...structuredClone(level), id: 'proto_002' };
    const r = checkContent({ ships, maps, levels: { './levels/proto_001.json': level, './levels/proto_002.json': lv2 } });
    expect(r.errors.some((e) => e.includes('order 1'))).toBe(true);
  });

  it('makine kademeleri artan sırada olmalı', () => {
    const s = structuredClone(motorboat);
    s.movement.engineOrderRatios.slow = 0.9;
    const r = checkContent({ ships: { './ships/motorboat.json': s }, levels: {} });
    expect(r.errors.some((e) => e.includes('engineOrderRatios'))).toBe(true);
  });

  it('karaya başlatılan seviye yakalanır', () => {
    const lv = structuredClone(level);
    lv.spawn.x = 5;
    lv.spawn.y = 150;
    const r = checkContent({ ships, maps, levels: { './levels/proto_001.json': lv } });
    expect(r.errors.some((e) => e.includes('sığ suda'))).toBe(true);
  });

  it('çözümsüz harita yakalanır: hedefi sığlıkla kapatılmış koy', () => {
    const blocked = structuredClone(cove);
    // Koyun ağzını tamamen kapatan bir sığlık ekle
    blocked.areas.push({ kind: 'shoal', depth: 0.3, points: [[20, 30], [140, 30], [140, 45], [20, 45]] });
    const r = checkContent({ ships, maps: { './maps/map_cove.json': blocked }, levels: { './levels/proto_001.json': level } }, { deep: true });
    expect(r.errors.some((e) => e.includes('güvenli rota yok'))).toBe(true);
  });
});
