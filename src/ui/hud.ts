import { bearing, KNOT } from '../core/math';
import type { EngineOrder, HullZone, MapConfig } from '../data/types';
import type { Mission } from '../rules/mission';
import type { CameraRig } from './camera3d';
import { loc, t } from './i18n';
import { MessageQueue } from './msgQueue';
import { HornControl } from './horn';
import { Telegraph } from './telegraph';
import type { HeightField } from '../world/terrain';
import { cpa, RESTRICTED_VIS_M, type EncounterRecord } from '../rules/colreg';
import { propAreas } from '../world/map';
import { Helm } from './helm';

/**
 * Oyun içi köprüüstü göstergeleri (şartname §6; karar D-01):
 *  üst: görev + kalan mesafe + hava, kayan pusula şeridi; sağ üst: yuvarlak mini harita (takip modunda)
 *  sol: gövde hasarı (4 bölge), su alma, makine/dümen durumu
 *  alt: tahta dümen (D-02, çevrilerek kullanılır) ve pirinç makine telgrafı; ortada dümen açısı göstergesi ve hız
 * Ses kapalıyken de tüm kritik uyarılar görseldir (T14).
 */

export interface HudCallbacks {
  onOrder: (o: EngineOrder) => void;
  onPause: () => void;
  /** Kamerayı 180° çevir (D-06). */
  onCameraFlip?: () => void;
  /** Dış / kokpit kamera geçişi (D-19). */
  onCameraView?: () => void;
  /** Düdük basılı / bırakıldı (D-55). */
  onHorn?: (on: boolean) => void;
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const ZONES: HullZone[] = ['bow', 'port', 'starboard', 'stern'];

function rudderSVG(): string {
  const cx = 75, cy = 70, r = 60;
  const p = (deg: number, rr: number) => { const a = ((deg - 90) * Math.PI) / 180; return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)] as const; };
  const arcP = (a1: number, a2: number, col: string) => { const [x1, y1] = p(a1, r), [x2, y2] = p(a2, r); return `<path d="M${x1},${y1} A${r},${r} 0 0 1 ${x2},${y2}" fill="none" stroke="${col}" stroke-width="5"/>`; };
  let ticks = '';
  for (let d = -35; d <= 35; d += 5) {
    const [x1, y1] = p(d * 2, r - 2), [x2, y2] = p(d * 2, r - (d % 10 === 0 ? 11 : 7));
    ticks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f2ead6" stroke-width="${d % 10 === 0 ? 1.6 : 1}" opacity=".8"/>`;
  }
  const lab = (d: number) => { const [x, y] = p(d * 2, r - 19); return `<text x="${x}" y="${y}" font-size="8" fill="#f2ead6" text-anchor="middle" dominant-baseline="middle" font-weight="700">${Math.abs(d)}</text>`; };
  return `<svg viewBox="0 0 150 76" aria-hidden="true">${arcP(-70, -2, '#d6455a')}${arcP(2, 70, '#2fae6e')}${ticks}${lab(-30)}${lab(-10)}${lab(10)}${lab(30)}
    <text x="12" y="74" font-size="8" font-weight="800" fill="#e86c7c">${t('hud.port')}</text>
    <text x="138" y="74" font-size="8" font-weight="800" text-anchor="end" fill="#5fd39a">${t('hud.stbd')}</text>
    <g class="r-target"><line x1="${cx}" y1="${cy - r + 2}" x2="${cx}" y2="${cy - r + 14}" stroke="#fff" stroke-width="2" opacity=".7"/></g>
    <g class="r-needle"><line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - r + 4}" stroke="#ffb347" stroke-width="3" stroke-linecap="round"/></g>
    <circle cx="${cx}" cy="${cy}" r="5" fill="#c9a24a" stroke="#4a330b"/></svg>`;
}

/** Yakınlaştırma ipucu oturumda bir kez gösterilir. */
let zoomTipShown = false;

interface Focus { id: string; since: number }
const FOCUS_SEC = 7;

