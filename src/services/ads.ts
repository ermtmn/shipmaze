import type { RewardResult } from './adPolicy';

/**
 * Reklam servisi arayüzü. Şimdilik web/test için sahte (fake) uygulama: ekranda "Reklam (test)" kartı gösterir.
 * Gerçek AdMob (UMP + ATT) Faz 6-C'de aynı arayüzle takılır (docs/yayin-plani.md).
 */
export interface AdService {
  showInterstitial(): Promise<boolean>;
  showRewarded(): Promise<RewardResult>;
}

export interface FakeAdText {
  ad: string;
  skip: string;
  closeIn: (n: number) => string;
  rewardIn: (n: number) => string;
}

/** Sahte reklam: geçiş 3 sn sonra kapatılabilir; ödüllü 5 sn sürer, erken kapatılırsa ödül yok. */
export class FakeAdService implements AdService {
  constructor(private host: HTMLElement, private text: () => FakeAdText, private seconds = { interstitial: 3, rewarded: 5 }) {}

  showInterstitial(): Promise<boolean> {
    return this.run(this.seconds.interstitial, false).then(() => true);
  }

  showRewarded(): Promise<RewardResult> {
    return this.run(this.seconds.rewarded, true);
  }

  private run(sec: number, rewarded: boolean): Promise<RewardResult> {
    return new Promise((resolve) => {
      const tx = this.text();
      const el = document.createElement('div');
      el.className = 'fake-ad';
      el.innerHTML = `<div class="fake-ad-card"><b>${tx.ad}</b><span class="fake-ad-t"></span><button class="btn" data-x="close">${tx.skip}</button></div>`;
      this.host.appendChild(el);
      const label = el.querySelector<HTMLElement>('.fake-ad-t')!;
      const btn = el.querySelector<HTMLButtonElement>('[data-x="close"]')!;
      let left = sec;
      const tick = () => {
        label.textContent = left > 0 ? (rewarded ? tx.rewardIn(left) : tx.closeIn(left)) : '';
        btn.disabled = !rewarded && left > 0;
      };
      tick();
      const timer = window.setInterval(() => {
        left--;
        tick();
        if (left <= 0) {
          clearInterval(timer);
          if (rewarded) finish('rewarded');
        }
      }, 1000);
      const finish = (r: RewardResult) => {
        clearInterval(timer);
        el.remove();
        resolve(r);
      };
      btn.addEventListener('click', () => finish(left <= 0 ? 'rewarded' : rewarded ? 'dismissed' : 'rewarded'));
    });
  }
}

/** Testlerde ve geliştirici modunda anında biten reklam. */
export class InstantAdService implements AdService {
  showInterstitial(): Promise<boolean> {
    return Promise.resolve(true);
  }
  showRewarded(): Promise<RewardResult> {
    return Promise.resolve('rewarded');
  }
}
