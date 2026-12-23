import type { SaveGame } from '../data/types';
import { RANKS, rankFor, totalStars } from './progress';

/**
 * Tekne boyaları (D-95): rütbe ve günlük seri ödülü. Yalnız görünüş; hız ya da puan etkisi yoktur, satılmaz.
 * Açık olup olmadığı kayıttan türetilir (ayrı liste tutulmaz), kayıtta yalnız seçili boya durur.
 */
export interface Livery {
  id: string;
  /** Borda rengi; boş = teknenin kendi rengi. */
  top?: string;
  stripe?: string;
  need: { rank: number } | { streak: number } | null;
}

export const LIVERIES: readonly Livery[] = [
  { id: 'classic', need: null },
  { id: 'sky', top: '#7DB9DC', stripe: '#FFFFFF', need: { rank: 1 } },
  { id: 'sand', top: '#D8BE8C', stripe: '#6E4A26', need: { rank: 2 } },
  { id: 'mint', top: '#74BDA0', stripe: '#F4F1EA', need: { rank: 3 } },
  { id: 'red', top: '#B3262E', stripe: '#F4F1EA', need: { rank: 4 } },
  { id: 'navy', top: '#16365C', stripe: '#D9B24C', need: { rank: 5 } },
  { id: 'graphite', top: '#3A4047', stripe: '#E8702A', need: { rank: 6 } },
  { id: 'emerald', top: '#0F5A45', stripe: '#D9B24C', need: { rank: 7 } },
  { id: 'gold', top: '#C7962F', stripe: '#14304F', need: { rank: 8 } },
  { id: 'coral', top: '#E8705A', stripe: '#FFFFFF', need: { streak: 3 } },
  { id: 'turquoise', top: '#17A2A8', stripe: '#FFFFFF', need: { streak: 7 } },
  { id: 'violet', top: '#5B4B9A', stripe: '#E9E2FF', need: { streak: 14 } },
  { id: 'black_gold', top: '#17191D', stripe: '#D9B24C', need: { streak: 30 } },
];

export const STREAK_STEPS = LIVERIES.flatMap((l) => (l.need && 'streak' in l.need ? [l.need.streak] : []));

type Src = Pick<SaveGame, 'stars' | 'daily'>;

export function liveryOpen(l: Livery, s: Src): boolean {
  if (!l.need) return true;
  return 'rank' in l.need ? rankFor(totalStars(s)).index >= l.need.rank : s.daily.bestStreak >= l.need.streak;
}

export const openLiveries = (s: Src): string[] => LIVERIES.filter((l) => liveryOpen(l, s)).map((l) => l.id);

/** Kayıtta seçili boya; bilinmiyor ya da kilitliyse klasik. */
export function activeLivery(s: Src & Pick<SaveGame, 'cosmetics'>): Livery {
  const l = LIVERIES.find((x) => x.id === s.cosmetics.paint);
  return l && liveryOpen(l, s) ? l : LIVERIES[0]!;
}

export const rankLivery = (rankIndex: number): Livery | undefined => LIVERIES.find((l) => l.need && 'rank' in l.need && l.need.rank === rankIndex);
export const rankKeyOf = (l: Livery): string | null => (l.need && 'rank' in l.need ? (RANKS[l.need.rank]?.key ?? null) : null);

/** Sıradaki seri ödülü (kazanılmamış en küçük adım). */
export function nextStreakReward(s: Src): { livery: Livery; days: number } | null {
  for (const l of LIVERIES) if (l.need && 'streak' in l.need && s.daily.bestStreak < l.need.streak) return { livery: l, days: l.need.streak };
  return null;
}
