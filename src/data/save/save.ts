import type { PlayerSettings, SaveGame } from '../types';
import { validateSave } from '../validate';

/**
 * Yerel kayıt: oluşturma, sürüm göçü (migration) ve doğrulama (şartname §14, §18).
 *
 * Kural: her şema değişikliğinde
 *   1) SAVE_SCHEMA_VERSION bir artırılır,
 *   2) MIGRATIONS'a (eski → yeni) bir adım eklenir,
 *   3) tests/save.test.ts'ye eski sürüm örneği (fixture) eklenir.
 */
export const SAVE_SCHEMA_VERSION = 12;

export const DEFAULT_SETTINGS: PlayerSettings = {
  language: 'tr',
  volumes: { music: 0.4, sfx: 0.6, ambient: 0.45, assistant: 0.3 },
  vibration: true,
  largeText: false,
  colorBlindShapes: false,
  assistantMode: 'basic',
  graphics: 'auto',
  reminders: false,
};

export function createNewSave(playerId: string): SaveGame {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    playerId,
    playerName: '',
    endless: { bestStreak: 0, bestScore: 0, runs: 0 },
    daily: { date: '', best: 0, stars: 0, streak: 0, bestStreak: 0, lastDone: '' },
    cosmetics: { paint: 'classic' },
    prompts: { rateShown: false, privacySeen: false, reminderAsked: false },
    localRevision: 0,
    completedLevels: [],
    stars: {},
    bestScores: {},
    currencies: { coins: 0 },
    unlockedShips: ['bowrider'],
    upgrades: {},
    xp: 0,
    achievements: [],
    settings: structuredClone(DEFAULT_SETTINGS),
    pendingSyncEvents: [],
  };
}

type AnySave = Record<string, unknown>;

/**
 * Sürüm 0: schemaVersion alanı olmayan erken prototip kaydı
 * ({ playerId, completedLevels, coins }). Bu kayıtlar sürüm 1'e yükseltilir.
 */
const MIGRATIONS: Record<number, (s: AnySave) => AnySave> = {
  0: (s) => {
    const base = createNewSave(typeof s.playerId === 'string' && s.playerId ? s.playerId : 'local-player');
    const completed = Array.isArray(s.completedLevels) ? s.completedLevels.filter((x): x is string => typeof x === 'string') : [];
    const coins = typeof s.coins === 'number' && s.coins >= 0 ? Math.floor(s.coins) : 0;
    // v0 → v1 çıktısı: v1 şemasında eğim ayarı vardı; sonraki adım onu kaldırır
    return { ...base, schemaVersion: 1, completedLevels: [...new Set(completed)], currencies: { coins }, settings: { ...base.settings, tilt: { neutralDeg: 0, sensitivity: 1.5, deadZoneDeg: 2, calibrated: false } } } as unknown as AnySave;
  },
  /** v1 → v2 (karar D-02): eğimle dümen kaldırıldı, settings.tilt silinir. Diğer her şey korunur. */
  1: (s) => {
    const settings = { ...(s.settings as Record<string, unknown>) };
    delete settings.tilt;
    return { ...s, schemaVersion: 2, settings };
  },
  /** v2 → v3: kaptan adı (ilk açılış ekranında sorulur). Boş başlar. */
  2: (s) => ({ ...s, schemaVersion: 3, playerName: '' }),
  /** v3 → v4: Sonsuz Deniz ve Günlük Görev kayıtları. */
  3: (s) => ({ ...s, schemaVersion: 4, endless: { bestStreak: 0, bestScore: 0, runs: 0 }, daily: { date: '', best: 0, stars: 0 } }),
  /** v4 → v5: tek seferlik puanlama isteği. Zaten 1. bölümü bitirmiş oyuncuya da bir kez gösterilir. */
  4: (s) => ({ ...s, schemaVersion: 5, prompts: { rateShown: false } }),
  /** v5 → v6: reklam durumu (D-31/D-33). Mevcut oyuncu yeni sayılmaz: ilk oturum muafiyeti geçmiş kabul edilir. */
  5: (s) => ({ ...s, schemaVersion: 6, ads: { removeAds: false, levelsSinceAd: 0, sessions: 1, firstSessionAt: 0 } }),
  /** v6 → v7: ilk açılış gizlilik bilgisi (REQ-037). Mevcut oyuncuya da bir kez gösterilir. */
  6: (s) => ({ ...s, schemaVersion: 7, prompts: { ...(s.prompts as Record<string, unknown>), privacySeen: false } }),
  /**
   * v7 → v8 (D-79): yeni varsayılan ses düzeyleri (müzik 40, efekt 60, ortam 45, uyarı 30).
   * Yalnız oyuncu ayarlara hiç dokunmadıysa (eski varsayılanlar aynen duruyorsa) değiştirilir.
   */
  7: (s) => {
    const settings = { ...(s.settings as Record<string, unknown>) };
    const v = settings.volumes as Record<string, unknown> | undefined;
    const old = { music: 0.7, sfx: 0.8, ambient: 0.6, assistant: 0.9 };
    if (v && (Object.keys(old) as (keyof typeof old)[]).every((k) => v[k] === old[k])) settings.volumes = { ...DEFAULT_SETTINGS.volumes };
    return { ...s, schemaVersion: 8, settings };
  },
  /** v8 → v9 (D-90): Kaptan Paketi hakkı; kimsede yok, App Store'dan geri yüklenir. */
  8: (s) => ({ ...s, schemaVersion: 9, ads: { ...(s.ads as Record<string, unknown>), unlockAll: false } }),
  /** v9 → v10 (D-94..D-96): görüntü kalitesi, hatırlatma, günlük seri ve tekne boyası. Son günü bitirmiş oyuncunun serisi 1'den başlar. */
  9: (s) => {
    const d = s.daily as { date: string; best: number; stars: number };
    const done = d.stars > 0 || d.best > 0 ? 1 : 0;
    return {
      ...s, schemaVersion: 10,
      daily: { ...d, streak: done, bestStreak: done, lastDone: done ? d.date : '' },
      cosmetics: { paint: 'classic' },
      prompts: { ...(s.prompts as Record<string, unknown>), reminderAsked: false },
      settings: { ...(s.settings as Record<string, unknown>), graphics: 'auto', reminders: false },
    };
  },
  /** v10 → v11 (D-110): reklam alanları kalktı; yalnız Kaptan Paketi hakkı `store.unlockAll` olarak taşınır. */
  10: (s) => {
    const { ads, ...rest } = s;
    return { ...rest, schemaVersion: 11, store: { unlockAll: (ads as { unlockAll?: boolean } | undefined)?.unlockAll === true } };
  },
  /** v11 → v12 (D-111): satın alma yok; `store` alanı kalktı. */
  11: (s) => {
    const rest = { ...s };
    delete rest.store;
    return { ...rest, schemaVersion: 12 };
  },
};

