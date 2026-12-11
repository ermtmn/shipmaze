/** Simülasyon adımı: 1/60 s (şartname §5). */
export const FIXED_DT = 1 / 60;
/** Tek karede en fazla bu kadar adım; arka plandan dönüşte "ölüm sarmalı"nı önler. */
export const MAX_STEPS_PER_FRAME = 8;

/**
 * Sabit zaman adımı biriktiricisi. Kare süresi ne olursa olsun simülasyon 1/60 s adımlarla ilerler;
 * böylece 30/60/120 FPS cihazlarda aynı sonuç elde edilir (test T03).
 */
export class FixedStepper {
  private acc = 0;

  /**
   * @param frameDt gerçek kare süresi (s)
   * @param step her sabit adımda çağrılır
   * @returns render enterpolasyonu için 0..1 alfa
   */
  advance(frameDt: number, step: (dt: number) => void): number {
    if (!(frameDt > 0)) return this.acc / FIXED_DT;
    this.acc += Math.min(frameDt, FIXED_DT * MAX_STEPS_PER_FRAME);
    let n = 0;
    // Kayan nokta birikimini tolere et (ör. 2 × 1/120 = 1/60 - ε)
    while (this.acc >= FIXED_DT - 1e-9 && n < MAX_STEPS_PER_FRAME) {
      step(FIXED_DT);
      this.acc -= FIXED_DT;
      n++;
    }
    if (this.acc < 0) this.acc = 0;
    return this.acc / FIXED_DT;
  }

  reset(): void {
    this.acc = 0;
  }
}
