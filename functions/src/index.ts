/**
 * ShipMaze Cloud Functions (D-64, D-65) — europe-west1. Oyun kodunun kendisiyle (src/) birlikte paketlenir:
 * `npm run build:functions` → functions/lib/index.js. Dağıtım: .github/workflows/firebase.yml.
 *
 * - submitRun: oyun kaydını yeniden oynatır, puanı sunucu hesaplar, sıralamaya yazar (hile önleme).
 * - reportName: uygunsuz kaptan adı bildirimi (App Store 1.2; 24 saatte incelenir).
 * - deleteMyData: oyuncunun sunucudaki tüm verisini siler (REQ-037).
 * Hepsi App Check ister (iOS App Attest) ve anonim girişli kullanıcıyla çalışır.
 */
import { setGlobalOptions } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { loadContent } from '../../src/data/content';
import { CAREER_COUNT, careerLevel } from '../../src/data/career';
import { dailyMission, dailyVersionKey } from '../../src/data/daily';
import { GAME_VERSION } from '../../src/core/version';
import { checkName } from '../../src/core/nameFilter';
import { checkReplayShape, judgeReplay, runReplay, type ReplayLog } from '../../src/replay/replay';

declare const __FUNCTIONS_BUILD__: string;
console.log(`shipmaze functions build ${__FUNCTIONS_BUILD__}`);
setGlobalOptions({ region: 'europe-west1', maxInstances: 10 });
initializeApp();
const db = getFirestore();
const content = loadContent();
const catalog = Object.fromEntries(content.ships.map((s) => [s.id, s]));

const MIN_GAP_MS = 5000;
const DAY_MS = 86_400_000;

function requireUid(auth: { uid: string } | undefined): string {
  if (!auth?.uid) throw new HttpsError('unauthenticated', 'sign-in required');
  return auth.uid;
}

/** Basit oran sınırı: oyuncu başına istekler arası en az 5 sn. */
async function rateLimit(uid: string, field: string): Promise<void> {
  const ref = db.doc(`limits/${uid}`);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const last = (snap.get(field) as number | undefined) ?? 0;
    if (Date.now() - last < MIN_GAP_MS) throw new HttpsError('resource-exhausted', 'too_fast');
    tx.set(ref, { [field]: Date.now() }, { merge: true });
  });
}

export const submitRun = onCall({ enforceAppCheck: true, memory: '512MiB', timeoutSeconds: 60 }, async (req) => {
  const uid = requireUid(req.auth);
  const { log, claimedTotal } = (req.data ?? {}) as { log?: unknown; claimedTotal?: unknown };
  const bad = checkReplayShape(log);
  if (bad) throw new HttpsError('invalid-argument', `replay:${bad}`);
  if (typeof claimedTotal !== 'number' || !Number.isFinite(claimedTotal)) throw new HttpsError('invalid-argument', 'claimed');
  const L = log as ReplayLog;
  // fizik ara sürümde değişebilir: yalnız sunucuyla aynı ana.ara sürümden gelen kayıtlar
  if (dailyVersionKey(L.gameVersion) !== dailyVersionKey(GAME_VERSION)) throw new HttpsError('failed-precondition', 'update_required');
  await rateLimit(uid, 'submit');

  let lm;
  if (L.ref.kind === 'career') {
    if (L.ref.order > CAREER_COUNT) throw new HttpsError('invalid-argument', 'order');
    lm = careerLevel(L.ref.order, content);
  } else {
    const at = Date.parse(`${L.ref.date}T12:00:00Z`);
    if (!Number.isFinite(at) || Math.abs(Date.now() - at) > 1.5 * DAY_MS) throw new HttpsError('invalid-argument', 'date');
    lm = dailyMission(L.ref.date, GAME_VERSION, content.ships);
  }
  const ship = catalog[lm.level.shipIds[0]!];
  if (!ship || ship.id !== L.shipId) throw new HttpsError('invalid-argument', 'ship');

  const m = runReplay(L, lm, ship, catalog);
  const v = judgeReplay(m, claimedTotal);
  if (!v.ok) {
    await db.collection('rejected').add({ uid, ref: L.ref, reason: v.reason, claimedTotal, server: v.score?.total ?? null, at: FieldValue.serverTimestamp() });
    return { ok: false, reason: v.reason };
  }

  const player = await db.doc(`players/${uid}`).get();
  const name = String(player.get('name') ?? '');
  if (checkName(name)) throw new HttpsError('failed-precondition', 'name');

  const board = L.ref.kind === 'career' ? `career_${L.ref.order}` : `daily_${L.ref.date}`;
  const ref = db.doc(`leaderboards/${board}/entries/${uid}`);
  const score = v.score!.total;
  const timeSec = v.timeSec!;
  const best = await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    const cs = cur.exists ? (cur.get('score') as number) : -1;
    const ct = cur.exists ? (cur.get('timeSec') as number) : Infinity;
    if (score > cs || (score === cs && timeSec < ct)) {
      tx.set(ref, { uid, name, score, timeSec, shipId: ship.id, version: L.gameVersion, revived: L.revives.length > 0, at: FieldValue.serverTimestamp() });
      return true;
    }
    return false;
  });
  const higher = await db.collection(`leaderboards/${board}/entries`).where('score', '>', score).count().get();
  return { ok: true, best, rank: higher.data().count + 1 };
});

export const reportName = onCall({ enforceAppCheck: true }, async (req) => {
  const uid = requireUid(req.auth);
  const { targetUid, board } = (req.data ?? {}) as { targetUid?: unknown; board?: unknown };
  if (typeof targetUid !== 'string' || targetUid.length > 128 || typeof board !== 'string' || !/^(career_\d+|daily_\d{4}-\d{2}-\d{2})$/.test(board)) throw new HttpsError('invalid-argument', 'args');
  await rateLimit(uid, 'report');
  const entry = await db.doc(`leaderboards/${board}/entries/${targetUid}`).get();
  await db.collection('reports').add({ by: uid, target: targetUid, board, name: entry.get('name') ?? null, status: 'open', at: FieldValue.serverTimestamp() });
  return { ok: true };
});

export const deleteMyData = onCall({ enforceAppCheck: true }, async (req) => {
  const uid = requireUid(req.auth);
  const entries = await db.collectionGroup('entries').where('uid', '==', uid).get();
  const batch = db.batch();
  entries.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(db.doc(`players/${uid}`));
  batch.delete(db.doc(`limits/${uid}`));
  const codes = await db.collection('transferCodes').where('uid', '==', uid).get();
  codes.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  return { ok: true, deleted: entries.size };
});
