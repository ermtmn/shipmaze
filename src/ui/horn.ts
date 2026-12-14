import type { EngineOrder } from '../data/types';
import { t } from './i18n';

/**
 * Düdük (D-55, COLREG Kural 34): kısa düdük < 1,5 sn, uzun ≥ 1,5 sn. Son düdükten 1,6 sn sonra işaret çözülür:
 * 1 kısa = sancağa dönüyorum, 2 kısa = iskeleye dönüyorum, 3 kısa = makine tornistan, 5+ kısa = niyetinizi
 * anlamadım / dikkat, uzun = görüşü kapalı virajda / sisle ilgili uyarı. Kaptan asistanı sonraki 6 sn içinde
 * manevranın işaretle uyuşup uyuşmadığını söyler.
 */
export const SHORT_MAX_SEC = 1.5;
export const DECODE_GAP_SEC = 1.6;
export const CHECK_SEC = 6;

export type HornSignal = 'one' | 'two' | 'three' | 'danger' | 'long' | 'unknown';

export function decodeBlasts(durations: number[]): HornSignal {
  if (durations.length === 1 && durations[0]! >= SHORT_MAX_SEC) return 'long';
  if (durations.some((d) => d >= SHORT_MAX_SEC)) return 'unknown';
  const n = durations.length;
  return n === 1 ? 'one' : n === 2 ? 'two' : n === 3 ? 'three' : n >= 5 ? 'danger' : 'unknown';
}

/** İşaret ile manevra uyuşuyor mu: 1 → dümen sancağa, 2 → iskeleye, 3 → tornistan. Diğerleri denetlenmez. */
export function signalMatches(sig: HornSignal, rudderDeg: number, order: EngineOrder): boolean | null {
  if (sig === 'one') return rudderDeg > 8;
  if (sig === 'two') return rudderDeg < -8;
  if (sig === 'three') return order.startsWith('astern');
  return null;
}

export class HornControl {
  readonly el: HTMLButtonElement;
  private downAt = -1;
  private blasts: number[] = [];
  private lastUp = 0;
  private pending: { sig: HornSignal; at: number } | null = null;
  private now = 0;

  constructor(private sound: (on: boolean) => void, private say: (text: string) => void) {
    const b = document.createElement('button');
    b.className = 'panel horn';
    b.setAttribute('aria-label', t('horn.label'));
    b.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 20h6l16-9v26l-16-9H8z" fill="#e8d49a" stroke="#3a2a0a" stroke-width="1.5" stroke-linejoin="round"/><path d="M34 17c3 2 4 4.5 4 7s-1 5-4 7M38 12c5 3 7 7.5 7 12s-2 9-7 12" fill="none" stroke="#e8d49a" stroke-width="2.6" stroke-linecap="round"/></svg><span>${t('horn.label')}</span>`;
    const down = (e: Event) => { e.preventDefault(); if (this.downAt >= 0) return; this.downAt = this.now; b.classList.add('on'); this.sound(true); };
    const up = () => {
      if (this.downAt < 0) return;
      this.blasts.push(Math.max(0.05, this.now - this.downAt));
      this.downAt = -1;
      this.lastUp = this.now;
      b.classList.remove('on');
      this.sound(false);
    };
    b.addEventListener('pointerdown', down);
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, up);
    this.el = b;
  }

  /** Her karede görev saatiyle çağrılır. */
  update(time: number, rudderDeg: number, order: EngineOrder): void {
    this.now = time;
    if (this.downAt < 0 && this.blasts.length && time - this.lastUp >= DECODE_GAP_SEC) {
      const sig = decodeBlasts(this.blasts);
      this.blasts = [];
      this.say(`📯 ${t(`horn.sig.${sig}`)}`);
      if (signalMatches(sig, 0, 'stop') !== null) this.pending = { sig, at: time };
    }
    if (this.pending) {
      const ok = signalMatches(this.pending.sig, rudderDeg, order);
      if (ok) { this.say(`✅ ${t('horn.ok')}`); this.pending = null; }
      else if (time - this.pending.at > CHECK_SEC) { this.say(`⚠️ ${t('horn.mismatch')}`); this.pending = null; }
    }
  }

  /** Görev bittiğinde/ duraklatıldığında ses kesilsin. */
  release(): void {
    if (this.downAt >= 0) { this.downAt = -1; this.el.classList.remove('on'); this.sound(false); }
  }
}
