import { t } from './i18n';
import { ALL_ORDERS, ASTERN_POWER, type AheadOrder, type EngineOrder } from '../data/types';

/**
 * Pirinç makine telgrafı (karar D-01; şartname §5 "ekranda makine kolu").
 * Kol sürüklenir ya da kademeye dokunulur; en yakın kademeye oturur. İçteki kısa ibre makinenin
 * gerçek cevabıdır (gecikmeli). Sol taraf ASTERN: geri yol (tornistan); ileri giderken çekilirse gemiyi hızla durdurur.
 */

export const ORDER_ANGLE: Record<EngineOrder, number> = {
  stop: 0, dead_slow: 25, slow: 50, half: 75, full: 100,
  astern_dead_slow: -25, astern_slow: -50, astern_half: -75, astern_full: -100,
};
const LABEL: Record<EngineOrder, string> = {
  stop: 'STOP', dead_slow: 'DEAD SLOW', slow: 'SLOW', half: 'HALF', full: 'FULL',
  astern_dead_slow: 'DEAD SLOW', astern_slow: 'SLOW', astern_half: 'HALF', astern_full: 'FULL',
};

const R = 80, CX = 100, CY = 104;
function polar(r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
}
function arc(r1: number, r2: number, a1: number, a2: number): string {
  const [x1, y1] = polar(r2, a1), [x2, y2] = polar(r2, a2), [x3, y3] = polar(r1, a2), [x4, y4] = polar(r1, a1);
  return `M${x1},${y1} A${r2},${r2} 0 0 1 ${x2},${y2} L${x3},${y3} A${r1},${r1} 0 0 0 ${x4},${y4}Z`;
}

export interface TelegraphCallbacks {
  onOrder: (o: EngineOrder) => void;
}

export class Telegraph {
  readonly el: HTMLDivElement;
  private svg: SVGSVGElement;
  private lever: SVGGElement;
  private reply: SVGGElement;
  private order: EngineOrder = 'stop';
  private shown = 0;
  private dragging = false;
  private cb: TelegraphCallbacks;

