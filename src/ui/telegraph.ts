import { t } from './i18n';
import { ALL_ORDERS, ASTERN_POWER, type AheadOrder, type EngineOrder } from '../data/types';

/**
 * Yat gaz kolu (karar D-27; eski pirinç telgrafın yerine — şartname §5 "ekranda makine kolu").
 * Krom gövdeli ikiz kollu kumanda, arkadan görünüş: tutamak yukarı itilince ileri yol, ortada N (boşta),
 * aşağı çekilince geri yol (ASTERN). Sürüklenir ya da ölçekteki kademeye dokunulur; en yakın kademeye oturur.
 * Yandaki LED çubuk makinenin gerçek cevabıdır (gecikmeli): yeşil ileri, kırmızı geri.
 * Sınıf adı ve arayüz (setOrder, current, update) eski telgrafla aynı — oyun mantığı değişmez.
 */

/** Kademe konumu: −4 (tam geri) … 0 (boşta) … +4 (tam ileri). */
export const ORDER_POS: Record<EngineOrder, number> = {
  stop: 0, dead_slow: 1, slow: 2, half: 3, full: 4,
  astern_dead_slow: -1, astern_slow: -2, astern_half: -3, astern_full: -4,
};
const LABEL: Record<EngineOrder, string> = {
  stop: 'N', dead_slow: 'D.SLOW', slow: 'SLOW', half: 'HALF', full: 'FULL',
  astern_dead_slow: 'D.SLOW', astern_slow: 'SLOW', astern_half: 'HALF', astern_full: 'FULL',
};

const NY = 80; // boşta (N) konumunun y'si
const STEP = 13.5; // kademe aralığı
const yOf = (p: number) => NY - p * STEP;
const CXL = 112; // kol ekseni (x)

export interface TelegraphCallbacks {
  onOrder: (o: EngineOrder) => void;
}

export class Telegraph {
  readonly el: HTMLDivElement;
  private svg: SVGSVGElement;
  private lever: SVGGElement;
  private stem: SVGRectElement;
  private led: SVGRectElement;
  private nLed: SVGCircleElement;
  private order: EngineOrder = 'stop';
  private shown = 0;
  private dragging = false;
  private cb: TelegraphCallbacks;

