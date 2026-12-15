import type { SaveGame } from '../data/types';
import type { Mission } from './mission';

/**
 * Rütbe ve rozetler (D-69, REQ-028). Rütbe toplam yıldızdan (en çok 99 × 3 = 297), rozetler kayıttan ve bölüm
 * sonucundan türetilir. Saf: hem oyun hem testler kullanır. Para/ödül bağlanmaz (ekonomi ertelendi, D-35).
 */
export interface Rank {
  key: string;
  minStars: number;
}

export const RANKS: readonly Rank[] = [
  { key: 'deckhand', minStars: 0 },
  { key: 'sailor', minStars: 10 },
  { key: 'helmsman', minStars: 30 },
  { key: 'boatswain', minStars: 60 },
  { key: 'third_mate', minStars: 100 },
  { key: 'second_mate', minStars: 145 },
  { key: 'chief_mate', minStars: 190 },
  { key: 'captain', minStars: 235 },
  { key: 'master', minStars: 280 },
];

export const totalStars = (s: Pick<SaveGame, 'stars'>): number => Object.values(s.stars).reduce<number>((a, b) => a + b, 0);

export function rankFor(stars: number): { rank: Rank; index: number; next: Rank | null; progress: number } {
  let index = 0;
  for (let i = 0; i < RANKS.length; i++) if (stars >= RANKS[i]!.minStars) index = i;
  const rank = RANKS[index]!;
  const next = RANKS[index + 1] ?? null;
  const progress = next ? (stars - rank.minStars) / (next.minStars - rank.minStars) : 1;
  return { rank, index, next, progress: Math.max(0, Math.min(1, progress)) };
}

export type BadgeId =
  | 'first_voyage' | 'levels_10' | 'levels_25' | 'levels_50' | 'levels_99'
  | 'three_stars' | 'stars_100' | 'night' | 'storm' | 'gold'
  | 'endless_5' | 'daily' | 'fleet_all' | 'flawless' | 'colreg' | 'docking';

export interface BadgeDef {
  id: BadgeId;
  icon: string;
}

export const BADGES: readonly BadgeDef[] = [
  { id: 'first_voyage', icon: '⚓' },
  { id: 'levels_10', icon: '🧭' },
  { id: 'levels_25', icon: '🗺️' },
  { id: 'levels_50', icon: '🛳️' },
  { id: 'levels_99', icon: '👑' },
  { id: 'three_stars', icon: '⭐' },
  { id: 'stars_100', icon: '🌟' },
  { id: 'flawless', icon: '🛡️' },
  { id: 'colreg', icon: '⚖️' },
  { id: 'docking', icon: '🅿️' },
  { id: 'night', icon: '🌙' },
  { id: 'storm', icon: '⛈️' },
  { id: 'gold', icon: '🏆' },
  { id: 'endless_5', icon: '🌊' },
  { id: 'daily', icon: '📅' },
  { id: 'fleet_all', icon: '🚤' },
];

export interface ProgressCtx {
  /** Kayıttaki bölüm kimliğinden kariyer sırası (bilinmiyorsa undefined). */
  orderOf: (levelId: string) => number | undefined;
  /** Oyuncu teknelerinin sayısı. */
  playerShipCount: number;
}

/** Kayıttan anlaşılan rozetler. */
export function saveBadges(s: SaveGame, ctx: ProgressCtx): BadgeId[] {
  const out: BadgeId[] = [];
  const done = s.completedLevels.map(ctx.orderOf).filter((n): n is number => typeof n === 'number');
  const n = new Set(done).size;
  if (n >= 1) out.push('first_voyage');
  if (n >= 10) out.push('levels_10');
  if (n >= 25) out.push('levels_25');
  if (n >= 50) out.push('levels_50');
  if (n >= 99) out.push('levels_99');
  if (Object.values(s.stars).some((x) => x === 3)) out.push('three_stars');
  if (totalStars(s) >= 100) out.push('stars_100');
  if (done.some((o) => o >= 51 && o <= 70)) out.push('night');
  if (done.some((o) => o >= 71 && o <= 90)) out.push('storm');
  if (done.some((o) => o >= 91)) out.push('gold');
  if (s.endless.bestStreak >= 5) out.push('endless_5');
  if (s.daily.stars > 0) out.push('daily');
  if (ctx.playerShipCount > 0 && s.unlockedShips.length >= ctx.playerShipCount) out.push('fleet_all');
  return out;
}

/** Biten görevden anlaşılan rozetler (yalnız başarıda). */
export function missionBadges(m: Mission): BadgeId[] {
  if (m.status !== 'success') return [];
  const out: BadgeId[] = [];
  const zones = Object.keys(m.ship.hpByZone) as (keyof typeof m.ship.hpByZone)[];
  const intact = zones.every((z) => m.state.hp[z] >= m.ship.hpByZone[z] - 1e-6) && m.state.flood <= 0.001;
  if (m.collisions === 0 && m.rescues === 0 && m.revives === 0 && intact) out.push('flawless');
  const recs = m.colreg.records.filter((r) => r.closed);
  if (recs.length >= 2 && recs.every((r) => r.outcome === 'compliant')) out.push('colreg');
  const g = m.level.goal;
  if (g.type === 'dock' && m.metrics.arrivalSpeed !== null && m.metrics.arrivalSpeed <= g.maxSpeedOnArrival * 0.5) out.push('docking');
  return out;
}

/** Kayıtta olmayan yeni rozetleri ekler; yenileri döndürür (sıra BADGES'taki gibi). */
export function awardBadges(s: SaveGame, earned: readonly BadgeId[]): BadgeId[] {
  const have = new Set(s.achievements);
  const fresh = BADGES.map((b) => b.id).filter((id) => earned.includes(id) && !have.has(id));
  if (fresh.length) s.achievements = [...s.achievements, ...fresh];
  return fresh;
}