  constructor(cb: TelegraphCallbacks) {
    this.cb = cb;
    this.el = document.createElement('div');
    this.el.className = 'tele';
    let sec = '';
    const sector = (a: number, label: string, kind: 'stop' | 'ahead' | 'astern') => {
      const fill = kind === 'astern' ? '#1d1414' : kind === 'stop' ? '#3a0f0f' : '#1a1c1d';
      const txt = kind === 'astern' ? '#f0b3a8' : kind === 'stop' ? '#ff6b5b' : '#f1e6c8';
      sec += `<path d="${arc(R * 0.42, R - 2, a - 12.5, a + 12.5)}" fill="${fill}" stroke="#7a5a1c" stroke-width="1"/>`;
      const words = label.split(' ');
      const fs = words.length > 1 ? 8 : 11;
      const rot = kind === 'stop' ? 0 : kind === 'astern' ? a + 90 : a - 90;
      words.forEach((w, wi) => {
        const off = words.length > 1 ? (wi === 0 ? -5 : 5) * (kind === 'astern' ? -1 : 1) : 0;
        const [tx, ty] = polar(kind === 'stop' ? R * 0.8 : R * 0.66, a + off);
        sec += `<text x="${tx}" y="${ty}" fill="${txt}" font-size="${fs}" font-weight="700" font-family="Georgia, serif" text-anchor="middle" dominant-baseline="middle" transform="rotate(${rot} ${tx} ${ty})" letter-spacing=".6">${w}</text>`;
      });
    };
    for (const o of ALL_ORDERS) sector(ORDER_ANGLE[o], LABEL[o], o === 'stop' ? 'stop' : o.startsWith('astern') ? 'astern' : 'ahead');
    const lab = (t: string, a: number, c: string) => { const [x, y] = polar(R * 0.3, a); return `<text x="${x}" y="${y}" fill="${c}" font-size="7" font-weight="800" text-anchor="middle" dominant-baseline="middle" letter-spacing="1" font-family="Georgia, serif" transform="rotate(${a} ${x} ${y})">${t}</text>`; };
    const bolts = Array.from({ length: 12 }, (_, i) => { const [x, y] = polar(R + 11.5, i * 30); return `<circle cx="${x}" cy="${y}" r="2" fill="#7a5a1c"/><circle cx="${x - 0.5}" cy="${y - 0.5}" r="1" fill="#fff2c0"/>`; }).join('');
    this.el.innerHTML = `<svg viewBox="0 0 200 200" role="slider" aria-label="${t('tele.caption')}" aria-valuemin="-4" aria-valuemax="4" aria-valuenow="0" tabindex="0">
      <defs>
        <radialGradient id="tg-brass" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#fff3c4"/><stop offset=".35" stop-color="#e2be62"/><stop offset=".75" stop-color="#a77a26"/><stop offset="1" stop-color="#5e4210"/></radialGradient>
        <linearGradient id="tg-bar" x1="0" x2="1"><stop offset="0" stop-color="#6e4f15"/><stop offset=".45" stop-color="#f4dc92"/><stop offset=".6" stop-color="#d1a64a"/><stop offset="1" stop-color="#6e4f15"/></linearGradient>
        <radialGradient id="tg-face" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#26292b"/><stop offset="1" stop-color="#0b0c0d"/></radialGradient>
        <radialGradient id="tg-glass" cx="30%" cy="20%" r="60%"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
        <filter id="tg-sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-opacity=".55"/></filter>
      </defs>
      <circle cx="${CX}" cy="${CY}" r="${R + 15}" fill="url(#tg-brass)" filter="url(#tg-sh)"/>
      <circle cx="${CX}" cy="${CY}" r="${R + 8}" fill="none" stroke="#5e4210" stroke-width="1.5"/>${bolts}
      <circle cx="${CX}" cy="${CY}" r="${R}" fill="url(#tg-face)"/>
      ${sec}${lab('AHEAD', 66, '#c9a24a')}${lab('ASTERN', -66, '#e08a7a')}
      <path id="tg-cap" d="M40,130 A62,62 0 0 0 160,130" fill="none"/>
      <text font-size="6.5" fill="#c9a24a" letter-spacing="2" font-family="Georgia, serif"><textPath href="#tg-cap" startOffset="50%" text-anchor="middle">${t('tele.caption')}</textPath></text>
      <g class="tg-reply"><line x1="${CX}" y1="${CY}" x2="${CX}" y2="${CY - R * 0.38}" stroke="#e9d9a6" stroke-width="2.5" stroke-linecap="round"/></g>
      <circle cx="${CX}" cy="${CY}" r="${R}" fill="url(#tg-glass)" pointer-events="none"/>
      <g class="tg-lever" filter="url(#tg-sh)">
        <path d="M95,104 L96.5,${CY - R - 6} L103.5,${CY - R - 6} L105,104Z" fill="url(#tg-bar)" stroke="#4a330b" stroke-width=".8"/>
        <rect x="88" y="${CY - R - 24}" width="24" height="20" rx="4" fill="url(#tg-bar)" stroke="#4a330b"/>
        <rect x="85" y="${CY - R - 28}" width="30" height="7" rx="3.5" fill="#2b1d12" stroke="#120a05" stroke-width=".8"/>
      </g>
      <circle cx="${CX}" cy="${CY}" r="13" fill="url(#tg-brass)" stroke="#4a330b"/><circle cx="${CX}" cy="${CY}" r="4" fill="#4a330b"/>
    </svg>`;
    this.svg = this.el.querySelector('svg')!;
    this.lever = this.svg.querySelector('.tg-lever')!;
    this.reply = this.svg.querySelector('.tg-reply')!;
    this.svg.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.dragging = true;
      this.svg.setPointerCapture(e.pointerId);
      this.choose(this.angle(e), true);
    });
    this.svg.addEventListener('pointermove', (e) => { if (this.dragging) this.choose(this.angle(e), true); });
    const end = () => { this.dragging = false; };
    this.svg.addEventListener('pointerup', end);
    this.svg.addEventListener('pointercancel', end);
    // klavye erişilebilirliği (ekran okuyucu / harici klavye)
    this.svg.addEventListener('keydown', (e) => {
      const i = ALL_ORDERS.indexOf(this.order);
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') this.setOrder(ALL_ORDERS[Math.min(ALL_ORDERS.length - 1, i + 1)]!, true);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') this.setOrder(ALL_ORDERS[Math.max(0, i - 1)]!, true);
    });
  }

  private angle(e: PointerEvent): number {
    const r = this.svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 200 - CX, y = ((e.clientY - r.top) / r.height) * 200 - CY;
    return (Math.atan2(x, -y) * 180) / Math.PI;
  }

  private choose(a: number, fromDrag: boolean): void {
    // kadranın altı (±130° ötesi) boş: en yakın uca oturur
    a = Math.max(-110, Math.min(110, a));
    let best: EngineOrder = 'stop';
    for (const o of ALL_ORDERS) if (Math.abs(ORDER_ANGLE[o] - a) < Math.abs(ORDER_ANGLE[best] - a)) best = o;
    if (best !== this.order) this.setOrder(best, true);
    if (fromDrag) this.shown = a;
  }

  /** notify=true: oyuncu değiştirdi (zil + geri bildirim). */
  setOrder(o: EngineOrder, notify: boolean): void {
    if (o === this.order) return;
    this.order = o;
    this.svg.setAttribute('aria-valuenow', String(ALL_ORDERS.indexOf(o) - 4));
    this.svg.setAttribute('aria-valuetext', (o.startsWith('astern') ? 'ASTERN ' : '') + LABEL[o]);
    if (notify) this.cb.onOrder(o);
  }

  get current(): EngineOrder {
    return this.order;
  }

  /** Her kare: kol animasyonu + cevap ibresi (gerçek hız oranı −1..1; geri yolda sola). */
  update(dt: number, replyRatio: number, ratios: Record<AheadOrder, number>): void {
    if (!this.dragging) this.shown += (ORDER_ANGLE[this.order] - this.shown) * Math.min(1, dt * 14);
    this.lever.setAttribute('transform', `rotate(${this.shown.toFixed(2)} ${CX} ${CY})`);
    const sgn = replyRatio < 0 ? -1 : 1;
    const v = Math.abs(replyRatio) / (sgn < 0 ? ASTERN_POWER : 1);
    const steps: AheadOrder[] = ['stop', 'dead_slow', 'slow', 'half', 'full'];
    let ra = 0;
    for (let i = 1; i < steps.length; i++) {
      const p = steps[i - 1]!, q = steps[i]!;
      if (v <= ratios[q]) {
        ra = ORDER_ANGLE[p] + ((ORDER_ANGLE[q] - ORDER_ANGLE[p]) * (v - ratios[p])) / Math.max(1e-6, ratios[q] - ratios[p]);
        break;
      }
      ra = ORDER_ANGLE[q];
    }
    this.reply.setAttribute('transform', `rotate(${(sgn * ra).toFixed(2)} ${CX} ${CY})`);
  }
}
