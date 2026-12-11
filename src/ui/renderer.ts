import { DEG, headingVec } from '../core/math';
import type { Buoy, MapConfig, ShipConfig, Vec2, LevelConfig } from '../data/types';
import type { ShipState } from '../ships/physics';
import type { Camera } from './camera';

/**
 * Yarı gerçekçi modern 2D çizim (şartname §2, §16): turkuaz/koyu mavi deniz, derinliğe göre renklenen
 * kıyı bantları, kumsal, kayalık köpüğü, sığlık etiketleri, IALA-A şamandıraları, dümen suyu.
 * Tüm harita geometrisi dünya metresinde çizilir; şamandıra ve etiketler ekran pikselinde sabit boyutludur.
 */

const C = {
  outside: '#05202f',
  deep: '#0b4a6b',
  deep2: '#0e5a7e',
  shallow: ['rgba(36, 170, 190, 0.35)', 'rgba(64, 200, 200, 0.45)', 'rgba(140, 228, 214, 0.6)'],
  sand: '#e6d3a3',
  land: '#6f8f4e',
  landDark: '#56723b',
  rock: '#4b5157',
  rockEdge: '#2b2f33',
  pier: '#bdb7ab',
  pierEdge: '#7f786c',
  shoal: 'rgba(150, 232, 214, 0.75)',
  foam: 'rgba(240, 252, 255, 0.85)',
  goal: '#ffd166',
};

/** Kıyı bantlarının gösterildiği derinlik eşikleri (m): koyu → açık. */
const BAND_DEPTHS = [5, 2.5, 1.1];

interface WakeDot {
  x: number;
  y: number;
  age: number;
  spread: number;
}

/** Noktalardan orta-nokta karesel eğrilerle yumuşatılmış kapalı yol (doğal kıyı görünümü). */
function smoothPath(pts: [number, number][], smooth: boolean): Path2D {
  const p = new Path2D();
  const n = pts.length;
  if (!smooth || n < 4) {
    p.moveTo(pts[0]![0], pts[0]![1]);
    for (let i = 1; i < n; i++) p.lineTo(pts[i]![0], pts[i]![1]);
    p.closePath();
    return p;
  }
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[n - 1]!, pts[0]!);
  p.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const cur = pts[i]!;
    const m = mid(cur, pts[(i + 1) % n]!);
    p.quadraticCurveTo(cur[0], cur[1], m[0], m[1]);
  }
  p.closePath();
  return p;
}

function centroid(pts: [number, number][]): Vec2 {
  let x = 0, y = 0;
  for (const [px, py] of pts) {
    x += px;
    y += py;
  }
  return { x: x / pts.length, y: y / pts.length };
}

interface PreparedMap {
  cfg: MapConfig;
  land: Path2D[];
  rocks: Path2D[];
  piers: Path2D[];
  shoals: { path: Path2D; depth: number; c: Vec2 }[];
}

function prepareMap(cfg: MapConfig): PreparedMap {
  const out: PreparedMap = { cfg, land: [], rocks: [], piers: [], shoals: [] };
  for (const a of cfg.areas) {
    if (a.kind === 'land') out.land.push(smoothPath(a.points, true));
    else if (a.kind === 'rock') out.rocks.push(smoothPath(a.points, true));
    else if (a.kind === 'pier') out.piers.push(smoothPath(a.points, false));
    else out.shoals.push({ path: smoothPath(a.points, true), depth: a.depth!, c: centroid(a.points) });
  }
  return out;
}