export class SaveMigrationError extends Error {}

/** Ham veriyi güncel sürüme yükseltir ve doğrular. Bozuk/gelecek sürüm kayıtları hata fırlatır. */
export function migrateSave(raw: unknown): SaveGame {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SaveMigrationError('Kayıt bir nesne değil');
  }
  let save = raw as AnySave;
  let version = typeof save.schemaVersion === 'number' ? save.schemaVersion : 0;

  if (!Number.isInteger(version) || version < 0) throw new SaveMigrationError(`Geçersiz schemaVersion: ${String(save.schemaVersion)}`);
  if (version > SAVE_SCHEMA_VERSION) {
    throw new SaveMigrationError(`Kayıt daha yeni bir oyun sürümünden (v${version}); bu sürüm v${SAVE_SCHEMA_VERSION} okuyabilir`);
  }
  while (version < SAVE_SCHEMA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new SaveMigrationError(`v${version} → v${version + 1} göç adımı tanımlı değil`);
    save = step(save);
    version += 1;
  }
  const result = validateSave(save);
  if (!result.ok) throw new SaveMigrationError(`Kayıt doğrulanamadı: ${result.errors.join('; ')}`);
  return result.value!;
}

/** localStorage benzeri depolama — testlerde bellek içi sürüm verilir. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SAVE_KEY = 'shipmaze.save';

export function loadSave(store: KeyValueStore, newPlayerId: () => string): { save: SaveGame; recovered: boolean; error?: string } {
  let text: string | null = null;
  try {
    text = store.getItem(SAVE_KEY);
  } catch {
    /* depolama erişilemez (gizli mod vb.) */
  }
  if (!text) return { save: createNewSave(newPlayerId()), recovered: false };
  try {
    return { save: migrateSave(JSON.parse(text)), recovered: false };
  } catch (e) {
    // Bozuk kayıt sessizce silinmez: yedeği saklanır ve kullanıcıya bildirilir.
    try {
      store.setItem(`${SAVE_KEY}.corrupt.${Date.now()}`, text);
    } catch {
      /* yok say */
    }
    return { save: createNewSave(newPlayerId()), recovered: true, error: (e as Error).message };
  }
}

export function writeSave(store: KeyValueStore, save: SaveGame): SaveGame {
  const next: SaveGame = { ...save, localRevision: save.localRevision + 1 };
  const check = validateSave(next);
  if (!check.ok) throw new SaveMigrationError(`Geçersiz kayıt yazılamaz: ${check.errors.join('; ')}`);
  store.setItem(SAVE_KEY, JSON.stringify(next));
  return next;
}
