import { t } from './i18n';
import { clampWheel, HELM_FULL_DEG, pointerAngle, unwrapDelta } from '../input/helm';

/**
 * Tahta gemi dümeni (karar D-02). Parmakla tekerleğin etrafında döndürülür; çift dokunuş ortalar.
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
    let spokes = '';
    for (let i = 0; i < 8; i++) {
      const a = i * 45;
      const isTop = i === 0;
      spokes += `<g transform="rotate(${a} ${C} ${C})">
        <rect x="${C - 3.2}" y="${C - 93}" width="6.4" height="80" rx="3" fill="url(#hm-spoke)" stroke="#3b220e" stroke-width=".8"/>
        <path d="M${C - 5},${C - 93} q5,-10 10,0 l-1.5,-9 q-3.5,-6 -7,0 z" fill="${isTop ? '#e9c46a' : 'url(#hm-spoke)'}" stroke="#3b220e" stroke-width=".8"/>
        <ellipse cx="${C}" cy="${C - 103}" rx="6" ry="8" fill="${isTop ? '#f4d27a' : 'url(#hm-knob)'}" stroke="#3b220e" stroke-width=".8"/>
      </g>`;
    }
    this.el.innerHTML = `<svg viewBox="-12 -12 224 224" role="slider" aria-label="${t('helm.label')}" aria-valuemin="${-HELM_FULL_DEG}" aria-valuemax="${HELM_FULL_DEG}" aria-valuenow="0" tabindex="0">
      <defs>
        <linearGradient id="hm-spoke" x1="0" x2="1"><stop offset="0" stop-color="#5a3518"/><stop offset=".5" stop-color="#a8703b"/><stop offset="1" stop-color="#5a3518"/></linearGradient>
        <radialGradient id="hm-knob" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#c58a4c"/><stop offset="1" stop-color="#5a3518"/></radialGradient>
        <radialGradient id="hm-rim" cx="50%" cy="50%" r="50%"><stop offset=".82" stop-color="#6b3f1c"/><stop offset=".9" stop-color="#b47a42"/><stop offset="1" stop-color="#4a2a10"/></radialGradient>
        <radialGradient id="hm-hub" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#fff3c4"/><stop offset=".4" stop-color="#e2be62"/><stop offset="1" stop-color="#6e4f15"/></radialGradient>
        <filter id="hm-sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-opacity=".55"/></filter>
      </defs>
      <g class="hm-wheel" filter="url(#hm-sh)">
        ${spokes}
        <circle cx="${C}" cy="${C}" r="74" fill="none" stroke="url(#hm-rim)" stroke-width="15"/>
        <circle cx="${C}" cy="${C}" r="81" fill="none" stroke="#3b220e" stroke-width="1"/>
        <circle cx="${C}" cy="${C}" r="67" fill="none" stroke="#3b220e" stroke-width="1"/>
        ${Array.from({ length: 16 }, (_, i) => { const a = ((i * 22.5 + 11.25) * Math.PI) / 180; return `<circle cx="${C + Math.sin(a) * 74}" cy="${C - Math.cos(a) * 74}" r="1.6" fill="#e2be62"/>`; }).join('')}
        <circle cx="${C}" cy="${C}" r="22" fill="url(#hm-hub)" stroke="#4a330b"/>
        <circle cx="${C}" cy="${C}" r="13" fill="none" stroke="#6e4f15" stroke-width="1.5"/>
        <circle cx="${C}" cy="${C}" r="5" fill="#4a330b"/>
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
