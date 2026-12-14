/**
 * Tek mesaj yeri (D-29): kaptan asistanı ile görev ipuçları aynı kutuda, sırayla gösterilir.
 * - İpucu kuyruğa girer; her ipucu HINT_SEC saniye kalır.
 * - Kaptan mesajı canlıdır (her karede yeniden hesaplanır). Ekrana geldiyse en az ASSIST_MIN_SEC kalır;
 *   sonra kuyrukta ipucu varsa sıra ona geçer, ipucu bitince kaptan mesajı (hâlâ geçerliyse) geri gelir.
 * - Aynı ipucu bir görevde bir kez gösterilir.
 */
export const HINT_SEC = 6;
export const ASSIST_MIN_SEC = 5;

export type Slot =
  | { kind: 'hint'; key: string }
  | { kind: 'assist'; html: string }
  | null;

export class MessageQueue {
  private queue: string[] = [];
  private seen = new Set<string>();
  private kind: 'hint' | 'assist' | null = null;
  private key = '';
  private until = 0;
  private since = 0;

  reset(): void {
    this.queue = []; this.seen.clear(); this.kind = null; this.key = ''; this.until = 0; this.since = 0;
  }

  /** İpucunu sıraya koyar (bu görevde daha önce eklendiyse yok sayar). */
  push(key: string): void {
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.queue.push(key);
  }

  /** Bekleyen ya da gösterilen ipucu yoksa true. */
  get idle(): boolean {
    return this.queue.length === 0 && this.kind !== 'hint';
  }

  /** O anki görev saatine (s) ve kaptanın canlı mesajına göre gösterilecek tek mesajı döndürür. */
  tick(now: number, assist: string | null): Slot {
    if (this.kind === 'hint' && now < this.until) return { kind: 'hint', key: this.key };
    if (this.kind === 'hint') this.kind = null;
    const assistServed = this.kind === 'assist' && now - this.since >= ASSIST_MIN_SEC;
    if (this.queue.length && (!assist || assistServed)) {
      this.kind = 'hint'; this.key = this.queue.shift()!; this.until = now + HINT_SEC;
      return { kind: 'hint', key: this.key };
    }
    if (assist) {
      if (this.kind !== 'assist') { this.kind = 'assist'; this.since = now; }
      return { kind: 'assist', html: assist };
    }
    this.kind = null;
    return null;
  }
}
