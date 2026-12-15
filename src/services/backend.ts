/**
 * Sunucu bağlantısı (D-62): yalnız telefonda, yerel Firebase SDK'ları (@capacitor-firebase, GoogleService-Info.plist).
 * Tarayıcı test sürümünde sunucu yoktur; her işlev sessizce boş döner.
 * Hesap yok: anonim giriş; oyuncu belgesi players/{uid} = { name, version, removeAds, updatedAt } (firestore.rules).
 */
import { isNative } from './native';

let uidP: Promise<string | null> | null = null;

/** Anonim giriş (bir kez). Çevrimdışı ya da hata: null — oyun yerel çalışmaya devam eder. */
export function signIn(): Promise<string | null> {
  if (!isNative()) return Promise.resolve(null);
  return (uidP ??= (async () => {
    try {
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      const cur = await FirebaseAuthentication.getCurrentUser();
      if (cur.user) return cur.user.uid;
      const r = await FirebaseAuthentication.signInAnonymously();
      return r.user?.uid ?? null;
    } catch {
      uidP = null; // sonra yeniden denenebilsin
      return null;
    }
  })());
}

/** Oyuncu profilini sunucuya yaz (ad değişince, açılışta). Hata yutulur. */
export async function syncProfile(p: { name: string; version: string; removeAds: boolean }): Promise<boolean> {
  const uid = await signIn();
  if (!uid || p.name.trim().length < 2) return false;
  try {
    const { FirebaseFirestore } = await import('@capacitor-firebase/firestore');
    await FirebaseFirestore.setDocument({
      reference: `players/${uid}`,
      data: { name: p.name.slice(0, 16), version: p.version, removeAds: p.removeAds, updatedAt: Date.now() },
      merge: true,
    });
    return true;
  } catch {
    return false;
  }
}

/** "Verilerimi sil": sunucudaki oyuncu belgesi ve anonim hesap. Sıralama kayıtları Functions (deleteMyData) gelince. */
export async function deleteRemoteData(): Promise<void> {
  if (!isNative()) return;
  try {
    const uid = await signIn();
    if (uid) {
      const { FirebaseFirestore } = await import('@capacitor-firebase/firestore');
      await FirebaseFirestore.deleteDocument({ reference: `players/${uid}` });
    }
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    await FirebaseAuthentication.deleteUser();
  } catch {
    /* çevrimdışı: destek e-postasıyla silme yolu politikada yazılı */
  } finally {
    uidP = null;
  }
}
