import { bearing, KNOT } from '../core/math';
import { ENGINE_ORDERS, type EngineOrder, type HullZone, type MapConfig } from '../data/types';
import type { Mission } from '../rules/mission';
import type { Camera } from './camera';
import { t } from './i18n';

/**
 * Oyun içi gösterge paneli (şartname §6):
 *  üst: görev, kalan mesafe, pusula/rota, hava, hasar; sağ üst: mini harita (büyük haritalarda)
 *  alt: dümen göstergesi (yalnızca gösterge — dümen eğimle kullanılır), hız, makine telgrafı
 */

export interface HudCallbacks {
  onOrder: (o: EngineOrder) => void;
  onPause: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

const ZONES: HullZone[] = ['bow', 'port', 'starboard', 'stern'];

export class Hud {
  readonly root: HTMLDivElement;
  private title = el('div', 'hud-title');
  private dist = el('div', 'hud-dist');
  private compassArrow = el('div', 'hud-compass-arrow');
  private compassText = el('div', 'hud-compass-text');
  private wind = el('div', 'hud-wind');
  private hull = el('div', 'hud-hull');
  private zoneEls = new Map<HullZone, HTMLElement>();
  private minimap = el('canvas', 'hud-minimap');
  private hint = el('div', 'hud-hint');
  private warn = el('div', 'hud-warn');
  private rudderTarget = el('div', 'rudder-target');
  private rudderActual = el('div', 'rudder-actual');
  private rudderText = el('div', 'rudder-text');
  private speed = el('div', 'hud-speed');
  private orderBtns = new Map<EngineOrder, HTMLButtonElement>();
  private miniBase: HTMLCanvasElement | null = null;
  private miniScale = 1;
  private hintUntil = 0;
  private lastHintKey = '';

  constructor(cb: HudCallbacks) {
    this.root = el('div', 'hud');

    const top = el('div', 'hud-top');
    const pause = el('button', 'hud-btn hud-pause', '<span aria-hidden="true">❚❚</span>');
    pause.setAttribute('aria-label', t('pause.title'));
    pause.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      cb.onPause();
    });
    const mission = el('div', 'hud-mission');
    mission.append(this.title, this.dist);
    const compass = el('div', 'hud-compass');
    compass.append(this.compassArrow, this.compassText);
    top.append(pause, mission, compass);

    const row2 = el('div', 'hud-row2');
    for (const z of ZONES) {
      const zEl = el('div', `hull-zone hull-${z}`);
      this.zoneEls.set(z, zEl);
      this.hull.append(zEl);
    }
    this.hull.title = t('result.hull');
    row2.append(this.wind, this.hull);

