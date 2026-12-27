import { describe, expect, it } from 'vitest';
import { applyOwned, CAPTAIN_PACK_ID, InstantPurchaseService, PRODUCT_IDS } from '../src/services/purchases';

describe('satın alma hakları (D-90, D-110)', () => {
  it('Kaptan Paketi tüm bölümleri açar', () => {
    expect(applyOwned({ unlockAll: false }, new Set([CAPTAIN_PACK_ID]))).toEqual({ unlockAll: true });
  });
  it('boş geri yükleme var olan hakkı geri almaz', () => {
    expect(applyOwned({ unlockAll: true }, new Set())).toEqual({ unlockAll: true });
  });
  it('mağazada tek ürün var; satın alınınca geri yüklenir', async () => {
    expect(PRODUCT_IDS).toEqual([CAPTAIN_PACK_ID]);
    const s = new InstantPurchaseService();
    expect((await s.restore()).size).toBe(0);
    await s.buy(CAPTAIN_PACK_ID);
    expect((await s.restore()).has(CAPTAIN_PACK_ID)).toBe(true);
    expect(await s.price(CAPTAIN_PACK_ID)).toBe('$2.99');
  });
});
