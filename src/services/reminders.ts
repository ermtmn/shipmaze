import { isNative } from './native';

/**
 * Günlük görev hatırlatması (D-96): yalnız telefonun kendi yerel bildirimi; sunucu, reklam ya da izleme yok.
 * Oyuncu açmadan hiçbir bildirim gönderilmez. Önümüzdeki 7 gün için birer tane kurulur; o günün görevi bitince o
 * günkü iptal olur. Oyuncu bir hafta hiç girmezse bildirimler kendiliğinden biter (rahatsız etmesin).
 */
const FIRST_ID = 7100;
const DAYS = 7;
const HOUR = 19;

export interface ReminderText {
  title: string;
  body: string;
}

/** Kurulacak zamanlar: bugünden başlayarak 19.00; geçmiş saat ve bugünün görevi bittiyse bugün atlanır. */
export function reminderTimes(now: Date, doneToday: boolean): Date[] {
  const out: Date[] = [];
  for (let i = 0; i < DAYS; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, HOUR, 0, 0, 0);
    if (d.getTime() <= now.getTime() || (i === 0 && doneToday)) continue;
    out.push(d);
  }
  return out;
}

const ids = () => Array.from({ length: DAYS }, (_, i) => ({ id: FIRST_ID + i }));

/** Bildirim izni iste. Tarayıcıda ya da reddedilirse false. */
export async function askReminderPermission(): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const cur = await LocalNotifications.checkPermissions();
    if (cur.display === 'granted') return true;
    return (await LocalNotifications.requestPermissions()).display === 'granted';
  } catch {
    return false;
  }
}

/** Hatırlatmaları yeniden kur (açıksa) ya da hepsini kaldır. */
export async function syncReminders(on: boolean, doneToday: boolean, text: ReminderText): Promise<void> {
  if (!isNative()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: ids() });
    if (!on || (await LocalNotifications.checkPermissions()).display !== 'granted') return;
    await LocalNotifications.schedule({
      notifications: reminderTimes(new Date(), doneToday).map((at, i) => ({ id: FIRST_ID + i, title: text.title, body: text.body, schedule: { at } })),
    });
  } catch {
    /* bildirim kurulamazsa oyun etkilenmez */
  }
}