/**
 * Kaptan hangi gemiden söz etsin? En acil olandan; ama seçtiği gemiyi en az FOCUS_SEC izler. Yoksa benzer yakınlıktaki
 * iki gemi arasında saniyede bir gidip gelip okunmaz oluyordu (D-100). Çok daha acil bir tehlike beklemez.
 * @param c aciliyete göre sıralı (u = çatışmaya kalan süre, s)
 */
export function pickAdvice(c: { id: string; u: number }[], cur: Focus | null, now: number): Focus | null {
  const top = c[0];
  if (!top) return null;
  const held = cur && c.find((x) => x.id === cur.id);
  if (held && (held.id === top.id || (now - cur.since < FOCUS_SEC && !(top.u < 12 && top.u < held.u * 0.5)))) return cur;
  return { id: top.id, since: now };
}

/** Kaptanın önerisi: sancakta kıyı varsa "sancağa dön" demez; yol verilmiyorsa kaçınmayı söyler (D-93). */
export function adviceKey(r: Pick<EncounterRecord, 'type' | 'tight' | 'forced' | 'mayAct'>): string {
  if ((r.type === 'head_on' || r.type === 'crossing_give_way') && r.tight) return `asst.${r.type}_tight`;
  if (r.type === 'crossing_stand_on' || r.type === 'sail_stand_on') {
    if (r.mayAct) return r.tight ? 'asst.stand_on_act_tight' : 'asst.stand_on_act';
    if (r.forced) return 'asst.stand_on_bend';
  }
  return `asst.${r.type}`;
}

export class Hud {
  private off = new AbortController();
  readonly root: HTMLDivElement;
  readonly telegraph: Telegraph;
  readonly helm: Helm;
  readonly horn: HornControl;
  private sayN = 0;
  private q = <T extends Element>(sel: string) => this.root.querySelector(sel) as T;
  private miniScale = 1;
  private rig: CameraRig | null = null;
  private msgs = new MessageQueue();
  private msgHtml = '';
  private minimap: HTMLCanvasElement;

