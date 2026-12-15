/**
 * Uygulama içi satın alma (REQ-036, D-33): tek ürün, tüketilmeyen "reklamları kaldır".
 * Şimdilik web/test için sahte servis; gerçek StoreKit eklentisi Faz 6-C'de aynı arayüzle takılır.
 */
export const REMOVE_ADS_ID = 'com.azaleasan.shipmaze.removeads';

export type BuyResult = 'purchased' | 'cancelled' | 'failed';

export interface PurchaseService {
  /** Mağazanın yerel para birimiyle fiyat metni (ör. "₺39,99"); bilinmiyorsa null. */
  price(): Promise<string | null>;
  buy(): Promise<BuyResult>;
  /** Daha önce satın alınmış mı (cihaz değişimi / yeniden kurulum). */
  restore(): Promise<boolean>;
}

export interface FakeBuyText {
  title: string;
  body: (price: string) => string;
  buy: string;
  cancel: string;
}

/** Sahte mağaza: onay penceresi gösterir; geri yükleme yerelde saklanan sahte makbuza bakar. */
export class FakePurchaseService implements PurchaseService {
  private owned = false;
  constructor(private host: HTMLElement, private text: () => FakeBuyText, private store: Pick<Storage, 'getItem' | 'setItem'> | null = null) {
    try {
      this.owned = this.store?.getItem('shipmaze.fakeReceipt') === REMOVE_ADS_ID;
    } catch {
      /* yok say */
    }
  }

  price(): Promise<string | null> {
    return Promise.resolve('$0.99');
  }

  buy(): Promise<BuyResult> {
    return new Promise((resolve) => {
      const tx = this.text();
      const el = document.createElement('div');
      el.className = 'fake-ad';
      el.innerHTML = `<div class="fake-ad-card"><b>${tx.title}</b><span>${tx.body('$0.99')}</span>
        <button class="btn primary" data-x="buy">${tx.buy}</button><button class="btn ghost" data-x="cancel">${tx.cancel}</button></div>`;
      this.host.appendChild(el);
      const done = (r: BuyResult) => {
        el.remove();
        if (r === 'purchased') {
          this.owned = true;
          try {
            this.store?.setItem('shipmaze.fakeReceipt', REMOVE_ADS_ID);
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

  restore(): Promise<boolean> {
    return Promise.resolve(this.owned);
  }
}

/** Testlerde anında satın alan servis. */
export class InstantPurchaseService implements PurchaseService {
  private owned = false;
  price(): Promise<string | null> {
    return Promise.resolve('$0.99');
  }
  buy(): Promise<BuyResult> {
    this.owned = true;
    return Promise.resolve('purchased');
  }
  restore(): Promise<boolean> {
    return Promise.resolve(this.owned);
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

  async price(): Promise<string | null> {
    try {
      const { NativePurchases, PURCHASE_TYPE } = await this.load();
      const r = await NativePurchases.getProduct({ productIdentifier: REMOVE_ADS_ID, productType: PURCHASE_TYPE.INAPP });
      return r.product?.priceString ?? null;
    } catch {
      return null;
    }
  }

  async buy(): Promise<BuyResult> {
    try {
      const { NativePurchases, PURCHASE_TYPE } = await this.load();
      const tx = await NativePurchases.purchaseProduct({ productIdentifier: REMOVE_ADS_ID, productType: PURCHASE_TYPE.INAPP, quantity: 1 });
      return tx.productIdentifier === REMOVE_ADS_ID && !tx.revocationDate && !tx.verificationError ? 'purchased' : 'failed';
    } catch (e) {
      const msg = String((e as { message?: string; code?: string }).message ?? (e as { code?: string }).code ?? e).toLowerCase();
      return /cancel|iptal/.test(msg) ? 'cancelled' : 'failed';
    }
  }

  async restore(): Promise<boolean> {
    try {
      const { NativePurchases, PURCHASE_TYPE } = await this.load();
      await NativePurchases.restorePurchases().catch(() => undefined);
      return await this.owned(NativePurchases, PURCHASE_TYPE.INAPP);
    } catch {
      return false;
    }
  }

  /** Açılışta sessiz kontrol: satın alınmış mı (başka cihazdan / yeniden kurulumdan). */
  async check(): Promise<boolean> {
    try {
      const { NativePurchases, PURCHASE_TYPE } = await this.load();
      return await this.owned(NativePurchases, PURCHASE_TYPE.INAPP);
    } catch {
      return false;
    }
  }

  private async owned(np: (typeof import('@capgo/native-purchases'))['NativePurchases'], type: (typeof import('@capgo/native-purchases'))['PURCHASE_TYPE']['INAPP']): Promise<boolean> {
    const r = await np.getPurchases({ productType: type, onlyCurrentEntitlements: true });
    return r.purchases.some((p) => p.productIdentifier === REMOVE_ADS_ID && !p.revocationDate);
  }
}
