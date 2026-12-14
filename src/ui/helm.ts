import { t } from './i18n';
import { clampWheel, HELM_FULL_DEG, pointerAngle, unwrapDelta } from '../input/helm';

/**
 * Yat dümeni (karar D-02, görünüm D-27: maun çember, paslanmaz kollar). Parmakla tekerleğin etrafında döndürülür; çift dokunuş ortalar.
 * Klavye: ← → çevirir, Home/0 ortalar (erişilebilirlik).
 */
export class Helm {
  readonly el: HTMLDivElement;
  private svg: SVGSVGElement;
  private wheel: SVGGElement;
  angle = 0;
  private dragging = false;
  private lastPointer = 0;
  private lastTap = 0;
  private centering = false;
  private onChange: (deg: number) => void;

  constructor(onChange: (deg: number) => void) {
    this.onChange = onChange;
    this.el = document.createElement('div');
    this.el.className = 'helm';
    const C = 100;
    // Yat dümeni (D-27): maun çember, oyuklu üç paslanmaz kol, çembere geçen paslanmaz bağlantılar, krom göbek.
    const RIM = 76, RW = 15;
    const spoke = (a: number) => {
      // kökü dar, çembere doğru genişleyen kol; içinde damla biçimli oyuk (evenodd)
      const outer = `M${C - 7},${C - 18} L${C - 15},${C - RIM + 4} Q${C},${C - RIM - 2} ${C + 15},${C - RIM + 4} L${C + 7},${C - 18} Z`;
      const hole = `M${C},${C - 30} Q${C + 7},${C - 48} ${C + 6.5},${C - RIM + 13} Q${C},${C - RIM + 9} ${C - 6.5},${C - RIM + 13} Q${C - 7},${C - 48} ${C},${C - 30} Z`;
      return `<g transform="rotate(${a} ${C} ${C})">
        <path d="${outer} ${hole}" fill="url(#hm-steel)" fill-rule="evenodd" stroke="#3d464c" stroke-width=".8"/>
        <path d="M${C - 17},${C - RIM - 7} Q${C},${C - RIM - 15} ${C + 17},${C - RIM - 7} L${C + 15},${C - RIM + 8} Q${C},${C - RIM + 2} ${C - 15},${C - RIM + 8} Z" fill="url(#hm-steel)" stroke="#3d464c" stroke-width=".8"/>
        <ellipse cx="${C}" cy="${C - RIM - 4}" rx="9" ry="1.4" fill="#fff" opacity=".7"/>
      </g>`;
    };
    // çemberde ahşap damarı (ince yaylar)
    const grain = Array.from({ length: 5 }, (_, i) => {
      const r = RIM - RW / 2 + 2.5 + i * 2.5;
      return `<circle cx="${C}" cy="${C}" r="${r}" fill="none" stroke="${i % 2 ? '#3a160b' : '#7a3a1e'}" stroke-width=".6" stroke-dasharray="${18 + i * 7} ${9 + i * 4}" opacity=".55"/>`;
    }).join('');
    // göbekte rüzgârgülü amblemi
    const rose = [0, 90, 180, 270].map((a) => `<path d="M${C},${C - 13} L${C + 3},${C - 3} L${C},${C} L${C - 3},${C - 3} Z" fill="${a % 180 ? '#1b2f4a' : '#e9eef2'}" stroke="#1b2f4a" stroke-width=".5" transform="rotate(${a} ${C} ${C})"/>`).join('')
      + [45, 135, 225, 315].map((a) => `<path d="M${C},${C - 8} L${C + 1.8},${C - 2} L${C - 1.8},${C - 2} Z" fill="#9aa5ad" transform="rotate(${a} ${C} ${C})"/>`).join('');
    this.el.innerHTML = `<svg viewBox="-12 -12 224 224" role="slider" aria-label="${t('helm.label')}" aria-valuemin="${-HELM_FULL_DEG}" aria-valuemax="${HELM_FULL_DEG}" aria-valuenow="0" tabindex="0">
      <defs>
        <linearGradient id="hm-steel" x1="0" x2="1"><stop offset="0" stop-color="#6d777e"/><stop offset=".25" stop-color="#f4f8fa"/><stop offset=".45" stop-color="#a3aeb5"/><stop offset=".6" stop-color="#ffffff"/><stop offset=".85" stop-color="#7d878f"/><stop offset="1" stop-color="#c9d1d6"/></linearGradient>
        <radialGradient id="hm-rim" cx="50%" cy="50%" r="50%"><stop offset="${((RIM - RW / 2) / (RIM + RW / 2)).toFixed(3)}" stop-color="#3b1609"/><stop offset="${((RIM - 2) / (RIM + RW / 2)).toFixed(3)}" stop-color="#8e4422"/><stop offset="${((RIM + 2) / (RIM + RW / 2)).toFixed(3)}" stop-color="#b9673a"/><stop offset="1" stop-color="#4a1d0c"/></radialGradient>
        <radialGradient id="hm-hub" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#c9d2d8"/><stop offset=".8" stop-color="#7d878f"/><stop offset="1" stop-color="#e3e9ed"/></radialGradient>
        <filter id="hm-sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-opacity=".55"/></filter>
      </defs>
      <g class="hm-wheel" filter="url(#hm-sh)">
        <circle cx="${C}" cy="${C}" r="${RIM}" fill="none" stroke="url(#hm-rim)" stroke-width="${RW}"/>
        ${grain}
        <circle cx="${C}" cy="${C}" r="${RIM + RW / 2}" fill="none" stroke="#2a0e05" stroke-width="1"/>
        <circle cx="${C}" cy="${C}" r="${RIM - RW / 2}" fill="none" stroke="#2a0e05" stroke-width="1"/>
        <path d="M${C - 30},${C - RIM - 3} A${RIM + 3},${RIM + 3} 0 0 1 ${C + 30},${C - RIM - 3}" fill="none" stroke="#e2a06c" stroke-width="1.4" opacity=".45"/>
        ${[180, 60, 300].map(spoke).join('')}
        <rect x="${C - 3}" y="${C - RIM - RW / 2 - 1}" width="6" height="${RW + 2}" rx="1.5" fill="url(#hm-steel)" stroke="#3d464c" stroke-width=".6"/>
        <circle cx="${C}" cy="${C}" r="25" fill="url(#hm-hub)" stroke="#4a545b" stroke-width="1"/>
        <circle cx="${C}" cy="${C}" r="17" fill="#f2f5f7" stroke="#8b959c" stroke-width="1"/>
        ${rose}
        <circle cx="${C}" cy="${C}" r="2" fill="#1b2f4a"/>
      </g>
      <path d="M${C - 7},-10 L${C + 7},-10 L${C},2 Z" fill="#ffb347" stroke="#3b220e" stroke-width="1"/>
    </svg>`;
    this.svg = this.el.querySelector('svg')!;
    this.wheel = this.svg.querySelector('.hm-wheel')!;
    const center = () => {
      const r = this.svg.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    this.svg.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const now = performance.now();
      if (now - this.lastTap < 320) {
        this.centering = true; // çift dokunuş → midship
        this.lastTap = 0;
        return;
      }
      this.lastTap = now;
      this.centering = false;
      this.dragging = true;
      this.svg.setPointerCapture(e.pointerId);
      const c = center();
      this.lastPointer = pointerAngle(e.clientX - c.x, e.clientY - c.y);
    });
    this.svg.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const c = center();
      // merkeze çok yakın parmak hareketi açıyı zıplatır — yok say
      if (Math.hypot(e.clientX - c.x, e.clientY - c.y) < 12) return;
      const p = pointerAngle(e.clientX - c.x, e.clientY - c.y);
      this.set(this.angle + unwrapDelta(this.lastPointer, p));
      this.lastPointer = p;
    });
    const end = () => { this.dragging = false; };
    this.svg.addEventListener('pointerup', end);
    this.svg.addEventListener('pointercancel', end);
    this.svg.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') this.set(this.angle + 15);
      else if (e.key === 'ArrowLeft') this.set(this.angle - 15);
      else if (e.key === 'Home' || e.key === '0') this.centering = true;
      else return;
      e.preventDefault();
    });
  }

  set(deg: number): void {
    this.centering = false;
    this.angle = clampWheel(deg);
    this.svg.setAttribute('aria-valuenow', String(Math.round(this.angle)));
    this.onChange(this.angle);
  }

  /** Geliştirici klavyesi veya test için: hıza göre çevir. */
  rotateBy(deg: number): void {
    if (deg !== 0) this.set(this.angle + deg);
  }

  update(dt: number): void {
    if (this.centering && !this.dragging) {
      const next = this.angle * Math.max(0, 1 - dt * 8);
      this.angle = Math.abs(next) < 0.5 ? 0 : next;
      if (this.angle === 0) this.centering = false;
      this.onChange(this.angle);
    }
    this.wheel.setAttribute('transform', `rotate(${this.angle.toFixed(1)} 100 100)`);
  }
}