    const bottom = el('div', 'hud-bottom');
    const rudder = el('div', 'rudder');
    const bar = el('div', 'rudder-bar');
    bar.append(el('div', 'rudder-center'), this.rudderTarget, this.rudderActual);
    rudder.append(el('span', 'rudder-port', t('hud.port')), bar, el('span', 'rudder-stbd', t('hud.stbd')));
    const mid = el('div', 'hud-mid');
    mid.append(rudder, this.rudderText, this.speed);
    const tele = el('div', 'telegraph');
    tele.setAttribute('role', 'radiogroup');
    for (const o of ENGINE_ORDERS) {
      const b = el('button', 'tele-btn', t(`order.${o}`));
      b.dataset.order = o;
      b.setAttribute('role', 'radio');
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        cb.onOrder(o);
      });
      this.orderBtns.set(o, b);
      tele.append(b);
    }
    bottom.append(mid, tele);

    this.root.append(top, row2, this.minimap, this.hint, this.warn, bottom);
  }

  /** HUD'un kapladığı üst/alt yükseklikler (kamera bunları oyun alanından çıkarır). */
  insets(): { top: number; bottom: number } {
    const top = this.root.querySelector('.hud-row2') as HTMLElement;
    const bottom = this.root.querySelector('.hud-bottom') as HTMLElement;
    return {
      top: top ? top.getBoundingClientRect().bottom : 90,
      bottom: bottom ? window.innerHeight - bottom.getBoundingClientRect().top : 120,
    };
  }

  setup(m: Mission, cam: Camera): void {
    this.title.textContent = m.level.title.tr;
    this.minimap.style.display = cam.mode === 'follow' ? 'block' : 'none';
    if (cam.mode === 'follow') this.buildMinimap(m.world.config);
    this.hint.classList.remove('show');
    this.lastHintKey = '';
  }

  private buildMinimap(cfg: MapConfig): void {
    const maxW = 96;
    const maxH = 132;
    this.miniScale = Math.min(maxW / cfg.size.w, maxH / cfg.size.h);
    const w = Math.round(cfg.size.w * this.miniScale);
    const h = Math.round(cfg.size.h * this.miniScale);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.minimap.width = w * dpr;
    this.minimap.height = h * dpr;
    this.minimap.style.width = `${w}px`;
    this.minimap.style.height = `${h}px`;
    const base = document.createElement('canvas');
    base.width = w * dpr;
    base.height = h * dpr;
    const g = base.getContext('2d')!;
    g.scale(dpr * this.miniScale, dpr * this.miniScale);
    g.fillStyle = '#0e5a7e';
    g.fillRect(0, 0, cfg.size.w, cfg.size.h);
    const fills: Record<string, string> = { land: '#7a9a57', rock: '#3a3f44', pier: '#c9c3b6', shoal: '#8fe3d3' };
    for (const kind of ['shoal', 'land', 'pier', 'rock']) {
      g.fillStyle = fills[kind]!;
      for (const a of cfg.areas.filter((x) => x.kind === kind)) {
        g.beginPath();
        a.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
        g.fill();
      }
    }
    this.miniBase = base;
  }

  private drawMinimap(m: Mission, cam: Camera): void {
    if (!this.miniBase) return;
    const g = this.minimap.getContext('2d')!;
    const dpr = this.minimap.width / parseFloat(this.minimap.style.width);
    const k = this.miniScale * dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.miniBase, 0, 0);
    // görünür alan
    const vw = window.innerWidth / cam.ppm;
    const vh = window.innerHeight / cam.ppm;
    const sc = cam.screenCenter;
    const left = cam.center.x - sc.x / cam.ppm;
    const topY = cam.center.y - sc.y / cam.ppm;
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.lineWidth = 1;
    g.strokeRect(left * k, topY * k, vw * k, vh * k);
    // hedef
    const z = m.level.goal.zone;
    g.fillStyle = '#ffd166';
    g.beginPath();
    g.arc(z.x * k, z.y * k, Math.max(3 * dpr, z.radius * k), 0, Math.PI * 2);
    g.fill();
    // gemi
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(m.state.pos.x * k, m.state.pos.y * k, 2.6 * dpr, 0, Math.PI * 2);
    g.fill();
  }

  showHint(key: string, now: number): void {
    if (key === this.lastHintKey) return;
    this.lastHintKey = key;
    this.hint.textContent = t(key);
    this.hint.classList.add('show');
    this.hintUntil = now + 6;
  }

  update(m: Mission, cam: Camera, rudderTargetDeg: number, order: EngineOrder, extraWarning: string | null): void {
    const s = m.state;
    // Görev ipuçları (simülasyon zamanına göre)
    for (const h of m.level.tutorialHints) if (m.time >= h.atSec && m.time < h.atSec + 6) this.showHint(h.textKey, m.time);
    if (m.time > this.hintUntil) this.hint.classList.remove('show');

    this.dist.textContent = `${t('hud.dist')}: ${Math.round(m.distanceToGoal)} m`;
    const brg = bearing(s.pos, m.level.goal.zone);
    this.compassText.textContent = `${Math.round(s.headingDeg).toString().padStart(3, '0')}°`;
    // ok, geminin burnuna göre hedefin yönünü gösterir
    this.compassArrow.style.transform = `rotate(${brg - s.headingDeg}deg)`;

    const w = m.weather;
    this.wind.innerHTML = `<span class="wind-arrow" style="transform:rotate(${w.windFromDeg + 180}deg)">↑</span> ${w.windSpeed.toFixed(0)} m/s · ${t(`weather.${w.keyframe.type}`)}`;

    for (const z of ZONES) {
      const ratio = s.hp[z] / m.ship.hpByZone[z];
      const e = this.zoneEls.get(z)!;
      e.dataset.state = ratio > 0.7 ? 'ok' : ratio > 0.35 ? 'warn' : 'bad';
    }

    const limit = m.ship.rudder.limitDeg;
    const pct = (v: number) => `${50 + (v / limit) * 50}%`;
    this.rudderTarget.style.left = pct(rudderTargetDeg);
    this.rudderActual.style.left = pct(s.rudderDeg);
    const rd = Math.round(s.rudderDeg);
    this.rudderText.textContent = rd === 0 ? '0°' : `${Math.abs(rd)}° ${rd > 0 ? t('hud.stbd') : t('hud.port')}`;
    this.speed.innerHTML = `${(Math.abs(s.u) / KNOT).toFixed(1)}<small> kn</small>`;

    for (const [o, b] of this.orderBtns) {
      const on = o === order;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', String(on));
    }

    const gh = m.goalHint();
    const warning = extraWarning ?? (gh === 'too_fast' ? t('hud.too_fast') : gh === 'wrong_heading' ? t('hud.wrong_heading') : null);
    this.warn.textContent = warning ?? '';
    this.warn.classList.toggle('show', !!warning);

    if (cam.mode === 'follow') this.drawMinimap(m, cam);
  }
}
