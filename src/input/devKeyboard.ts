import { ENGINE_ORDERS, type EngineOrder } from '../data/types';

/**
 * YALNIZCA geliştirici modu (?dev=1): bilgisayarda klavyeyle test.
 *   ← / A : dümeni iskeleye çevir   → / D : sancağa çevir   (basılı tutunca döner)
 *   ↑ / W : makine bir kademe ileri  ↓ / S : bir kademe geri  1-5 : doğrudan kademe
 */
export const DEV_HELM_RATE = 220; // °/s

export class DevKeyboard {
  private left = false;
  private right = false;
  onOrder: ((dir: 1 | -1 | EngineOrder) => void) | null = null;

  private down = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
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

  /** Bu karede dümene uygulanacak dönüş (°). */
  helmDelta(dt: number): number {
    return (this.right ? 1 : 0) - (this.left ? 1 : 0) === 0 ? 0 : ((this.right ? 1 : -1) * DEV_HELM_RATE * dt);
  }
}
