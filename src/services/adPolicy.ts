/**
 * Reklam kuralları (şartname §15, REQ-034/035, D-31/D-33). Saf fonksiyonlar: test edilebilir, SDK'dan bağımsız.
 * - Geçiş reklamı yalnız bölüm sonu ekranından çıkarken (doğal ara), seyir sırasında asla.
 * - Hedef sıklık 3–5 tamamlanan bölümde bir: burada 4.
 * - İlk oturumda ve kariyerin ilk 5 bölümünde gösterilmez.
 * - Reklam kaldırma satın alındıysa hiç gösterilmez; ödüllü "devam et" reklamsız ve ücretsiz olur.
 */
export const AD_EVERY_LEVELS = 4;
export const AD_FREE_CAREER_LEVELS = 5;

export interface AdState {
  removeAds: boolean;
  levelsSinceAd: number;
  sessions: number;
}

export interface AdMoment {
  /** Kariyer bölümünün sırası (kariyer dışı kiplerde null). */
  careerOrder: number | null;
}

/** Bir bölüm başarıyla tamamlandı: sayaç artar (satın alma varsa sayılmaz). */
export function countCompletedLevel<T extends AdState>(s: T): T {
  return s.removeAds ? s : { ...s, levelsSinceAd: s.levelsSinceAd + 1 };
}

/** Sonuç ekranından çıkarken geçiş reklamı gösterilmeli mi? */
export function shouldShowInterstitial(s: AdState, at: AdMoment): boolean {
  if (s.removeAds) return false;
  if (s.sessions <= 1) return false;
  if (at.careerOrder !== null && at.careerOrder <= AD_FREE_CAREER_LEVELS) return false;
  return s.levelsSinceAd >= AD_EVERY_LEVELS;
}

/** Geçiş reklamı gösterildi: sayaç sıfırlanır. */
export function afterInterstitial<T extends AdState>(s: T): T {
  return { ...s, levelsSinceAd: 0 };
}

/** "Devam et" için reklam gerekir mi (satın alan oyuncu reklamsız devam eder). */
export function continueNeedsAd(s: AdState): boolean {
  return !s.removeAds;
}

/** Ödül yalnız reklam sonuna kadar izlendiyse verilir (tekil ödül, REQ-035). */
export type RewardResult = 'rewarded' | 'dismissed' | 'unavailable';
export function rewardGranted(r: RewardResult): boolean {
  return r === 'rewarded';
}
