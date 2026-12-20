/**
 * Uygulama içi satın alma (REQ-036, D-33, D-90): iki tüketilmeyen ürün.
 * - "Reklamları kaldır" (0,99 $)
 * - "Kaptan Paketi" (2,99 $): tüm kariyer bölümlerini açar ve reklamları da kaldırır.
 * Web/test için sahte servis; gerçek StoreKit aynı arayüzle (NativePurchaseService).
 */
export const REMOVE_ADS_ID = 'com.azaleasan.shipmaze.removeads';
export const CAPTAIN_PACK_ID = 'com.azaleasan.shipmaze.captainpack';
export type ProductId = typeof REMOVE_ADS_ID | typeof CAPTAIN_PACK_ID;
export const PRODUCT_IDS: readonly ProductId[] = [REMOVE_ADS_ID, CAPTAIN_PACK_ID];
/** Mağaza fiyatı alınamazsa gösterilen fiyat. */
export const FALLBACK_PRICE: Record<ProductId, string> = { [REMOVE_ADS_ID]: '$0.99', [CAPTAIN_PACK_ID]: '$2.99' };

export type BuyResult = 'purchased' | 'cancelled' | 'failed';

export interface PurchaseService {
  /** Mağazanın yerel para birimiyle fiyat metni (ör. "₺39,99"); bilinmiyorsa null. */
  price(id: ProductId): Promise<string | null>;
  buy(id: ProductId): Promise<BuyResult>;
  /** Daha önce satın alınmış ürünler (cihaz değişimi / yeniden kurulum). */
  restore(): Promise<Set<ProductId>>;
}

/** Sahip olunan ürünlerin oyundaki karşılığı (saf): paket reklamları da kaldırır. Haklar geri alınmaz. */
export function applyOwned<T extends { removeAds: boolean; unlockAll: boolean }>(ads: T, owned: ReadonlySet<string>): T {
  const pack = owned.has(CAPTAIN_PACK_ID);
  return { ...ads, removeAds: ads.removeAds || pack || owned.has(REMOVE_ADS_ID), unlockAll: ads.unlockAll || pack };
}

export interface FakeBuyText {
  title: string;
  body: (price: string) => string;
  buy: string;
  cancel: string;
}

/** Sahte mağaza: onay penceresi gösterir; geri yükleme yerelde saklanan sahte makbuzlara bakar. */
export class FakePurchaseService implements PurchaseService {
  private owned = new Set<ProductId>();
  constructor(private host: HTMLElement, private text: () => FakeBuyText, private store: Pick<Storage, 'getItem' | 'setItem'> | null = null) {
    try {
      const raw = this.store?.getItem('shipmaze.fakeReceipt') ?? '';
      const ids = raw.startsWith('[') ? (JSON.parse(raw) as string[]) : raw ? [raw] : [];
      for (const id of ids) if ((PRODUCT_IDS as readonly string[]).includes(id)) this.owned.add(id as ProductId);
    } catch {
      /* yok say */
    }
  }

  price(id: ProductId): Promise<string | null> {
    return Promise.resolve(FALLBACK_PRICE[id]);
  }

  buy(id: ProductId): Promise<BuyResult> {
    return new Promise((resolve) => {
      const tx = this.text();
      const el = document.createElement('div');
      el.className = 'fake-ad';
      el.innerHTML = `<div class="fake-ad-card"><b>${tx.title}</b><span>${tx.body(FALLBACK_PRICE[id])}</span>
        <button class="btn primary" data-x="buy">${tx.buy}</button><button class="btn ghost" data-x="cancel">${tx.cancel}</button></div>`;
      this.host.appendChild(el);
      const done = (r: BuyResult) => {
        el.remove();
        if (r === 'purchased') {
          this.owned.add(id);
          try {
            this.store?.setItem('shipmaze.fakeReceipt', JSON.stringify([...this.owned]));
          } catch {
            /* yok say */
          }
        }
        resolve(r);
      };
      el.querySelector('[data-x="buy"]')!.addEventListener('click', () => done('purchased'));
      el.querySelector('[data-x="cancel"]')!.addEventListener('click', () => done('cancelled'));
    });
  }

  restore(): Promise<Set<ProductId>> {
    return Promise.resolve(new Set(this.owned));
  }
}

/** Testlerde anında satın alan servis. */
export class InstantPurchaseService implements PurchaseService {
  private owned = new Set<ProductId>();
  price(id: ProductId): Promise<string | null> {
    return Promise.resolve(FALLBACK_PRICE[id]);
  }
  buy(id: ProductId): Promise<BuyResult> {
    this.owned.add(id);
    return Promise.resolve('purchased');
  }
  restore(): Promise<Set<ProductId>> {
    return Promise.resolve(new Set(this.owned));
  }
}

/**
 * Gerçek App Store satın alma (D-71): @capgo/native-purchases (StoreKit 2). Ürün App Store Connect'te
 * "Remove Ads" (tüketilmeyen). Ücretli Uygulamalar Sözleşmesi onaylanana kadar mağaza ürünü döndürmez:
 * fiyat null, satın alma 'failed' olur.
 */
export class NativePurchaseService implements PurchaseService {
  private mod: Promise<typeof import('@capgo/native-purchases')> | null = null;
  private load() {
    return (this.mod ??= import('@capgo/native-purchases'));
  }

  async price(id: ProductId): Promise<string | null> {
    try {
      const { NativePurchases, PURCHASE_TYPE } = await this.load();
      const r = await NativePurchases.getProduct({ productIdentifier: id, productType: PURCHASE_TYPE.INAPP });
      return r.product?.priceString ?? null;
    } catch {
      return null;
    }
  }

  async buy(id: ProductId): Promise<BuyResult> {
    try {
      const { NativePurchases, PURCHASE_TYPE } = await this.load();
      const tx = await NativePurchases.purchaseProduct({ productIdentifier: id, productType: PURCHASE_TYPE.INAPP, quantity: 1 });
      return tx.productIdentifier === id && !tx.revocationDate && !tx.verificationError ? 'purchased' : 'failed';
    } catch (e) {
      const msg = String((e as { message?: string; code?: string }).message ?? (e as { code?: string }).code ?? e).toLowerCase();
      return /cancel|iptal/.test(msg) ? 'cancelled' : 'failed';
    }
  }

  async restore(): Promise<Set<ProductId>> {
    try {
      const { NativePurchases, PURCHASE_TYPE } = await this.load();
      await NativePurchases.restorePurchases().catch(() => undefined);
      return await this.owned(NativePurchases, PURCHASE_TYPE.INAPP);
    } catch {
      return new Set();
    }
  }

  /** Açılışta sessiz kontrol: satın alınmış ürünler (başka cihazdan / yeniden kurulumdan). */
  async check(): Promise<Set<ProductId>> {
    try {
      const { NativePurchases, PURCHASE_TYPE } = await this.load();
      return await this.owned(NativePurchases, PURCHASE_TYPE.INAPP);
    } catch {
      return new Set();
    }
  }

  private async owned(np: (typeof import('@capgo/native-purchases'))['NativePurchases'], type: (typeof import('@capgo/native-purchases'))['PURCHASE_TYPE']['INAPP']): Promise<Set<ProductId>> {
    const r = await np.getPurchases({ productType: type, onlyCurrentEntitlements: true });
    const out = new Set<ProductId>();
    for (const p of r.purchases) if (!p.revocationDate && (PRODUCT_IDS as readonly string[]).includes(p.productIdentifier)) out.add(p.productIdentifier as ProductId);
    return out;
  }
}