function makeWaterPattern(): HTMLCanvasElement {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = 'rgba(255,255,255,0.07)';
  g.lineCap = 'round';
  for (let i = 0; i < 40; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const w = 8 + rnd() * 18;
    g.lineWidth = 1 + rnd();
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + w / 2, y - 3, x + w, y);
    g.stroke();
  }
  return cv;
}

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private cssW = 1;
  private cssH = 1;
  private map: PreparedMap | null = null;
  private waterPattern: CanvasPattern | null = null;
  private wake: WakeDot[] = [];
  private wakeTimer = 0;
  private time = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    const pat = makeWaterPattern();
    this.waterPattern = this.ctx.createPattern(pat, 'repeat');
  }

  resize(cssW: number, cssH: number): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.cssW = cssW;
    this.cssH = cssH;
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
  }

  setMap(cfg: MapConfig): void {
    this.map = prepareMap(cfg);
    this.wake = [];
  }

  /** Dümen suyu köpüğü — simülasyon adımıyla güncellenir. */
  updateEffects(s: ShipState, ship: ShipConfig, dt: number): void {
    this.time += dt;
    for (const w of this.wake) w.age += dt;
    while (this.wake.length && this.wake[0]!.age > 3.5) this.wake.shift();
    this.wakeTimer += dt;
    const speed = Math.abs(s.u);
    if (speed > 0.25 && this.wakeTimer > 0.06) {
      this.wakeTimer = 0;
      const f = headingVec(s.headingDeg);
      const L = ship.dimensions.length / 2;
      this.wake.push({ x: s.pos.x - f.x * L, y: s.pos.y - f.y * L, age: 0, spread: Math.min(1, speed / ship.movement.maxSpeed) });
    }
  }

  render(cam: Camera, level: LevelConfig, ship: ShipConfig, s: ShipState, prev: ShipState, alpha: number): void {
    const g = this.ctx;
    const m = this.map;
    if (!m) return;
    const dpr = this.dpr;

    // Arka plan (harita dışı)
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = C.outside;
    g.fillRect(0, 0, this.cssW, this.cssH);

    const [a, b, c, d, e, f] = cam.transform();
    g.setTransform(a * dpr, b * dpr, c * dpr, d * dpr, e * dpr, f * dpr);

    // Derin su
    const grad = g.createLinearGradient(0, 0, 0, m.cfg.size.h);
    grad.addColorStop(0, C.deep2);
    grad.addColorStop(1, C.deep);
    g.fillStyle = grad;
    g.fillRect(0, 0, m.cfg.size.w, m.cfg.size.h);

    // Su dokusu: dünyaya sabit, ekran pikselinde
    if (this.waterPattern) {
      g.save();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const tl = cam.worldToScreen({ x: 0, y: 0 });
      const br = cam.worldToScreen({ x: m.cfg.size.w, y: m.cfg.size.h });
      this.waterPattern.setTransform(new DOMMatrix().translate(tl.x + this.time * 4, tl.y));
      g.fillStyle = this.waterPattern;
      g.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      g.restore();
    }

    g.lineJoin = 'round';
    g.lineCap = 'round';
    const slope = m.cfg.shoreSlope;

    // Kıyı derinlik bantları (gerçek derinlik modelinden: genişlik = eşik / eğim)
    BAND_DEPTHS.forEach((depth, i) => {
      if (depth >= m.cfg.waterDepth) return;
      g.strokeStyle = C.shallow[i]!;
      g.lineWidth = (2 * depth) / slope;
      for (const p of m.land) g.stroke(p);
    });
    // Sığlık bantları
    for (const sh of m.shoals) {
      BAND_DEPTHS.forEach((depth, i) => {
        if (depth <= sh.depth || depth >= m.cfg.waterDepth) return;
        g.strokeStyle = C.shallow[i]!;
        g.lineWidth = (2 * (depth - sh.depth)) / slope;
        g.stroke(sh.path);
      });
      g.fillStyle = C.shoal;
      g.fill(sh.path);
      g.save();
      g.setLineDash([2, 1.5]);
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.lineWidth = 0.4;
      g.stroke(sh.path);
      g.restore();
    }

    // Kumsal + kara
    g.strokeStyle = C.sand;
    g.lineWidth = 3;
    for (const p of m.land) g.stroke(p);
    g.fillStyle = C.land;
    for (const p of m.land) g.fill(p);
    g.strokeStyle = C.landDark;
    g.lineWidth = 0.6;
    for (const p of m.land) g.stroke(p);

    // Kayalar: köpük halkası + kaya
    const foamPulse = 0.55 + 0.25 * Math.sin(this.time * 2.2);
    g.strokeStyle = `rgba(240,252,255,${foamPulse.toFixed(3)})`;
    g.lineWidth = 2.2;
    for (const p of m.rocks) g.stroke(p);
    g.fillStyle = C.rock;
    for (const p of m.rocks) g.fill(p);
    g.strokeStyle = C.rockEdge;
    g.lineWidth = 0.5;
    for (const p of m.rocks) g.stroke(p);

    // İskele/mendirek
    g.fillStyle = C.pier;
    for (const p of m.piers) g.fill(p);
    g.strokeStyle = C.pierEdge;
    g.lineWidth = 0.5;
    for (const p of m.piers) g.stroke(p);

    // Hedef bölgesi
    const zone = level.goal.zone;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 3);
    g.fillStyle = `rgba(255, 209, 102, ${(0.1 + 0.08 * pulse).toFixed(3)})`;
    g.beginPath();
    g.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.setLineDash([3, 2]);
    g.strokeStyle = C.goal;
    g.lineWidth = Math.max(0.5, 1.5 / cam.ppm);
    g.stroke();
    g.restore();
    if (level.goal.type === 'dock') {
      // istenen yön oku
      const hv = headingVec(level.goal.headingDeg);
      const r = zone.radius * 0.7;
      g.strokeStyle = C.goal;
      g.lineWidth = Math.max(0.6, 2 / cam.ppm);
      g.beginPath();
      g.moveTo(zone.x - hv.x * r, zone.y - hv.y * r);
      g.lineTo(zone.x + hv.x * r, zone.y + hv.y * r);
      g.stroke();
      const tip = { x: zone.x + hv.x * r, y: zone.y + hv.y * r };
      const side = { x: -hv.y, y: hv.x };
      const ah = Math.max(1.5, 6 / cam.ppm);
      g.beginPath();
      g.moveTo(tip.x, tip.y);
      g.lineTo(tip.x - hv.x * ah + side.x * ah * 0.6, tip.y - hv.y * ah + side.y * ah * 0.6);
      g.lineTo(tip.x - hv.x * ah - side.x * ah * 0.6, tip.y - hv.y * ah - side.y * ah * 0.6);
      g.closePath();
      g.fillStyle = C.goal;
      g.fill();
    }

    // Dümen suyu
    for (const w of this.wake) {
      const k = w.age / 3.5;
      const r = 0.6 + w.age * (0.8 + 1.6 * w.spread);
      g.fillStyle = `rgba(235, 250, 255, ${(0.3 * (1 - k) * (0.45 + 0.8 * w.spread)).toFixed(3)})`;
      g.beginPath();
      g.arc(w.x, w.y, r, 0, Math.PI * 2);
      g.fill();
    }

    // Gemi (enterpolasyonlu)
    const px = prev.pos.x + (s.pos.x - prev.pos.x) * alpha;
    const py = prev.pos.y + (s.pos.y - prev.pos.y) * alpha;
    let dh = s.headingDeg - prev.headingDeg;
    if (dh > 180) dh -= 360;
    if (dh < -180) dh += 360;
    const heading = prev.headingDeg + dh * alpha;
    this.drawShip(g, ship, px, py, heading, Math.abs(s.u) / ship.movement.maxSpeed);

    // --- Ekran pikseli katmanı: şamandıralar, etiketler ---
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const bu of m.cfg.buoys) this.drawBuoy(g, cam.worldToScreen(bu), bu);
    g.font = '600 11px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const sh of m.shoals) {
      const p = cam.worldToScreen(sh.c);
      const label = `${sh.depth.toLocaleString('tr-TR')} m`;
      g.fillStyle = 'rgba(4, 40, 55, 0.75)';
      const w = g.measureText(label).width + 8;
      g.fillRect(p.x - w / 2, p.y - 8, w, 16);
      g.fillStyle = '#eafcff';
      g.fillText(label, p.x, p.y);
    }
    const gp = cam.worldToScreen(zone);
    g.font = '700 11px system-ui, sans-serif';
    g.fillStyle = C.goal;
    g.fillText(level.goal.type === 'dock' ? 'İSKELE' : 'VARIŞ', gp.x, gp.y - zone.radius * cam.ppm - 9);
  }

  private drawShip(g: CanvasRenderingContext2D, ship: ShipConfig, x: number, y: number, heading: number, speedN: number): void {
    const L = ship.dimensions.length;
    const B = ship.dimensions.beam;
    g.save();
    g.translate(x, y);
    g.rotate(heading * DEG);
    // Baş dalgası
    if (speedN > 0.15) {
      g.strokeStyle = `rgba(240,252,255,${(0.3 + 0.5 * speedN).toFixed(3)})`;
      g.lineWidth = Math.max(0.25, B * 0.12);
      g.beginPath();
      g.moveTo(-B * 0.9, -L * 0.15);
      g.quadraticCurveTo(-B * 0.55, -L * 0.5, 0, -L * 0.56);
      g.quadraticCurveTo(B * 0.55, -L * 0.5, B * 0.9, -L * 0.15);
      g.stroke();
    }
    // Gölge
    g.fillStyle = 'rgba(0, 20, 30, 0.35)';
    g.beginPath();
    this.hullPath(g, L, B, 0.6, 0.8);
    g.fill();
    // Gövde
    g.fillStyle = '#f7f9fb';
    g.strokeStyle = '#1d3340';
    g.lineWidth = Math.max(0.12, B * 0.05);
    g.beginPath();
    this.hullPath(g, L, B, 0, 0);
    g.fill();
    g.stroke();
    // Güverte
    g.fillStyle = '#cfe3e8';
    g.beginPath();
    g.moveTo(0, -L * 0.36);
    g.quadraticCurveTo(B * 0.36, -L * 0.18, B * 0.36, L * 0.05);
    g.lineTo(B * 0.36, L * 0.4);
    g.lineTo(-B * 0.36, L * 0.4);
    g.lineTo(-B * 0.36, L * 0.05);
    g.quadraticCurveTo(-B * 0.36, -L * 0.18, 0, -L * 0.36);
    g.fill();
    // Konsol / ön cam
    g.fillStyle = '#26404d';
    g.fillRect(-B * 0.26, -L * 0.04, B * 0.52, L * 0.16);
    g.fillStyle = '#7fd3e6';
    g.fillRect(-B * 0.24, -L * 0.05, B * 0.48, L * 0.04);
    // Seyir fenerleri işareti (iskele kırmızı, sancak yeşil) — yönü okumayı kolaylaştırır
    g.fillStyle = '#ef476f';
    g.beginPath();
    g.arc(-B * 0.42, -L * 0.1, Math.max(0.15, B * 0.07), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#06d6a0';
    g.beginPath();
    g.arc(B * 0.42, -L * 0.1, Math.max(0.15, B * 0.07), 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  /** Gemi gövdesi; burun −y yönünde (heading 0 = kuzey). */
  private hullPath(g: CanvasRenderingContext2D, L: number, B: number, ox: number, oy: number): void {
    const h = L / 2;
    const w = B / 2;
    g.moveTo(ox, -h + oy);
    g.bezierCurveTo(w * 0.9 + ox, -h * 0.55 + oy, w + ox, -h * 0.1 + oy, w + ox, h * 0.25 + oy);
    g.lineTo(w * 0.9 + ox, h + oy);
    g.lineTo(-w * 0.9 + ox, h + oy);
    g.lineTo(-w + ox, h * 0.25 + oy);
    g.bezierCurveTo(-w + ox, -h * 0.1 + oy, -w * 0.9 + ox, -h * 0.55 + oy, ox, -h + oy);
    g.closePath();
  }

  /** IALA-A şamandıraları; renk körlüğü için şekil de farklı (şartname §6). */
  private drawBuoy(g: CanvasRenderingContext2D, p: Vec2, b: Buoy): void {
    const s = 7;
    g.save();
    g.translate(p.x, p.y);
    g.lineWidth = 1.5;
    g.strokeStyle = '#0b1d26';
    // su halkası
    g.fillStyle = 'rgba(240,252,255,0.35)';
    g.beginPath();
    g.ellipse(0, s * 0.9, s * 1.2, s * 0.45, 0, 0, Math.PI * 2);
    g.fill();
    const body = (color: string) => {
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(-s * 0.55, -s * 0.4, s * 1.1, s * 1.3, 2);
      g.fill();
      g.stroke();
    };
    const cone = (up: boolean, y: number, color = '#111') => {
      g.fillStyle = color;
      g.beginPath();
      if (up) {
        g.moveTo(0, y - s * 0.55);
        g.lineTo(s * 0.45, y);
        g.lineTo(-s * 0.45, y);
      } else {
        g.moveTo(0, y);
        g.lineTo(s * 0.45, y - s * 0.55);
        g.lineTo(-s * 0.45, y - s * 0.55);
      }
      g.closePath();
      g.fill();
    };
    switch (b.type) {
      case 'port': // kırmızı silindir (kare tepelik)
        body('#e63946');
        g.fillStyle = '#e63946';
        g.fillRect(-s * 0.4, -s * 1.15, s * 0.8, s * 0.6);
        g.strokeRect(-s * 0.4, -s * 1.15, s * 0.8, s * 0.6);
        break;
      case 'starboard': // yeşil koni (üçgen tepelik)
        body('#2a9d8f');
        g.strokeStyle = '#0b1d26';
        cone(true, -s * 0.45, '#2a9d8f');
        g.stroke();
        break;
      case 'safe_water': // kırmızı-beyaz, küre tepelik
        body('#fff');
        g.fillStyle = '#e63946';
        g.fillRect(-s * 0.15, -s * 0.4, s * 0.3, s * 1.3);
        g.beginPath();
        g.arc(0, -s * 0.8, s * 0.3, 0, Math.PI * 2);
        g.fill();
        break;
      case 'isolated_danger': // siyah-kırmızı-siyah, iki küre
        body('#111');
        g.fillStyle = '#e63946';
        g.fillRect(-s * 0.55, -s * 0.05, s * 1.1, s * 0.4);
        g.fillStyle = '#111';
        g.beginPath();
        g.arc(0, -s * 0.7, s * 0.22, 0, Math.PI * 2);
        g.arc(0, -s * 1.2, s * 0.22, 0, Math.PI * 2);
        g.fill();
        break;
      default: {
        // Kardinal: sarı-siyah, iki koni tepelik
        body('#ffd60a');
        g.fillStyle = '#111';
        const t = b.type;
        if (t === 'north' || t === 'west') g.fillRect(-s * 0.55, -s * 0.4, s * 1.1, s * 0.6);
        if (t === 'south' || t === 'west') g.fillRect(-s * 0.55, s * 0.3, s * 1.1, s * 0.6);
        if (t === 'east') g.fillRect(-s * 0.55, s * 0.05, s * 1.1, s * 0.4);
        const top = -s * 0.5;
        if (t === 'north') { cone(true, top - s * 0.55); cone(true, top); }
        else if (t === 'south') { cone(false, top - s * 0.55); cone(false, top); }
        else if (t === 'east') { cone(true, top - s * 0.6); cone(false, top); }
        else { cone(false, top - s * 0.6); cone(true, top); }
      }
    }
    g.restore();
  }
}
