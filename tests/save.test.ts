import { describe, expect, it } from 'vitest';
import {
  createNewSave,
  loadSave,
  migrateSave,
  SAVE_KEY,
  SAVE_SCHEMA_VERSION,
  SaveMigrationError,
  writeSave,
  type KeyValueStore,
} from '../src/data/save/save';

class MemoryStore implements KeyValueStore {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

describe('Kayıt göçü (migration)', () => {
  it('güncel sürüm kaydı aynen geçer', () => {
    const s = createNewSave('p1');
    expect(migrateSave(structuredClone(s))).toEqual(s);
  });

  it('v0 prototip kaydını v1e yükseltir ve ilerlemeyi korur', () => {
    const v0 = { playerId: 'eski', completedLevels: ['proto_001', 'proto_001', 7], coins: 120.9 };
    const s = migrateSave(v0);
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(s.playerId).toBe('eski');
    expect(s.completedLevels).toEqual(['proto_001']);
    expect(s.currencies.coins).toBe(120);
    expect(s.unlockedShips).toContain('motorboat');
  });

  it('gelecek sürüm kaydını reddeder (veri kaybı yerine hata)', () => {
    expect(() => migrateSave({ ...createNewSave('p'), schemaVersion: 99 })).toThrow(SaveMigrationError);
  });

  it('nesne olmayan veriyi reddeder', () => {
    expect(() => migrateSave(null)).toThrow(SaveMigrationError);
    expect(() => migrateSave([1, 2])).toThrow(SaveMigrationError);
  });

  it('şemaya uymayan güncel kaydı reddeder', () => {
    expect(() => migrateSave({ ...createNewSave('p'), xp: -1 })).toThrow(SaveMigrationError);
  });
});

describe('Kayıt okuma/yazma', () => {
  it('boş depoda yeni kayıt açar', () => {
    const r = loadSave(new MemoryStore(), () => 'yeni');
    expect(r.save.playerId).toBe('yeni');
    expect(r.recovered).toBe(false);
  });

  it('yaz → oku döngüsü ilerlemeyi korur ve revision artar', () => {
    const store = new MemoryStore();
    const s = createNewSave('p1');
    s.completedLevels.push('proto_001');
    s.stars['proto_001'] = 3;
    const written = writeSave(store, s);
    expect(written.localRevision).toBe(1);
    const back = loadSave(store, () => 'x').save;
    expect(back).toEqual(written);
  });

  it('bozuk kaydı yedekler, sessizce silmez', () => {
    const store = new MemoryStore();
    store.setItem(SAVE_KEY, '{bozuk json');
    const r = loadSave(store, () => 'yeni');
    expect(r.recovered).toBe(true);
    const backups = [...store.data.keys()].filter((k) => k.startsWith(`${SAVE_KEY}.corrupt.`));
    expect(backups).toHaveLength(1);
    expect(store.data.get(backups[0]!)).toBe('{bozuk json');
  });

  it('geçersiz kayıt yazılmaz', () => {
    const store = new MemoryStore();
    const s = createNewSave('p1');
    s.currencies.coins = -1;
    expect(() => writeSave(store, s)).toThrow(SaveMigrationError);
    expect(store.getItem(SAVE_KEY)).toBeNull();
  });
});
