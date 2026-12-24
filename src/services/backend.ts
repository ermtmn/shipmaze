/**
 * Sunucu bağlantısı (D-62): yalnız telefonda, yerel Firebase SDK'ları (@capacitor-firebase, GoogleService-Info.plist).
 * Tarayıcı test sürümünde sunucu yoktur; her işlev sessizce boş döner.
 * Hesap yok: anonim giriş; oyuncu belgesi players/{uid} = { name, version, removeAds, updatedAt } (firestore.rules).
 */
import { isNative } from './native';

let uidP: Promise<string | null> | null = null;
let appCheckP: Promise<boolean> | null = null;

/**
 * Hile koruması (D-63): Firebase App Check, iOS'ta Apple App Attest ile. Sunucu (Firestore, Functions) yalnız
 * gerçek, değiştirilmemiş ShipMaze uygulamasından gelen istekleri kabul eder (konsolda "Enforce" açılınca).
 * Diğer Firebase çağrılarından önce bir kez.
 */
export function initAppCheck(): Promise<boolean> {
  if (!isNative()) return Promise.resolve(false);
  return (appCheckP ??= (async () => {
    try {
      const { FirebaseAppCheck } = await import('@capacitor-firebase/app-check');
      await FirebaseAppCheck.initialize({ isTokenAutoRefreshEnabled: true });
      return true;
    } catch {
      return false;
    }
  })());
}

