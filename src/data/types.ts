/**
 * Captain's Challenge: ShipMaze — veri sözleşmeleri (şartname §18).
 *
 * Birimler (VARSAYIM A-01): tüm iç hesaplar SI birimindedir.
 *   uzunluk: metre · hız: m/s · ivme: m/s² · açı: derece · süre: saniye.
 *   Arayüzde hız knot olarak gösterilir (1 kn = 0.514444 m/s).
 * Koordinat sistemi (VARSAYIM A-02): dünya koordinatı metre, +x doğu, +y güney (ekran ile aynı);
 *   heading 0° = kuzey, saat yönünde artar (denizcilik standardı).
 *
 * Bu dosyadaki tipler ile src/data/schemas/*.schema.json birebir eşleşmelidir;
 * tests/schemas.test.ts bunu örnek verilerle doğrular.
 */

/** Oyuncunun kullandığı hızlı tekneler (D-16): 12–20 knot, 10 model. */
export type PlayerShipId = 'bowrider' | 'rib' | 'center_console' | 'cabin_cruiser' | 'pilot_boat' | 'sport_cruiser' | 'patrol_boat' | 'flybridge' | 'trawler_yacht' | 'superyacht';
export const PLAYER_SHIP_IDS: readonly PlayerShipId[] = ['bowrider', 'rib', 'center_console', 'cabin_cruiser', 'pilot_boat', 'sport_cruiser', 'patrol_boat', 'flybridge', 'trawler_yacht', 'superyacht'];
/** Yalnızca trafikte (NPC) ve batık olarak görünen gemiler. */
export type TrafficShipId = 'motorboat' | 'fishing' | 'ferry' | 'cargo' | 'container' | 'tanker' | 'sailboat';
export type ShipId = PlayerShipId | TrafficShipId;
export const SHIP_IDS: readonly ShipId[] = [...PLAYER_SHIP_IDS, 'motorboat', 'fishing', 'ferry', 'cargo', 'container', 'tanker', 'sailboat'];

export type HullZone = 'bow' | 'stern' | 'port' | 'starboard';
export type MassClass = 'light' | 'medium' | 'heavy' | 'very_heavy';
export type CargoType = 'none' | 'fish' | 'passengers_vehicles' | 'general' | 'containers' | 'liquid_bulk';
/** İleri kademeler (gemi verisindeki oranlar bunlar için). */
export type AheadOrder = 'stop' | 'dead_slow' | 'slow' | 'half' | 'full';
/** Geri (tornistan) kademeler: güç ileri kademenin ASTERN_POWER katı, ters yönde. */
export type AsternOrder = 'astern_dead_slow' | 'astern_slow' | 'astern_half' | 'astern_full';
export type EngineOrder = AheadOrder | AsternOrder;
export const ENGINE_ORDERS: readonly AheadOrder[] = ['stop', 'dead_slow', 'slow', 'half', 'full'];
/** Tam geriden tam ileriye tüm kademeler (telgraf sırası). */
export const ALL_ORDERS: readonly EngineOrder[] = ['astern_full', 'astern_half', 'astern_slow', 'astern_dead_slow', 'stop', 'dead_slow', 'slow', 'half', 'full'];
/** Geri yolda pervane verimi ileriye göre düşüktür. */
export const ASTERN_POWER = 0.55;

export interface Vec2 {
  x: number;
  y: number;
}

/** Gemi tipi tanımı — denge değerleri oynanış testleriyle kalibre edilir (şartname §4). */
export interface ShipConfig {
  id: ShipId;
  displayName: { tr: string; en: string };
  /** player: Filo'da görünen, oyuncunun kullandığı tekne; traffic: yalnızca trafik/batık (D-16). */
  role: 'player' | 'traffic';
  /** Yelkenli (COLREG Kural 18: makineli gemi yelkenliye yol verir). */
  sailing?: boolean;
  dimensions: { length: number; beam: number };
  /** Su çekimi (m). Karaya oturma: waterDepth < draft + safetyMargin. */
  draft: number;
  massClass: MassClass;
  movement: {
    /** m/s */
    maxSpeed: number;
    /** m/s² */
    acceleration: number;
    /** m/s² (makine stop iken doğal yavaşlama + ters yol etkisi) */
    deceleration: number;
    /** Makine telgrafı kademesine göre maxSpeed oranı (0..1). */
    engineOrderRatios: Record<AheadOrder, number>;
  };
  rudder: {
    limitDeg: number;
    rateDegSec: number;
    yawGain: number;
    yawDamping: number;
  };
  resistance: {
    /** Rüzgâra maruz yan alan katsayısı (0..1, göreli). */
    windArea: number;
    /** Akıntıdan etkilenme katsayısı (0..1). */
    currentFactor: number;
  };
  hpByZone: Record<HullZone, number>;
  /** Su alma katsayısı (bölge HP 0'a yaklaştıkça saniyede alınan su oranı çarpanı). */
  floodRateByZone: Record<HullZone, number>;
  systems: { engineHP: number; rudderHP: number };
  cargoType: CargoType;
  unlockRule: UnlockRule;
  upgrades: UpgradeTrack[];
}

