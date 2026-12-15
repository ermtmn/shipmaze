// Ad bildirimi yönetimi (D-72, App Store 1.2): GitHub Actions "Moderation" iş akışından çalışır.
// Kullanım: node functions/tools/moderate.mjs <list|check|remove|dismiss|unban> [uid]
// Kimlik: GOOGLE_APPLICATION_CREDENTIALS (FIREBASE_SERVICE_ACCOUNT secret'ı). Çıktı GitHub iş özetine yazılır.
import { appendFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

initializeApp({ projectId: 'shipmaze-61889' });
const db = getFirestore();
const [action = 'list', uid = ''] = process.argv.slice(2);
const out = [];
const say = (l = '') => { out.push(l); console.log(l); };
const flush = () => { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out.join('\n') + '\n'); };
const needUid = () => { if (!/^[A-Za-z0-9]{10,128}$/.test(uid)) { say('❌ Geçerli bir oyuncu kimliği (uid) gir.'); flush(); process.exit(2); } };

async function openReports() {
  const snap = await db.collection('reports').where('status', '==', 'open').get();
  const by = new Map();
  for (const d of snap.docs) {
    const r = d.data();
    const e = by.get(r.target) ?? { target: r.target, name: r.name, boards: new Set(), count: 0, ids: [] };
    e.count++; e.boards.add(r.board); e.ids.push(d.id);
    by.set(r.target, e);
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

async function markReports(target, status) {
  const snap = await db.collection('reports').where('target', '==', target).where('status', '==', 'open').get();
  const b = db.batch();
  snap.docs.forEach((d) => b.update(d.ref, { status, closedAt: FieldValue.serverTimestamp() }));
  await b.commit();
  return snap.size;
}

if (action === 'list' || action === 'check') {
  const rows = await openReports();
  say(`## Açık ad bildirimleri: ${rows.length} oyuncu`);
  if (rows.length) {
    say('');
    say('| Kaptan adı | Bildirim | Tablolar | uid (kopyala) |');
    say('|---|---|---|---|');
    for (const r of rows) say(`| ${String(r.name ?? '?').replace(/\|/g, '/')} | ${r.count} | ${[...r.boards].join(', ')} | \`${r.target}\` |`);
    say('');
    say('Uygunsuzsa: Actions → Moderation → Run workflow → action **remove**, uid yapıştır. Sorun yoksa **dismiss**.');
  }
  flush();
  if (action === 'check' && rows.length) {
    console.error(`${rows.length} oyuncu için açık bildirim var — 24 saat içinde incele.`);
    process.exit(1); // GitHub iş başarısız olunca sahibine e-posta gönderir
  }
} else if (action === 'remove') {
  needUid();
  const entries = await db.collectionGroup('entries').where('uid', '==', uid).get();
  const b = db.batch();
  entries.docs.forEach((d) => b.delete(d.ref));
  b.set(db.doc(`banned/${uid}`), { at: FieldValue.serverTimestamp(), reason: 'name' });
  b.set(db.doc(`players/${uid}`), { name: 'Kaptan', nameRemoved: true }, { merge: true });
  await b.commit();
  const n = await markReports(uid, 'removed');
  say(`✅ ${uid}: ${entries.size} sıralama kaydı silindi, sıralamadan uzaklaştırıldı, ${n} bildirim kapatıldı.`);
  flush();
} else if (action === 'dismiss') {
  needUid();
  const n = await markReports(uid, 'dismissed');
  say(`✅ ${uid}: ${n} bildirim "sorun yok" olarak kapatıldı.`);
  flush();
} else if (action === 'unban') {
  needUid();
  await db.doc(`banned/${uid}`).delete();
  say(`✅ ${uid}: sıralama yasağı kaldırıldı.`);
  flush();
} else {
  say(`Bilinmeyen işlem: ${action}`);
  flush();
  process.exit(2);
}
