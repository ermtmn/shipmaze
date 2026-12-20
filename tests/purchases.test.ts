import { describe, expect, it } from 'vitest';
import { applyOwned, CAPTAIN_PACK_ID, InstantPurchaseService, REMOVE_ADS_ID } from '../src/services/purchases';

const base = { removeAds: false, unlockAll: false, levelsSinceAd: 2, sessions: 3, firstSessionAt: 0 };

describe('satın alma hakları (D-90)', () => {
  it('Kaptan Paketi tüm bölümleri açar ve reklamları kaldırır', () => {
    expect(applyOwned(base, new Set([CAPTAIN_PACK_ID]))).toEqual({ ...base, removeAds: true, unlockAll: true });
  });
  it('yalnız reklam kaldırma bölümleri açmaz', () => {
    expect(applyOwned(base, new Set([REMOVE_ADS_ID]))).toEqual({ ...base, removeAds: true, unlockAll: false });
  });
  it('boş geri yükleme var olan hakları geri almaz', () => {
    const had = { ...base, removeAds: true, unlockAll: true };
    expect(applyOwned(had, new Set())).toEqual(had);
  });
  it('anında satın alan servis ürünleri ayrı ayrı tutar', async () => {
    const s = new InstantPurchaseService();
    expect((await s.restore()).size).toBe(0);
    await s.buy(CAPTAIN_PACK_ID);
    const owned = await s.restore();
    expect(owned.has(CAPTAIN_PACK_ID)).toBe(true);
    expect(owned.has(REMOVE_ADS_ID)).toBe(false);
    expect(await s.price(CAPTAIN_PACK_ID)).toBe('$2.99');
  });
});