/** Anonim giriş (bir kez). Çevrimdışı ya da hata: null — oyun yerel çalışmaya devam eder. */
export function signIn(): Promise<string | null> {
  if (!isNative()) return Promise.resolve(null);
  return (uidP ??= (async () => {
    try {
      await initAppCheck();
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
    // önce sunucu tarafı (sıralama girdileri vb.); Functions henüz yoksa en azından profil silinir
    if (uid && !(await deleteMyDataRemote())) {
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

// ---------- Bağlantı testi (D-109) ----------

export type DiagStep = 'attest' | 'auth' | 'read' | 'submit';
export interface DiagResult { step: DiagStep; ok: boolean; detail: string }

/** Hata metnini ekranda gösterilebilir kısaltır: adres, anahtar ve uzun kimlikler çıkarılır. */
export function cleanError(e: unknown): string {
  const x = e as { code?: string; message?: string };
  const s = `${x?.code ? `[${x.code}] ` : ''}${x?.message ?? String(e)}`;
  return s.replace(/https?:\/\/\S+/g, '').replace(/[A-Za-z0-9_-]{25,}/g, '…').replace(/\s+/g, ' ').trim().slice(0, 220);
}

const limitTime = <T>(p: Promise<T>): Promise<T> =>
  Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error('timeout 20s')), 20_000))]);

/** Sıralama zincirini adım adım dener ve her adımın gerçek hatasını verir. Skor yazmaz. */
export async function diagnose(onStep: (r: DiagResult) => void): Promise<void> {
  const run = async (step: DiagStep, f: () => Promise<string>) => {
    try {
      onStep({ step, ok: true, detail: await limitTime(f()) });
    } catch (e) {
      onStep({ step, ok: false, detail: cleanError(e) });
    }
  };
  await run('attest', async () => {
    const { FirebaseAppCheck } = await import('@capacitor-firebase/app-check');
    await FirebaseAppCheck.initialize({ isTokenAutoRefreshEnabled: true });
    await FirebaseAppCheck.getToken({ forceRefresh: true });
    return '';
  });
  await run('auth', async () => {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    const cur = await FirebaseAuthentication.getCurrentUser();
    if (!cur.user) await FirebaseAuthentication.signInAnonymously();
    await FirebaseAuthentication.getIdToken({ forceRefresh: true });
    return '';
  });
  await run('read', async () => {
    const { FirebaseFirestore } = await import('@capacitor-firebase/firestore');
    const r = await FirebaseFirestore.getCollection({ reference: 'leaderboards/career_1/entries', queryConstraints: [{ type: 'limit', limit: 1 }] });
    return String(r.snapshots.length);
  });
  await run('submit', async () => {
    const { FirebaseFunctions } = await import('@capacitor-firebase/functions');
    try {
      await FirebaseFunctions.callByName({ name: 'submitRun', region: 'europe-west1', data: { log: null }, timeout: 20000 });
    } catch (e) {
      // boş kayıt bilerek gönderilir: "replay:" yanıtı isteğin bütün korumalardan geçip oyunun koduna ulaştığını gösterir
      if (!/replay:/.test(String((e as { message?: string }).message))) throw e;
    }
    return '';
  });
}

// ---------- Sıralama (D-64) ----------

export interface BoardEntry {
  uid: string;
  name: string;
  score: number;
  timeSec: number;
  shipId: string;
  version: string;
}

export type SubmitResult = { ok: true; rank: number | null; best: boolean } | { ok: false; reason: string };

/** Kaydı sunucuya gönder; sunucu yeniden oynatıp doğrular ve sıralamaya yazar (Cloud Functions submitRun). */
export async function submitRun(log: unknown, claimedTotal: number): Promise<SubmitResult> {
  const uid = await signIn();
  if (!uid) return { ok: false, reason: 'offline' };
  try {
    const { FirebaseFunctions } = await import('@capacitor-firebase/functions');
    const r = await FirebaseFunctions.callByName<unknown, SubmitResult>({ name: 'submitRun', region: 'europe-west1', data: { log, claimedTotal }, timeout: 30000 });
    return r.data;
  } catch (e) {
    const x = e as { code?: string; message?: string };
    return { ok: false, reason: `${x.code ?? 'error'}:${x.message ?? ''}` };
  }
}

/** İlk 50 (puan, sonra süre). Çevrimdışı ya da tarayıcı: null. */
export async function getBoard(board: string): Promise<BoardEntry[] | null> {
  if (!(await signIn())) return null;
  try {
    const { FirebaseFirestore } = await import('@capacitor-firebase/firestore');
    const r = await FirebaseFirestore.getCollection<Omit<BoardEntry, 'uid'>>({
      reference: `leaderboards/${board}/entries`,
      queryConstraints: [{ type: 'orderBy', fieldPath: 'score', directionStr: 'desc' }, { type: 'limit', limit: 50 }],
    });
    return r.snapshots.filter((s) => s.data).map((s) => ({ uid: s.id, ...(s.data as Omit<BoardEntry, 'uid'>) }));
  } catch {
    return null;
  }
}

/** Uygunsuz kaptan adını bildir (Cloud Functions reportName → incelemeye düşer, 24 saatte bakılır). */
export async function reportName(targetUid: string, board: string): Promise<boolean> {
  if (!(await signIn())) return false;
  try {
    const { FirebaseFunctions } = await import('@capacitor-firebase/functions');
    await FirebaseFunctions.callByName({ name: 'reportName', region: 'europe-west1', data: { targetUid, board } });
    return true;
  } catch {
    return false;
  }
}

/** Sunucudaki tüm kayıtları sil (Cloud Functions deleteMyData): sıralama girdileri, profil, aktarma kodları. */
export async function deleteMyDataRemote(): Promise<boolean> {
  if (!(await signIn())) return false;
  try {
    const { FirebaseFunctions } = await import('@capacitor-firebase/functions');
    await FirebaseFunctions.callByName({ name: 'deleteMyData', region: 'europe-west1' });
    return true;
  } catch {
    return false;
  }
}

// ---------- Aktarma kodu (D-66) ----------

export type TransferCreate = { ok: true; code: string; expiresAt: number } | { ok: false; reason: string };
export type TransferRedeem = { ok: true; save: unknown } | { ok: false; reason: string };

const errCode = (e: unknown) => String((e as { code?: string; message?: string }).message ?? (e as { code?: string }).code ?? 'error');

/** Bu cihazın ilerlemesini sunucuya koyar, 24 saat geçerli tek kullanımlık kod döner. */
export async function createTransfer(save: unknown): Promise<TransferCreate> {
  if (!(await signIn())) return { ok: false, reason: 'offline' };
  try {
    const { FirebaseFunctions } = await import('@capacitor-firebase/functions');
    const r = await FirebaseFunctions.callByName<unknown, { code: string; expiresAt: number }>({ name: 'createTransferCode', region: 'europe-west1', data: { save } });
    return { ok: true, ...r.data };
  } catch (e) {
    return { ok: false, reason: errCode(e) };
  }
}

/** Kodla ilerlemeyi al (kod kullanılınca silinir). */
export async function redeemTransfer(code: string): Promise<TransferRedeem> {
  if (!(await signIn())) return { ok: false, reason: 'offline' };
  try {
    const { FirebaseFunctions } = await import('@capacitor-firebase/functions');
    const r = await FirebaseFunctions.callByName<unknown, { save: unknown }>({ name: 'redeemTransferCode', region: 'europe-west1', data: { code } });
    return { ok: true, save: r.data.save };
  } catch (e) {
    return { ok: false, reason: errCode(e) };
  }
}