  constructor(cb: TelegraphCallbacks) {
    this.cb = cb;
    this.el = document.createElement('div');
    this.el.className = 'tele';
    // kademe ölçeği (solda)
    let scale = '';
    for (const o of ALL_ORDERS) {
      const p = ORDER_POS[o], y = yOf(p), ast = p < 0, n = p === 0;
      const col = n ? '#7dffa8' : ast ? '#ff8a7a' : '#eef4f8';
      scale += `<line x1="${n ? 46 : 50}" y1="${y}" x2="62" y2="${y}" stroke="${col}" stroke-width="${n ? 2.2 : 1.4}" stroke-linecap="round"/>`;
      scale += `<text x="${n ? 40 : 46}" y="${y}" fill="${col}" font-size="${n ? 11 : 7.2}" font-weight="800" text-anchor="end" dominant-baseline="middle" font-family="system-ui, sans-serif" letter-spacing=".3">${LABEL[o]}</text>`;
    }
    this.el.innerHTML = `<svg viewBox="0 0 200 200" role="slider" aria-label="${t('tele.caption')}" aria-valuemin="-4" aria-valuemax="4" aria-valuenow="0" tabindex="0">
      <defs>
        <linearGradient id="tg-chrome" x1="0" x2="1"><stop offset="0" stop-color="#5d666d"/><stop offset=".18" stop-color="#eef3f6"/><stop offset=".38" stop-color="#9aa5ad"/><stop offset=".55" stop-color="#ffffff"/><stop offset=".78" stop-color="#7d878f"/><stop offset="1" stop-color="#d9e0e5"/></linearGradient>
        <linearGradient id="tg-chromev" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#b9c3ca"/><stop offset=".55" stop-color="#eef3f6"/><stop offset=".8" stop-color="#6d777e"/><stop offset="1" stop-color="#c4ccd2"/></linearGradient>
        <linearGradient id="tg-grip" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#f7fafc"/><stop offset=".3" stop-color="#ffffff"/><stop offset=".55" stop-color="#8b959c"/><stop offset=".8" stop-color="#d8dfe4"/><stop offset="1" stop-color="#5d666d"/></linearGradient>
        <linearGradient id="tg-plate" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2a3136"/><stop offset="1" stop-color="#07090b"/></linearGradient>
        <linearGradient id="tg-panel" x1="0" x2="1"><stop offset="0" stop-color="#0d1114" stop-opacity=".82"/><stop offset="1" stop-color="#1b2228" stop-opacity=".82"/></linearGradient>
        <filter id="tg-sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-opacity=".55"/></filter>
      </defs>
      <rect x="4" y="4" width="192" height="192" rx="22" fill="url(#tg-panel)" stroke="#55616a" stroke-width="1"/>
      <text x="31" y="17" fill="#9fdcff" font-size="7" font-weight="800" text-anchor="middle" letter-spacing="1" font-family="system-ui, sans-serif">▲ ${t('tele.ahead')}</text>
      <text x="31" y="${yOf(-4) + 16}" fill="#ff8a7a" font-size="7" font-weight="800" text-anchor="middle" letter-spacing="1" font-family="system-ui, sans-serif">▼ ${t('tele.astern')}</text>
      ${scale}
      <rect class="tg-slot" x="${CXL - 4}" y="${yOf(4) - 6}" width="8" height="${yOf(-4) - yOf(4) + 12}" rx="4" fill="#050708" stroke="#3c464d"/>
      <rect class="tg-led" x="${CXL + 9}" y="${NY}" width="4" height="0" rx="2" fill="#3cff8a"/>
      <!-- taban plakası (siyah, vidalı) ve krom gövde -->
      <rect x="60" y="164" width="104" height="28" rx="9" fill="url(#tg-plate)" stroke="#9aa5ad" stroke-width="1.2" filter="url(#tg-sh)"/>
      ${[66, 158].map((x) => `<circle cx="${x}" cy="170" r="2.4" fill="url(#tg-chrome)"/><circle cx="${x}" cy="186" r="2.4" fill="url(#tg-chrome)"/>`).join('')}
      <circle cx="94" cy="181" r="4.2" fill="url(#tg-chromev)" stroke="#2a3136"/><circle cx="130" cy="181" r="4.2" fill="url(#tg-chromev)" stroke="#2a3136"/>
      <circle class="tg-n" cx="${CXL}" cy="181" r="3.2" fill="#2a3a30"/>
      <path d="M70,166 L74,${yOf(-4) + 14} Q${CXL},${yOf(-4) + 4} 150,${yOf(-4) + 14} L154,166 Z" fill="url(#tg-chrome)" stroke="#4a545b" stroke-width="1" filter="url(#tg-sh)"/>
      <rect class="tg-stem" x="${CXL - 3.5}" y="${NY}" width="7" height="${yOf(-4) + 14 - NY}" fill="url(#tg-chrome)" stroke="#4a545b" stroke-width=".6"/>
      <g class="tg-lever" filter="url(#tg-sh)">
        <rect x="${CXL - 44}" y="-9" width="40" height="18" rx="9" fill="url(#tg-grip)" stroke="#4a545b" stroke-width=".8"/>
        <rect x="${CXL + 4}" y="-9" width="40" height="18" rx="9" fill="url(#tg-grip)" stroke="#4a545b" stroke-width=".8"/>
        <rect x="${CXL - 6}" y="-6" width="12" height="12" rx="2" fill="url(#tg-chromev)" stroke="#4a545b" stroke-width=".6"/>
        <ellipse cx="${CXL - 33}" cy="-4" rx="9" ry="1.6" fill="#fff" opacity=".85"/><ellipse cx="${CXL + 15}" cy="-4" rx="9" ry="1.6" fill="#fff" opacity=".85"/>
      </g>
    </svg>`;
    this.svg = this.el.querySelector('svg')!;
    this.lever = this.svg.querySelector('.tg-lever')!;
    this.stem = this.svg.querySelector('.tg-stem')!;
    this.led = this.svg.querySelector('.tg-led')!;
    this.nLed = this.svg.querySelector('.tg-n')!;
    this.svg.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.dragging = true;
      this.svg.setPointerCapture(e.pointerId);
      this.choose(this.posAt(e));
    });
    this.svg.addEventListener('pointermove', (e) => { if (this.dragging) this.choose(this.posAt(e)); });
    const end = () => { this.dragging = false; };
    this.svg.addEventListener('pointerup', end);
    this.svg.addEventListener('pointercancel', end);
    // klavye erişilebilirliği (ekran okuyucu / harici klavye)
    this.svg.addEventListener('keydown', (e) => {
      const i = ALL_ORDERS.indexOf(this.order);
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') this.setOrder(ALL_ORDERS[Math.min(ALL_ORDERS.length - 1, i + 1)]!, true);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') this.setOrder(ALL_ORDERS[Math.max(0, i - 1)]!, true);
    });
    this.place(0);
  }

  /** Parmağın konumu → sürekli kademe değeri (−4..4). Ekrandaki gerçek boyuttan hesaplanır. */
  private posAt(e: PointerEvent): number {
    const r = this.svg.getBoundingClientRect();
    const y = ((e.clientY - r.top) / r.height) * 200;
    return Math.max(-4, Math.min(4, (NY - y) / STEP));
  }

  private choose(p: number): void {
    const want = Math.round(p);
    const best = ALL_ORDERS.find((o) => ORDER_POS[o] === want) ?? 'stop';
    if (best !== this.order) this.setOrder(best, true);
    this.shown = p;
  }

  private place(p: number): void {
    const y = yOf(p);
    // arkadan bakış: ileri itilen tutamak biraz uzaklaşır (küçülür), geri çekilen yaklaşır
    const s = 0.99 - 0.0175 * p;
    this.lever.setAttribute('transform', `translate(0 ${y.toFixed(2)}) translate(${CXL} 0) scale(${s.toFixed(3)}) translate(${-CXL} 0)`);
    this.stem.setAttribute('y', y.toFixed(2));
    this.stem.setAttribute('height', Math.max(0, yOf(-4) + 14 - y).toFixed(2));
  }

  /** notify=true: oyuncu değiştirdi (ses + geri bildirim). */
  setOrder(o: EngineOrder, notify: boolean): void {
    if (o === this.order) return;
    this.order = o;
    this.svg.setAttribute('aria-valuenow', String(ORDER_POS[o]));
    this.svg.setAttribute('aria-valuetext', (o.startsWith('astern') ? 'ASTERN ' : o === 'stop' ? '' : 'AHEAD ') + LABEL[o]);
    if (notify) this.cb.onOrder(o);
  }

  get current(): EngineOrder {
    return this.order;
  }

  /** Her kare: kol animasyonu + makine cevabı LED çubuğu (gerçek hız oranı −1..1). */
  update(dt: number, replyRatio: number, ratios: Record<AheadOrder, number>): void {
    if (!this.dragging) this.shown += (ORDER_POS[this.order] - this.shown) * Math.min(1, dt * 14);
    this.place(this.shown);
    const sgn = replyRatio < 0 ? -1 : 1;
    const v = Math.abs(replyRatio) / (sgn < 0 ? ASTERN_POWER : 1);
    const steps: AheadOrder[] = ['stop', 'dead_slow', 'slow', 'half', 'full'];
    let rp = 0;
    for (let i = 1; i < steps.length; i++) {
      const p = steps[i - 1]!, q = steps[i]!;
      if (v <= ratios[q]) {
        rp = i - 1 + (v - ratios[p]) / Math.max(1e-6, ratios[q] - ratios[p]);
        break;
      }
      rp = i;
    }
    const yr = yOf(sgn * rp);
    this.led.setAttribute('y', Math.min(NY, yr).toFixed(2));
    this.led.setAttribute('height', Math.abs(yr - NY).toFixed(2));
    this.led.setAttribute('fill', sgn < 0 ? '#ff5a4a' : '#3cff8a');
    this.nLed.setAttribute('fill', this.order === 'stop' ? '#3cff8a' : '#2a3a30');
  }
}
