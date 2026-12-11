import { ENGINE_ORDERS, type EngineOrder } from '../data/types';

/**
 * YALNIZCA geliştirici modu (?dev=1): klavyeyle eğim emülasyonu (şartname §5).
 * Nihai mobil oynanış eğimle sınırlıdır; bu sınıf normal modda hiç oluşturulmaz.
 *   ← / A : sola eğ (iskele)   → / D : sağa eğ (sancak)
 *   ↑ / W : makine bir kademe ileri   ↓ / S : bir kademe geri   1-5 : doğrudan kademe
 */
export const DEV_MAX_TILT = 25;
const TILT_RATE = 60; // °/s

export class DevKeyboard {
  tilt = 0;
  private left = false;
  private right = false;
  onOrder: ((dir: 1 | -1 | EngineOrder) => void) | null = null;

  private down = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') this.left = true;
    else if (k === 'arrowright' || k === 'd') this.right = true;
    else if (k === 'arrowup' || k === 'w') this.onOrder?.(1);
    else if (k === 'arrowdown' || k === 's') this.onOrder?.(-1);
    else if (/^[1-5]$/.test(k)) this.onOrder?.(ENGINE_ORDERS[Number(k) - 1]!);
    else return;
    e.preventDefault();
  };
  private up = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') this.left = false;
    if (k === 'arrowright' || k === 'd') this.right = false;
  };

  attach(): void {
    window.addEventListener('keydown', this.down);
    window.addEventListener('keyup', this.up);
  }

  detach(): void {
    window.removeEventListener('keydown', this.down);
    window.removeEventListener('keyup', this.up);
  }

  update(dt: number): number {
    const target = this.left === this.right ? 0 : this.right ? DEV_MAX_TILT : -DEV_MAX_TILT;
    const step = TILT_RATE * dt;
    this.tilt += Math.max(-step, Math.min(step, target - this.tilt));
    return this.tilt;
  }
}
