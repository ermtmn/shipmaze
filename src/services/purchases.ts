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