export type UnlockRule =
  | { type: 'default' }
  | { type: 'level'; levelId: string }
  | { type: 'currency'; coins: number; minRankIndex: number }
  | { type: 'event'; eventId: string };

export type UpgradeKind = 'engine' | 'rudder' | 'hull' | 'maintenance';

export interface UpgradeTrack {
  kind: UpgradeKind;
  /** Her kademe için fiyat ve küçük çarpan; pay-to-win olmaması için çarpanlar sınırlıdır (şema: 1.0–1.15). */
  levels: { cost: number; multiplier: number }[];
}

export type WeatherType = 'clear' | 'rain' | 'fog' | 'strong_wind' | 'rough_sea' | 'storm';
export type WaveState = 'calm' | 'slight' | 'moderate' | 'rough' | 'very_rough';

export interface WeatherKeyframe {
  /** Bölüm başından itibaren saniye. */
  atSec: number;
  type: WeatherType;
  /** 0..1 */
  intensity: number;
  /** Rüzgârın geldiği yön, derece (0 = kuzeyden). */
  direction: number;
  /** m/s */
  windSpeed: number;
  transitionDuration: number;
  visibilityMeters: number;
  waveState: WaveState;
}

export interface CurrentField {
  /** Bu bölgede akıntının aktığı yön (derece) ve hızı (m/s). Bölge yoksa tüm haritaya uygulanır. */
  direction: number;
  speed: number;
  area?: { x: number; y: number; w: number; h: number };
}

export type GoalConfig =
  | { type: 'reach_zone'; zone: { x: number; y: number; radius: number }; maxSpeedOnArrival?: number }
  | { type: 'dock'; zone: { x: number; y: number; radius: number }; headingDeg: number; headingToleranceDeg: number; maxSpeedOnArrival: number };

/** Bölümdeki trafik gemisi (NPC): rota noktaları arasında seyreder, COLREG'e göre davranır (şartname §11). */
export interface TrafficShip {
  id: string;
  shipId: ShipId;
  /** Harita koordinatında rota noktaları (m). */
  route: [number, number][];
  /** İstenen seyir hızı (m/s). */
  speed: number;
  /** Rota sonunda başa dön. */
  loop: boolean;
  /** Bölüm başından bu kadar saniye sonra harekete geçer. */
  startDelaySec: number;
  /** Varsa saat yerine konumla başlar (D-107): oyuncu bu enleme (y) inince yola çıkar. */
  triggerY?: number;
  /** Son noktada durmaz, harita dışına doğru yoluna devam eder (D-108): geçen gemi kanalın ortasında park etmesin. */
  through?: boolean;
}

export interface LevelConfig {
  id: string;
  /** Sıralama numarası (kariyer 1..100). */
  order: number;
  title: { tr: string; en: string };
  mapId: string;
  shipIds: ShipId[];
  spawn: { x: number; y: number; headingDeg: number; engineOrder: EngineOrder };
  goal: GoalConfig;
  weatherTimeline: WeatherKeyframe[];
  currents: CurrentField[];
  /** COLREG senaryo etiketi (müfredat takibi için); yoksa null. */
  trafficScenario: string | null;
  /** Trafik gemileri (isteğe bağlı). */
  traffic?: TrafficShip[];
  /** Günün saati (Faz 4): gece seyir fenerleriyle COLREG; yoksa gündüz. */
  timeOfDay?: TimeOfDay;
  timeTarget: { parSec: number; goldSec: number; failAfterSec: number | null };
  scoringProfile: { includesColreg: boolean };
  tutorialHints: { atSec: number; textKey: string }[];
}

export type TimeOfDay = 'day' | 'dusk' | 'night';

export type MapAreaKind = 'land' | 'pier' | 'rock' | 'shoal' | 'wreck';

/**
 * Harita nesneleri (D-12): yolda kalmış (sürüklenmiyor, demirli/arızalı) tekne ve kaya adacık üstünde deniz feneri.
 * WorldMap bunları sert engel alanına çevirir: tekne → 'wreck' (derinliği değiştirmez), fener → küçük 'rock' adacık.
 */
export type MapPropType = 'wreck' | 'lighthouse';
export interface MapProp {
  type: MapPropType;
  x: number;
  y: number;
  /** Teknenin baş yönü (°). */
  headingDeg?: number;
  /** Yolda kalmış teknenin modeli. */
  shipId?: 'motorboat' | 'fishing';
}

