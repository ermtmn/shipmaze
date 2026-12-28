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
import saveV5 from './fixtures/save_v5.json';
import saveV6 from './fixtures/save_v6.json';
import saveV7 from './fixtures/save_v7.json';
import saveV8 from './fixtures/save_v8.json';
import saveV9 from './fixtures/save_v9.json';
import saveV10 from './fixtures/save_v10.json';
import saveV11 from './fixtures/save_v11.json';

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

  it('v0 prototip kaydını güncel sürüme yükseltir ve ilerlemeyi korur', () => {
    const v0 = { playerId: 'eski', completedLevels: ['proto_001', 'proto_001', 7], coins: 120.9 };
    const s = migrateSave(v0);
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(s.playerId).toBe('eski');
    expect(s.completedLevels).toEqual(['proto_001']);
    expect(s.currencies.coins).toBe(120);
    expect(s.unlockedShips).toContain('bowrider');
  });

  it('v1 kaydı (eğim ayarlı) v2\'ye yükselir: eğim silinir, ilerleme ve ayarlar korunur', () => {
    const v1 = {
      ...createNewSave('eski-oyuncu'),
      schemaVersion: 1,
      completedLevels: ['proto_001', 'proto_002'],
      stars: { proto_001: 3, proto_002: 2 },
      bestScores: { proto_001: 94 },
      unlockedShips: ['motorboat', 'fishing'],
      settings: { ...createNewSave('x').settings, vibration: false, tilt: { neutralDeg: 12.5, sensitivity: 1.8, deadZoneDeg: 2, calibrated: true } },
    };
    const s = migrateSave(v1);
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect('tilt' in s.settings).toBe(false);
    expect(s.settings.vibration).toBe(false);
    expect(s.stars).toEqual({ proto_001: 3, proto_002: 2 });
    expect(s.bestScores.proto_001).toBe(94);
    expect(s.unlockedShips).toEqual(['motorboat', 'fishing']);
  });

  it('v2 kaydı v3\'e yükselir: kaptan adı boş eklenir, ilerleme korunur', () => {
    const v2: Record<string, unknown> = { ...createNewSave('v2-oyuncu'), schemaVersion: 2, completedLevels: ['proto_001'], stars: { proto_001: 2 } };
    delete v2.playerName;
    const s = migrateSave(v2);
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(s.playerName).toBe('');
    expect(s.completedLevels).toEqual(['proto_001']);
    expect(s.stars).toEqual({ proto_001: 2 });
  });

  it('v3 kaydı v4\'e yükselir: sonsuz/günlük kayıtları sıfırdan eklenir', () => {
    const v3: Record<string, unknown> = { ...createNewSave('v3'), schemaVersion: 3, playerName: 'Erman', completedLevels: ['proto_001'] };
    delete v3.endless;
    delete v3.daily;
    const s = migrateSave(v3);
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(s.playerName).toBe('Erman');
    expect(s.endless).toEqual({ bestStreak: 0, bestScore: 0, runs: 0 });
    expect(s.daily.date).toBe('');
  });

  it('v4 kaydı v5\'e yükselir: puanlama isteği henüz gösterilmemiş sayılır', () => {
    const v4: Record<string, unknown> = { ...createNewSave('v4'), schemaVersion: 4, completedLevels: ['proto_001'] };
    delete v4.prompts;
    const s = migrateSave(v4);
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(s.prompts).toEqual({ rateShown: false, privacySeen: false, reminderAsked: false });
    expect(s.completedLevels).toEqual(['proto_001']);
  });

  it('v5 kaydı v6\'ya yükselir: satın alma yok, ilerleme korunur', () => {
    const v5: Record<string, unknown> = { ...createNewSave('v5'), schemaVersion: 5, completedLevels: ['proto_001', 'proto_002'] };
    const s = migrateSave(v5);
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(s).not.toHaveProperty('store');
    expect(s.completedLevels).toEqual(['proto_001', 'proto_002']);
  });

  it('gerçek v5 kayıt dosyası (fixture) yüklenir ve v6 olarak geri yazılır', () => {
    const mem = new Map<string, string>([[SAVE_KEY, JSON.stringify(saveV5)]]);
    const kv: KeyValueStore = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) };
    const { save, recovered } = loadSave(kv, () => 'yeni');
    expect(recovered).toBe(false);
    expect(save.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(save.playerName).toBe('Erman');
    expect(save.stars.proto_001).toBe(3);
    writeSave(kv, save);
    expect(JSON.parse(mem.get(SAVE_KEY)!).schemaVersion).toBe(SAVE_SCHEMA_VERSION);
  });

  it('gerçek v6 kayıt dosyası v7\'ye yükselir: gizlilik bilgisi bir kez gösterilir', () => {
    const mem = new Map<string, string>([[SAVE_KEY, JSON.stringify(saveV6)]]);
    const kv: KeyValueStore = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) };
    const { save, recovered } = loadSave(kv, () => 'yeni');
    expect(recovered).toBe(false);
    expect(save.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(save).not.toHaveProperty('ads');
    expect(save.prompts).toEqual({ rateShown: true, privacySeen: false, reminderAsked: false });
    writeSave(kv, save);
    expect(JSON.parse(mem.get(SAVE_KEY)!).schemaVersion).toBe(SAVE_SCHEMA_VERSION);
  });

  it('gerçek v7 kayıt v8\'e yükselir: dokunulmamış ses düzeyleri yeni varsayılana geçer (D-79)', () => {
    const s = migrateSave(saveV7);
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(s.settings.volumes).toEqual({ music: 0.4, sfx: 0.6, ambient: 0.45, assistant: 0.3 });
  });

  it('v7 → v8: oyuncunun değiştirdiği ses düzeyleri korunur', () => {
    const custom = { ...saveV7, settings: { ...saveV7.settings, volumes: { music: 0, sfx: 1, ambient: 0.6, assistant: 0.9 } } };
    expect(migrateSave(custom).settings.volumes).toEqual({ music: 0, sfx: 1, ambient: 0.6, assistant: 0.9 });
  });

  it('gerçek v8 kayıt güncele yükselir, ilerleme korunur', () => {
    const s = migrateSave(saveV8);
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(s.completedLevels).toEqual(saveV8.completedLevels);
  });

  it('gerçek v9 kayıt v10\'a yükselir: seri 1\'den başlar, boya klasik, hatırlatma kapalı (D-94..D-96)', () => {
    const s = migrateSave(structuredClone(saveV9));
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(s.daily).toEqual({ date: '2026-12-22', best: 88, stars: 2, streak: 1, bestStreak: 1, lastDone: '2026-12-22' });
    expect(s.cosmetics.paint).toBe('classic');
    expect(s.settings.graphics).toBe('auto');
    expect(s.settings.reminders).toBe(false);
    expect(s.completedLevels).toEqual(saveV9.completedLevels);
  });

  it('gerçek v10 kayıt v11\'e yükselir: reklam alanları silinir, ilerleme korunur (D-110)', () => {
    const s = migrateSave(structuredClone(saveV10));
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(s).not.toHaveProperty('ads');
    expect(s.completedLevels).toEqual(saveV10.completedLevels);
    expect(s.daily).toEqual(saveV10.daily);
  });

  it('gerçek v11 kayıt v12\'ye yükselir: satın alma alanı silinir, ilerleme korunur (D-111)', () => {
    const s = migrateSave(structuredClone(saveV11));
    expect(s.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(s).not.toHaveProperty('store');
    expect(s.completedLevels).toEqual(saveV11.completedLevels);
    expect(s.stars).toEqual(saveV11.stars);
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

describe('Aktarma kodu kaydı (D-66)', () => {
  it('kayıt JSON olarak gidip gelince aynen yüklenir', () => {
    const s = { ...createNewSave('eski'), playerName: 'Erman', completedLevels: ['proto_001'], stars: { proto_001: 3 as const } };
    const back = migrateSave(JSON.parse(JSON.stringify(s)));
    expect(back.playerName).toBe('Erman');
    expect(back.stars.proto_001).toBe(3);
  });
});