  constructor(cb: HudCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'hud';
    let ticks = '';
    for (let d = -360; d <= 720; d += 5) {
      ticks += `<i class="${d % 15 === 0 ? 'big' : ''}" style="left:${d * 3}px"></i>`;
      if (d % 30 === 0) {
        const n = ((d % 360) + 360) % 360;
        const nm = ({ 0: t('compass.n'), 90: t('compass.e'), 180: t('compass.s'), 270: t('compass.w') } as Record<number, string>)[n] ?? String(n);
        ticks += `<em style="left:${d * 3}px">${nm}</em>`;
      }
    }
    this.root.innerHTML = `
      <div class="top">
        <button class="panel hud-pause" aria-label="${t('pause.menu_btn')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5h16M4 12h16M4 17.5h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
        <div class="panel mission"><b class="m-title"></b><span class="m-sub"></span></div>
        <div class="panel tape"><div class="ticks">${ticks}</div><div class="lub"></div><div class="hdg">000°</div><div class="goal-mark" title="${t('hud.goal')}"></div></div>
      </div>
      <div class="mini"><canvas width="168" height="168"></canvas></div>
      <button class="panel cam-flip" aria-label="${t('hud.camera_flip')}"><svg viewBox="-20 -20 40 40" aria-hidden="true"><g class="cam-rose"><path d="M0 -15 L5 0 L0 -3 L-5 0Z" fill="#ff6b5a"/><path d="M0 15 L5 0 L0 3 L-5 0Z" fill="#e8e2d0"/><text y="-8" text-anchor="middle" font-size="7" font-weight="800" fill="#fff" class="cam-n">N</text></g><path d="M13 -9 A15 15 0 0 1 13 9" fill="none" stroke="#c9a24a" stroke-width="2.4"/><path d="M13 9 l-4 -1 l4 4 l1 -4z" fill="#c9a24a"/></svg></button>
      <button class="panel cam-view" aria-label="${t('hud.camera_view')}" title="${t('hud.camera_view')}"><svg viewBox="-20 -20 40 40" aria-hidden="true"><circle r="12" fill="none" stroke="#e8d49a" stroke-width="2.6"/><circle r="3.2" fill="#e8d49a"/><g stroke="#e8d49a" stroke-width="2.2" stroke-linecap="round"><path d="M0 -3 V-12 M2.6 1.5 L10.4 6 M-2.6 1.5 L-10.4 6"/><path d="M0 -12 V-17 M10.4 6 L14.7 8.5 M-10.4 6 L-14.7 8.5 M0 12 V17 M10.4 -6 L14.7 -8.5 M-10.4 -6 L-14.7 -8.5"/></g></svg><span class="cam-view-lbl"></span></button>
      <div class="panel status calm" title="${t('hud.damage_tip')}"><span class="st-title">${t('hud.damage')}</span>
        <div class="hull" aria-label="${t('result.hull')}">${ZONES.map((z) => `<i class="hz hz-${z}"></i>`).join('')}</div>
        <div class="sys"><span class="flood-l">${t('hud.flood')}</span><div class="flood"><b></b></div><span class="sys-eng">⚙</span><span class="sys-rud">⎈</span></div>
      </div>
      <div class="msgs">
        <div class="warn" role="alert"></div>
        <div class="assist" role="status" aria-live="polite" data-label="⚓ ${t('hud.captain')}"></div>
      </div>
      <div class="panel instr"><div class="rudder">${rudderSVG()}</div><div class="speed">0.0<small>kn</small></div><div class="order">STOP</div><div class="tleft" title="${t('hud.time_left')}"></div></div>
      <div class="bottom"></div>`;
    this.helm = new Helm(() => undefined);
    this.horn = new HornControl((on) => cb.onHorn?.(on), (txt) => this.say(txt));
    this.telegraph = new Telegraph({ onOrder: cb.onOrder });
    // gösterge dümen ile telgraf arasına oturur (tekneyi örtmez)
    // D-51: altta ortada dümen, sağda gaz kolu; hız göstergesi sağdaki simgelerin altında (yerinde kalır)
    this.q<HTMLElement>('.bottom').append(this.horn.el, this.helm.el, this.telegraph.el);
    // kokpitte yarı saydam kontroller dokunulurken tam görünür (D-22)
    for (const el of [this.helm.el, this.telegraph.el]) {
      el.addEventListener('pointerdown', () => el.classList.add('touching'));
      for (const ev of ['pointerup', 'pointercancel'] as const) window.addEventListener(ev, () => el.classList.remove('touching'), { signal: this.off.signal });
    }
    this.q<HTMLElement>('.hud-pause').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      cb.onPause();
    });
    this.minimap = this.q<HTMLCanvasElement>('.mini canvas');
    this.q<HTMLElement>('.cam-flip').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      cb.onCameraFlip?.();
    });
    this.q<HTMLElement>('.cam-view').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      cb.onCameraView?.();
    });
  }

  /** Kamera görünümüne göre: kokpitte mini harita hep açık, 180° çevirme gizli. */
  applyView(rig: CameraRig): void {
    this.rig = rig;
    const cockpit = rig.view === 'cockpit';
    this.q<HTMLElement>('.mini').style.display = rig.mode === 'follow' || cockpit ? 'block' : 'none';
    this.q<HTMLElement>('.cam-flip').style.visibility = cockpit ? 'hidden' : 'visible';
    this.q<HTMLElement>('.cam-view').classList.toggle('on', cockpit);
    // kokpitte tam ekran düzeni: başlık gizli, pusula şeridi üstte tek satır, mesajlar üstte üst üste (D-21)
    this.root.classList.toggle('cockpit', cockpit);
    this.q<HTMLElement>('.cam-view-lbl').textContent = cockpit ? t('hud.view_out') : t('hud.view_in');
  }

  setup(m: Mission, rig: CameraRig): void {
    this.q<HTMLElement>('.m-title').textContent = loc(m.level.title);
    this.applyView(rig);
    this.buildMinimap(m.world.config);
    this.telegraph.setOrder(m.level.spawn.engineOrder, false);
    this.helm.set(0);
    this.msgs.reset();
  }

  /**
   * Mini harita (D-73): oyuncu merkezde, kamerayla aynı yöne döner (ana görüntüde yukarısı neresiyse mini haritada da
   * orası), çevresindeki ~MINI_R metreyi gösterir. Hedef daire dışındaysa kenarda ok.
   */
  private buildMinimap(cfg: MapConfig): void {
    const PX = 2.2; // taban görüntüde metre başına piksel (yakınlaştırınca keskin kalsın)
    const long = Math.max(cfg.size.w, cfg.size.h);
    const k = Math.min(PX, Math.max(2400 / long, Math.min(4096 / long, Math.sqrt(3e6 / (cfg.size.w * cfg.size.h)))));
    this.miniScale = k;
    const off = document.createElement('canvas');
    off.width = Math.ceil(cfg.size.w * k);
    off.height = Math.ceil(cfg.size.h * k);
    const g = off.getContext('2d')!;
    g.scale(k, k);
    g.fillStyle = '#16506d';
    g.fillRect(0, 0, cfg.size.w, cfg.size.h);
    const fills: Record<string, string> = { shoal: '#56b3ad', land: '#5d7b45', pier: '#c9c3b6', rock: '#55585c', wreck: '#ff8a3a' };
    const allAreas = [...cfg.areas, ...propAreas(cfg.props)];
    for (const kind of ['shoal', 'land', 'pier', 'rock', 'wreck']) {
      g.fillStyle = fills[kind]!;
      for (const a of allAreas.filter((x) => x.kind === kind)) {
        g.beginPath();
        a.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
        g.fill();
      }
    }
    // Harita sınırı: sarı kesik çizgi (3D'deki sarı sınır şamandıraları, D-15)
    g.strokeStyle = '#ffcc00';
    g.lineWidth = 3 / k;
    g.setLineDash([10 / k, 8 / k]);
    g.strokeRect(0, 0, cfg.size.w, cfg.size.h);
    this.miniMap = off;
  }

  /**
   * Güvenlik derinliği (D-100): bu teknenin oturacağı sığ şerit mini haritada açık turkuaz boyanır — gerçek seyir
   * cihazlarındaki gibi. Yoksa büyük tekne, haritada "su" görünen yerde karaya oturuyordu.
   * @param need gereken en az derinlik (su çekimi + emniyet payı)
   */
  paintShallows(f: HeightField, need: number): void {
    if (!this.miniMap) return;
    const c = document.createElement('canvas');
    c.width = f.cols;
    c.height = f.rows;
    const g = c.getContext('2d')!, img = g.createImageData(f.cols, f.rows);
    for (let i = 0; i < f.heights.length; i++) {
      const depth = -f.heights[i]!;
      if (depth <= 0 || depth >= need) continue;
      img.data.set([86, 179, 173, 255], i * 4);
    }
    g.putImageData(img, 0, 0);
    const m = this.miniMap.getContext('2d')!;
    m.save();
    m.imageSmoothingEnabled = false;
    m.beginPath();
    m.rect(0, 0, this.miniMap.width / this.miniScale, this.miniMap.height / this.miniScale);
    m.clip();
    m.drawImage(c, f.originX - f.cell / 2, f.originZ - f.cell / 2, f.cols * f.cell, f.rows * f.cell);
    m.restore();
  }

  private miniMap: HTMLCanvasElement | null = null;
  private miniYaw = 0;
  /** Mini haritanın yarıçapı (metre): küçük haritada tamamı, büyükte çevre. */
  private miniRadius(cfg: MapConfig): number {
    return Math.max(140, Math.min(260, Math.max(cfg.size.w, cfg.size.h) * 0.2));
  }

  private drawMinimap(m: Mission): void {
    if (!this.miniMap) return;
    const g = this.minimap.getContext('2d')!;
    const cfg = m.world.config;
    const n = this.minimap.width;
    const R = this.miniRadius(cfg);
    const s = n / 2 / R; // ekran px / metre
    const k = this.miniScale;
    const p = m.state.pos;
    const rot = (-this.miniYaw * Math.PI) / 180;
    const toScreen = (x: number, y: number): [number, number] => {
      const dx = x - p.x, dy = y - p.y;
      return [n / 2 + (dx * Math.cos(rot) - dy * Math.sin(rot)) * s, n / 2 + (dx * Math.sin(rot) + dy * Math.cos(rot)) * s];
    };
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#0b2f42';
    g.fillRect(0, 0, n, n);
    g.save();
    g.translate(n / 2, n / 2);
    g.rotate(rot);
    g.scale(s / k, s / k);
    g.translate(-p.x * k, -p.y * k);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.miniMap, 0, 0);
    g.restore();
    // hedef: içerideyse sarı daire, dışarıdaysa kenarda ok
    const z = m.level.goal.zone;
    const [zx, zy] = toScreen(z.x, z.y);
    const dz = Math.hypot(zx - n / 2, zy - n / 2);
    g.fillStyle = '#ffd166';
    if (dz < n / 2 - 6) {
      g.beginPath();
      g.arc(zx, zy, Math.max(4, z.radius * s), 0, Math.PI * 2);
      g.fill();
    } else {
      const a = Math.atan2(zy - n / 2, zx - n / 2);
      g.save();
      g.translate(n / 2 + Math.cos(a) * (n / 2 - 10), n / 2 + Math.sin(a) * (n / 2 - 10));
      g.rotate(a + Math.PI / 2);
      g.beginPath();
      g.moveTo(0, -8);
      g.lineTo(6, 4);
      g.lineTo(-6, 4);
      g.closePath();
      g.fill();
      g.restore();
    }
    const boat = (x: number, y: number, hdg: number, fill: string, size: number) => {
      const [sx, sy] = toScreen(x, y);
      g.save();
      g.translate(sx, sy);
      g.rotate(((hdg - this.miniYaw) * Math.PI) / 180);
      g.fillStyle = fill;
      g.strokeStyle = '#000';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(0, -size);
      g.lineTo(size * 0.68, size * 0.75);
      g.lineTo(-size * 0.68, size * 0.75);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    };
    for (const npc of m.npcs) {
      const danger = m.colreg.current.some((r) => r.npcId === npc.def.id);
      boat(npc.state.pos.x, npc.state.pos.y, npc.state.headingDeg, danger ? '#ff5a4e' : '#9fd0ff', 6);
    }
    boat(p.x, p.y, m.state.headingDeg, '#fff', 8);
    // kuzey işareti (kamera döndükçe kenarda gezer)
    const na = rot - Math.PI / 2;
    g.fillStyle = '#ff6b5e';
    g.font = 'bold 13px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('N', n / 2 + Math.cos(na) * (n / 2 - 12), n / 2 + Math.sin(na) * (n / 2 - 12));
  }

  /** Kokpit konsolundaki harita ekranı (D-97): 480×280; solda harita, sağda hız, rota, derinlik ve hedef. */
  readonly mfd = Object.assign(document.createElement('canvas'), { width: 480, height: 280 });

  drawMfd(m: Mission): void {
    const g = this.mfd.getContext('2d')!;
    g.fillStyle = '#06141d';
    g.fillRect(0, 0, 480, 280);
    g.drawImage(this.minimap, 0, 0, 280, 280);
    // radar halkaları ve baş çizgisi
    g.strokeStyle = 'rgba(140,230,255,.45)';
    g.lineWidth = 1.5;
    for (const r of [60, 115]) { g.beginPath(); g.arc(140, 140, r, 0, Math.PI * 2); g.stroke(); }
    const s = m.state, a = ((s.headingDeg - this.miniYaw - 90) * Math.PI) / 180;
    g.beginPath(); g.moveTo(140, 140); g.lineTo(140 + Math.cos(a) * 130, 140 + Math.sin(a) * 130); g.stroke();
    const depth = m.world.depthAt(s.pos.x, s.pos.y), shallow = depth < m.ship.draft + 2;
    const rows: [string, string, string][] = [
      ['SOG kn', (Math.abs(s.u) / KNOT).toFixed(1), '#ffcf6b'],
      ['HDG', `${String(Math.round(s.headingDeg) % 360).padStart(3, '0')}°`, '#e8f6ff'],
      ['DEPTH m', Number.isFinite(depth) ? depth.toFixed(1) : '--', shallow ? '#ff7a66' : '#7fe3c4'],
      ['DIST m', String(Math.round(m.distanceToGoal)), '#ffd166'],
    ];
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    rows.forEach(([k, v, c], i) => {
      const y = i * 70;
      g.fillStyle = 'rgba(255,255,255,.12)';
      g.fillRect(284, y + 68, 192, 1.5);
      g.fillStyle = '#8fb3c4';
      g.font = '600 18px system-ui, sans-serif';
      g.fillText(k, 294, y + 22);
      g.fillStyle = c;
      g.font = '800 42px system-ui, sans-serif';
      g.fillText(v, 294, y + 61);
    });
  }

  /** Asistan kipi (ayarlardan): off | basic | full. */
  assistantMode: 'off' | 'basic' | 'full' = 'basic';

  /** Kaptanın şu an izlediği gemi. */
  private focus: Focus | null = null;

  private assistantMessage(m: Mission): string | null {
    if (this.assistantMode === 'off') return null;
    // en acil tehlike: çatışmaya en az süre kalan; tehlike geçince eski uyarı ekranda oyalanmaz (D-93)
    const urgency = (id: string) => {
      const n = m.npcs.find((x) => x.def.id === id);
      const r = n ? cpa(m.playerKin, n.kin) : null;
      return r && r.tcpa > 0 ? r.tcpa : Infinity;
    };
    const cands = m.colreg.current.filter((r) => m.time - r.lastRiskT < 3).map((r) => ({ r, u: urgency(r.npcId) })).sort((a, b) => a.u - b.u);
    const pick = pickAdvice(cands.map((c) => ({ id: c.r.npcId, u: c.u })), this.focus, m.time);
    this.focus = pick;
    const enc = cands.find((c) => c.r.npcId === pick?.id)?.r;
    const parts: string[] = [];
    if (enc) {
      parts.push(esc(t(adviceKey(enc))));
      if (this.assistantMode === 'full') {
        const n = m.npcs.find((x) => x.def.id === enc.npcId);
        if (n) {
          const r = cpa(m.playerKin, n.kin);
          if (r.tcpa > 0) parts.push(`<small>${esc(t('asst.cpa', { d: Math.round(r.dcpa), t: Math.round(r.tcpa) }))}</small>`);
        }
      }
    } else if (m.weather.visibilityMeters < RESTRICTED_VIS_M && Math.abs(m.state.u) > m.ship.movement.maxSpeed * 0.62) {
      parts.push(esc(t('asst.safe_speed')));
    }
    if (this.assistantMode === 'full') {
      const ob = this.obstacleAhead(m);
      if (ob !== null) parts.push(`<small>${esc(t('asst.obstacle', { d: Math.round(ob), s: Math.round(this.stopDist(m)) }))}</small>`);
    }
    return parts.length ? parts.join('<br>') : null;
  }

  private stopDist(m: Mission): number {
    const u = Math.abs(m.state.u);
    return (u * u) / (2 * m.ship.movement.deceleration);
  }

  /** Rota üzerinde, durma mesafesinin 1,5 katı içinde engel/sığlık varsa uzaklığı (m). */
  private obstacleAhead(m: Mission): number | null {
    const s = m.state;
    if (Math.abs(s.u) < 0.4) return null;
    const range = Math.max(40, this.stopDist(m) * 1.5);
    const f = { x: Math.sin((s.headingDeg * Math.PI) / 180), y: -Math.cos((s.headingDeg * Math.PI) / 180) };
    const need = m.ship.draft + 0.5;
    for (let d = m.ship.dimensions.length * 0.6; d <= range; d += 4) {
      const x = s.pos.x + f.x * d, y = s.pos.y + f.y * d;
      if (m.world.hardHit(x, y) || m.world.depthAt(x, y) < need) return d;
    }
    return null;
  }

  /** İpucunu kaptan mesaj kutusuna sıraya koyar (D-29). */
  showHint(key: string): void {
    this.msgs.push(key);
  }

  /** Kaptan kutusuna anlık metin (düdük çözümü vb.); ipuçlarıyla aynı sırada gösterilir. */
  say(text: string): void {
    this.msgs.push(`raw:${++this.sayN}:${text}`);
  }

  /** Pencere dinleyicilerini bırak: kalırsa biten her bölüm sahnesiyle birlikte bellekte tutulur (D-92). */
  destroy(): void {
    this.off.abort();
  }

  update(dt: number, m: Mission, rudderTargetDeg: number, order: EngineOrder, extraWarning: string | null, cameraYaw = 0): void {
    this.horn.update(m.time, m.state.rudderDeg, order);
    this.q<SVGGElement>('.cam-rose').setAttribute('transform', `rotate(${(-cameraYaw).toFixed(1)})`);
    const s = m.state;
    for (const h of m.level.tutorialHints) if (m.time >= h.atSec) this.showHint(h.textKey);
    // oturumda bir kez: kamera hareketleri (D-23)
    if (!zoomTipShown && m.time >= 7 && this.msgs.idle) {
      zoomTipShown = true;
      this.showHint('hint.zoom');
    }

    const w = m.weather;
    this.q<HTMLElement>('.m-sub').textContent = `${t('hud.dist')}: ${Math.round(m.distanceToGoal)} m · ${t(`weather.${w.keyframe.type}`)} · ${w.windSpeed.toFixed(0)} m/s`;
    const hdg = s.headingDeg;
    this.q<HTMLElement>('.ticks').style.transform = `translateX(${-hdg * 3}px)`;
    this.q<HTMLElement>('.hdg').textContent = `${String(Math.round(hdg) % 360).padStart(3, '0')}°`;
    // hedef kerterizi şerit üzerinde
    let rel = bearing(s.pos, m.level.goal.zone) - hdg;
    rel = ((rel + 540) % 360) - 180;
    const gm = this.q<HTMLElement>('.goal-mark');
    gm.style.left = `calc(50% + ${Math.max(-60, Math.min(60, rel)) * 3}px)`;
    gm.classList.toggle('edge', Math.abs(rel) > 60);

    for (const z of ZONES) {
      const ratio = s.hp[z] / m.ship.hpByZone[z];
      this.q<HTMLElement>(`.hz-${z}`).dataset.state = ratio > 0.7 ? 'ok' : ratio > 0.35 ? 'warn' : 'bad';
    }
    this.q<HTMLElement>('.flood b').style.width = `${Math.round(s.flood * 100)}%`;
    const st = this.q<HTMLElement>('.status');
    st.classList.toggle('flooding', s.flood > 0);
    // Hasar paneli yalnızca bir hasar olunca görünür (gövde, su alma, makine, dümen)
    const damaged = s.flood > 0 || s.rudderJammed || s.engineHP < m.ship.systems.engineHP || s.rudderHP < m.ship.systems.rudderHP || ZONES.some((z) => s.hp[z] < m.ship.hpByZone[z]);
    st.classList.toggle('calm', !damaged);
    this.q<HTMLElement>('.sys-eng').dataset.state = s.engineHP <= 0 ? 'bad' : s.engineHP / m.ship.systems.engineHP < 0.5 ? 'warn' : 'ok';
    this.q<HTMLElement>('.sys-rud').dataset.state = s.rudderJammed ? 'bad' : s.rudderHP / m.ship.systems.rudderHP < 0.5 ? 'warn' : 'ok';

    const lim = m.ship.rudder.limitDeg;
    this.q<SVGGElement>('.r-needle').setAttribute('transform', `rotate(${((s.rudderDeg / lim) * 70).toFixed(1)} 75 70)`);
    this.q<SVGGElement>('.r-target').setAttribute('transform', `rotate(${((rudderTargetDeg / lim) * 70).toFixed(1)} 75 70)`);
    this.q<HTMLElement>('.speed').innerHTML = `${(Math.abs(s.u) / KNOT).toFixed(1)}<small>kn</small>`;
    // kademe adı yazılmaz (D-28): yalnızca yön
    this.q<HTMLElement>('.order').textContent = order === 'stop' ? t('tele.neutral') : order.startsWith('astern') ? t('tele.astern') : t('tele.ahead');
    // cevap ibresi: işaretli hız oranı (geri yolda sola)
    const rpm = s.engineHP > 0 ? s.u / m.ship.movement.maxSpeed : 0;
    // süre sınırı (D-93): kalan süre hep görünür, son dakikada uyarır
    const left = m.timeLeft;
    const tl = this.q<HTMLElement>('.tleft');
    if (left !== null) {
      const sec = Math.ceil(left);
      const txt = `⏱ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      if (tl.textContent !== txt) tl.textContent = txt;
      tl.classList.toggle('low', left < 60);
      if (left <= 60 && left > 20) this.msgs.push('hud.time_60');
    }
    this.telegraph.update(dt, rpm, m.ship.movement.engineOrderRatios);
    this.q<HTMLElement>('.speed').classList.toggle('astern', s.u < -0.05);
    this.helm.update(dt);

    // Görsel uyarılar (sesten bağımsız, T14) — öncelik sırası
    const gh = m.goalHint();
    const warning =
      extraWarning ??
      (m.time - m.lastRescueAt < 5 ? t('hud.rescued') : null) ??
      (s.flood > 0 ? t('hud.flooding') : null) ??
      (s.rudderJammed ? t('hud.rudder_jammed') : null) ??
      (s.engineHP <= 0 ? t('hud.engine_failed') : null) ??
      (gh === 'too_fast' ? t('hud.too_fast') : gh === 'wrong_heading' ? t('hud.wrong_heading') : null) ??
      (m.risk > 0.6 ? t('hud.shallow_warning') : null) ??
      (m.nearEdge ? t('hud.edge') : null) ??
      (left !== null && left <= 20 && m.status === 'running' ? t('hud.time_low', { n: Math.ceil(left) }) : null);
    // Kaptan asistanı (§11): Kapalı / Temel (COLREG önerisi) / Tam (+ CPA/TCPA ve önündeki engel analizi). Dümene karışmaz.
    // Kaptan mesajı ve ipuçları tek kutuda, sırayla (D-29)
    const slot = this.msgs.tick(m.time, this.assistantMessage(m));
    const as = this.q<HTMLElement>('.assist');
    const html = slot ? (slot.kind === 'hint' ? esc(slot.key.startsWith('raw:') ? slot.key.slice(slot.key.indexOf(':', 4) + 1) : t(slot.key)) : slot.html) : '';
    if (this.msgHtml !== html) { this.msgHtml = html; as.innerHTML = html; }
    as.classList.toggle('show', !!slot);
    as.classList.toggle('tip', slot?.kind === 'hint');
    const we = this.q<HTMLElement>('.warn');
    we.textContent = warning ?? '';
    we.classList.toggle('show', !!warning);
    we.classList.toggle('critical', s.flood > 0 || s.rudderJammed || s.engineHP <= 0);
    this.root.classList.toggle('danger', m.risk > 0.6 || s.flood > 0);

    this.miniYaw = this.rig?.yaw ?? 0;
    this.drawMinimap(m);
  }

  /** Telgraf haricindeki HUD öğelerinin kapladığı alt yükseklik. */
  bottomInset(): number {
    const b = this.q<HTMLElement>('.bottom');
    return b ? window.innerHeight - b.getBoundingClientRect().top : 190;
  }
}
