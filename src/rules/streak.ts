import type { SaveGame } from '../data/types';

/**
 * Günlük görev serisi (D-95): art arda her gün görevi bitirmek seriyi uzatır, bir gün atlanırsa seri baştan başlar.
 * Saf; tarihler oyuncunun yerel günü (YYYY-AA-GG). Ödül yalnız görünüştür (boya), oynanışı etkilemez.
 */
type Daily = SaveGame['daily'];

/** Verilen günden n gün sonrası (öğlen UTC üzerinden: yaz saati kaydırmaz). */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Bugün itibarıyla süren seri: son bitirilen gün bugün ya da dünse geçerlidir. */
export function currentStreak(d: Daily, today: string): number {
  return d.lastDone === today || d.lastDone === addDays(today, -1) ? d.streak : 0;
}

/** Günlük görev başarıyla bitince. Aynı gün tekrarı ya da geri alınmış saat seriyi değiştirmez. */
export function completeDaily(d: Daily, date: string): Daily {
  if (d.lastDone && date <= d.lastDone) return d;
  const streak = d.lastDone === addDays(date, -1) ? d.streak + 1 : 1;
  return { ...d, streak, bestStreak: Math.max(d.bestStreak, streak), lastDone: date };
}
