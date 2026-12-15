import type { RewardResult } from './adPolicy';
import type { AdService } from './ads';

/**
 * Gerçek reklam servisi (iOS/Android, Google AdMob + UMP izin penceresi + Apple ATT) — D-61.
 * Sıra: UMP (AB/UK/İsviçre izin formu) → ATT (iOS izleme izni) → SDK başlat → reklam yükle.
 * Canlı reklam birimleri yalnız `VITE_ADS_LIVE=1` ile derlenen mağaza sürümünde; TestFlight ve geliştirme
 * derlemelerinde Google'ın herkese açık test birimleri kullanılır (geçersiz trafik cezası riski yok).
 */
export const ADS_LIVE = import.meta.env.VITE_ADS_LIVE === '1';
const LIVE = ADS_LIVE;
export const AD_UNITS = LIVE
  ? { interstitial: 'ca-app-pub-7404929487301539/5698838095', rewarded: 'ca-app-pub-7404929487301539/1404369869' }
  : { interstitial: 'ca-app-pub-3940256099942544/4411468910', rewarded: 'ca-app-pub-3940256099942544/1712485313' };

type AdMobMod = typeof import('@capacitor-community/admob');

export class AdMobService implements AdService {
  private mod: AdMobMod | null = null;
  private ready: Promise<boolean> | null = null;
  private interstitialLoaded = false;
  private rewardedLoaded = false;
  private privacyFormRequired = false;

  /** İzinleri sor ve SDK'yı başlat; tekrar çağrılırsa aynı sözü döndürür. Reklam istenemiyorsa false. */
  start(): Promise<boolean> {
    return (this.ready ??= this.init());
  }

  private async init(): Promise<boolean> {
    try {
      this.mod = await import('@capacitor-community/admob');
      const { AdMob, AdmobConsentStatus, MaxAdContentRating } = this.mod;
      let info = await AdMob.requestConsentInfo();
      if (info.status === AdmobConsentStatus.REQUIRED && info.isConsentFormAvailable) info = await AdMob.showConsentForm();
      this.privacyFormRequired = String(info.privacyOptionsRequirementStatus) === 'REQUIRED';
      const att = await AdMob.trackingAuthorizationStatus();
      if (att.status === 'notDetermined') await AdMob.requestTrackingAuthorization();
      if (!info.canRequestAds) return false;
      await AdMob.initialize({ maxAdContentRating: MaxAdContentRating.ParentalGuidance });
      void this.preload();
      return true;
    } catch {
      return false;
    }
  }

  private async preload(): Promise<void> {
    const { AdMob } = this.mod!;
    if (!this.interstitialLoaded) {
      try {
        await AdMob.prepareInterstitial({ adId: AD_UNITS.interstitial });
        this.interstitialLoaded = true;
      } catch {
        /* yüklenemedi: gösterme */
      }
    }
    if (!this.rewardedLoaded) {
      try {
        await AdMob.prepareRewardVideoAd({ adId: AD_UNITS.rewarded });
        this.rewardedLoaded = true;
      } catch {
        /* yüklenemedi */
      }
    }
  }

  /** Ayarlar → Reklam izinleri: UMP gizlilik seçenekleri formu. Form gerekmiyorsa false. */
  async showPrivacyOptions(): Promise<boolean> {
    await this.start();
    if (!this.mod || !this.privacyFormRequired) return false;
    try {
      await this.mod.AdMob.showPrivacyOptionsForm();
      return true;
    } catch {
      return false;
    }
  }

  async showInterstitial(): Promise<boolean> {
    if (!(await this.start()) || !this.interstitialLoaded) {
      void this.preload();
      return false;
    }
    const { AdMob, InterstitialAdPluginEvents } = this.mod!;
    this.interstitialLoaded = false;
    return new Promise<boolean>((resolve) => {
      const handles: Promise<{ remove: () => Promise<void> }>[] = [];
      const done = (shown: boolean) => {
        handles.forEach((h) => void h.then((x) => x.remove()));
        void this.preload();
        resolve(shown);
      };
      handles.push(AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => done(true)));
      handles.push(AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () => done(false)));
      AdMob.showInterstitial().catch(() => done(false));
    });
  }

  async showRewarded(): Promise<RewardResult> {
    if (!(await this.start()) || !this.rewardedLoaded) {
      void this.preload();
      return 'unavailable';
    }
    const { AdMob, RewardAdPluginEvents } = this.mod!;
    this.rewardedLoaded = false;
    return new Promise<RewardResult>((resolve) => {
      let earned = false;
      const handles: Promise<{ remove: () => Promise<void> }>[] = [];
      const done = (r: RewardResult) => {
        handles.forEach((h) => void h.then((x) => x.remove()));
        void this.preload();
        resolve(r);
      };
      handles.push(AdMob.addListener(RewardAdPluginEvents.Rewarded, () => (earned = true)));
      handles.push(AdMob.addListener(RewardAdPluginEvents.Dismissed, () => done(earned ? 'rewarded' : 'dismissed')));
      handles.push(AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => done('unavailable')));
      AdMob.showRewardVideoAd().catch(() => done('unavailable'));
    });
  }
}