/**
 * Harita alanı (metre cinsinden poligon).
 *  - land: kara; kıyıya yaklaştıkça derinlik shoreSlope ile azalır.
 *  - pier: iskele/mendirek; dikey duvar, yanı derin, sert çarpışma.
 *  - rock: kayalık; dik kenarlı, sert çarpışma.
 *  - shoal: sığlık; içinde sabit `depth`, kenarda yumuşak geçiş.
 */
export interface MapArea {
  kind: MapAreaKind;
  points: [number, number][];
  /** Yalnızca shoal için: metre. */
  depth?: number;
}

export type BuoyType = 'port' | 'starboard' | 'safe_water' | 'isolated_danger' | 'north' | 'south' | 'east' | 'west';

export interface Buoy {
  x: number;
  y: number;
  type: BuoyType;
}

/** Gerçek coğrafyadan esinlenen özgün harita; navigasyon amaçlı değildir (şartname §7). */
export interface MapConfig {
  id: string;
  name: { tr: string; en: string };
  size: { w: number; h: number };
  /** Açık sudaki derinlik (m). */
  waterDepth: number;
  /** Kıyıdan uzaklaştıkça metre başına derinlik artışı (m/m). */
  shoreSlope: number;
  areas: MapArea[];
  buoys: Buoy[];
  /** Yolda kalmış tekneler ve deniz fenerleri (isteğe bağlı). */
  props?: MapProp[];
}

export type AssistantMode = 'off' | 'basic' | 'full';

export interface PlayerSettings {
  language: 'tr' | 'en';
  volumes: { music: number; sfx: number; ambient: number; assistant: number };
  vibration: boolean;
  largeText: boolean;
  colorBlindShapes: boolean;
  assistantMode: AssistantMode;
  /** Görüntü kalitesi (D-94): telefon yetişmezse kendisi kısar / hep yüksek / pil tasarrufu. */
  graphics: 'auto' | 'high' | 'saver';
  /** Günlük görev hatırlatma bildirimi (D-96); oyuncu açmadan kapalıdır. */
  reminders: boolean;
}

export interface SyncEvent {
  /** Idempotency anahtarı — aynı eventId sunucuda ikinci kez işlenmez (şartname §14). */
  eventId: string;
  type: 'level_complete' | 'reward_granted' | 'purchase' | 'settings_changed';
  createdAt: string;
  gameVersion: string;
  payload: Record<string, unknown>;
}

export interface SaveGame {
  schemaVersion: number;
  playerId: string;
  /** Oyuncunun seçtiği kaptan adı (sıralama listesinde görünecek; boş = henüz seçilmedi). */
  playerName: string;
  /** Sonsuz Deniz rekorları (kayıt v4). */
  endless: { bestStreak: number; bestScore: number; runs: number };
  /** Günlük görev: son oynanan gün (YYYY-AA-GG) ve o günün en iyisi. */
  daily: { date: string; best: number; stars: 0 | 1 | 2 | 3; streak: number; bestStreak: number; lastDone: string };
  /** Seçili tekne boyası (D-95). */
  cosmetics: { paint: string };
  /** Tek seferlik istemler: puanlama isteği gösterildi mi (v5), ilk açılış gizlilik bilgisi okundu mu (v7). */
  prompts: { rateShown: boolean; privacySeen: boolean; reminderAsked: boolean };
  /**
   * Reklam durumu (kayıt v6, D-31/D-33): reklam kaldırma satın alındı mı, son geçiş reklamından beri tamamlanan
   * bölüm, uygulama açılış sayısı ve ilk açılış zamanı (ms).
   */
  /** removeAds: reklamsız; unlockAll: Kaptan Paketi ile tüm kariyer bölümleri açık (D-90). */
  ads: { removeAds: boolean; unlockAll: boolean; levelsSinceAd: number; sessions: number; firstSessionAt: number };
  /** Her yerel değişiklikte +1; çakışma çözümünde kullanılır. */
  localRevision: number;
  completedLevels: string[];
  stars: Record<string, 0 | 1 | 2 | 3>;
  bestScores: Record<string, number>;
  currencies: { coins: number };
  unlockedShips: ShipId[];
  upgrades: Partial<Record<ShipId, Partial<Record<UpgradeKind, number>>>>;
  xp: number;
  achievements: string[];
  settings: PlayerSettings;
  pendingSyncEvents: SyncEvent[];
}

export type EventType =
  | 'session_start'
  | 'level_start'
  | 'collision'
  | 'grounding'
  | 'damage'
  | 'system_failure'
  | 'colreg_warning'
  | 'colreg_violation'
  | 'goal_reached'
  | 'level_failed'
  | 'level_complete'
  | 'rescue'
  | 'revive';

export interface EventLogEntry {
  eventId: string;
  sessionId: string;
  /** Simülasyon zamanı (saniye) — deterministik tekrar (replay) için gerçek saat yerine. */
  timestamp: number;
  type: EventType;
  entityIds: string[];
  position: Vec2;
  details: Record<string, unknown>;
}
