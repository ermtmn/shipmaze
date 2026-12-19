/**
 * Kariyer haritasının zemini (D-84): Piri Reis tarzı portolan. Parşömen zemin, mürekkep kıyı çizgileri,
 * kıyı boyunca kırmızı / yeşil / aşı boyası şeritler, suluboya deniz, rüzgâr gülleri ve kerteriz ağı;
 * minyatür süslemeler (kadırga, balık, kale, fener, dağ, servi). Bölüm rotası açık su kanalıdır.
 * Konu bölgeleri tonu değiştirir (gece mürekkep mavisi, fırtına gri, son bölge altın). Deterministik.
 */

import type { ChartSprites } from './natureSprites';

export interface ChartBand {
  from: number;
  to: number;
  kind: 'day' | 'night' | 'storm' | 'gold';
}

type P = { x: number; y: number };

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, o = 4): number {
  let s = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < o; i++) {
    s += amp * vnoise(x * f, y * f);
    n += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return s / n;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ss = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const PARCH: RGB = [238, 221, 178];
const PARCH_DARK: RGB = [204, 176, 124];
const INK: RGB = [42, 29, 18];
const SEA_SHALLOW: RGB = [178, 211, 196];
const SEA_DEEP: RGB = [120, 170, 160];
const WASH: RGB[] = [[96, 140, 72], [208, 160, 66], [182, 70, 46]];

/** Haritayı oluşturan, bir kez hazırlanıp önbelleğe alınan veri: yükseklik fonksiyonu ve süslemeler. */
interface ChartModel {
  key: string;
  W: number;
  H: number;
  heightAt: (x: number, y: number) => number;
  bandOf: (y: number) => ChartBand['kind'];
  trees: { x: number; y: number; s: number }[];
  rocks: { x: number; y: number; rot: number }[];
  buoys: { x: number; y: number; side: number }[];
  boats: { x: number; y: number; ang: number }[];
  lights: { x: number; y: number }[];
  waves: { x: number; y: number }[];
  mountains: { x: number; y: number; s: number }[];
  roses: { x: number; y: number; r: number }[];
  fish: { x: number; y: number; flip: boolean }[];
}

let model: ChartModel | null = null;
const tileCache = new Map<string, HTMLCanvasElement>();

/** Karo yüksekliği (harita birimi = CSS piksel). */
export const TILE_H = 384;

/** D-59: eski doku arayüzü (önceden çizim aracı hâlâ yükleyebilir; D-84'ten beri kullanılmıyor). */
export interface ChartTex { w: number; h: number; d: Uint8ClampedArray; mean: RGB }
export interface ChartTextures { sand: ChartTex; grass: ChartTex; forest: ChartTex; rock: ChartTex }

function buildModel(W: number, H: number, path: P[], nodes: P[], bandOf: (y: number) => ChartBand['kind']): ChartModel {
  const key = `${W}x${H}:${path.length}`;
  if (model?.key === key) return model;
  // rota mesafesi: satır başına yakın rota noktaları
  const byRow: P[][] = Array.from({ length: Math.ceil(H / 40) + 1 }, () => []);
  for (const p of path) {
    const r = Math.floor(p.y / 40);
    for (let k = r - 2; k <= r + 2; k++) byRow[k]?.push(p);
  }
  const heightAt = (x: number, y: number): number => {
    const near = byRow[Math.max(0, Math.floor(y / 40))] ?? [];
    let d = 1e9;
    for (const p of near) {
      const dd = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
      if (dd < d) d = dd;
    }
    d = Math.sqrt(d);
    const n = fbm(x * 0.011 + 5, y * 0.011 + 11, 5);
    const det = fbm(x * 0.045, y * 0.045, 3);
    // adalar: gürültü; rota çevresinde kanal açılır, kenarlarda kıyılar
    let h = (n - 0.5) * 2.2 + (det - 0.5) * 0.35 + 0.15;
    h -= Math.max(0, 1 - d / 46) * 1.6;
    h += ss(W * 0.3, W * 0.02, Math.min(x, W - x)) * 0.35;
    return h;
  };
  const r = rng(77);
  const nearNode = (x: number, y: number, rr: number) => nodes.some((p) => Math.abs(p.x - x) < rr && Math.abs(p.y - y) < rr);
  const trees: ChartModel['trees'] = [];
  for (let k = 0; k < (W * H) / 140; k++) {
    const x = r() * W, y = r() * H;
    const h = heightAt(x, y);
    if (h < 0.12 || h > 0.75 || fbm(x * 0.045 + 30, y * 0.045, 3) < 0.42) continue;
    trees.push({ x, y, s: 2.2 + r() * 2.6 });
  }
  const rocks: ChartModel['rocks'] = [], buoys: ChartModel['buoys'] = [];
  for (let k = 0; k < path.length; k += 7) {
    const p = path[k]!;
    const side = r() < 0.5 ? -1 : 1;
    const x = p.x + side * (24 + r() * 12), y = p.y + (r() - 0.5) * 20;
    if (heightAt(x, y) > -0.02 || nearNode(x, y, 26)) continue;
    if (r() < 0.55) rocks.push({ x, y, rot: r() });
    else buoys.push({ x, y, side });
  }
  const boats: ChartModel['boats'] = [];
  for (let k = 11; k < path.length - 5; k += 23 + Math.floor(r() * 10)) {
    const p = path[k]!, q = path[k + 3]!;
    if (nearNode(p.x, p.y, 34)) continue;
    const off = (r() < 0.5 ? -1 : 1) * 12;
    boats.push({ x: p.x + off, y: p.y, ang: Math.atan2(q.y - p.y, q.x - p.x) + (r() < 0.5 ? Math.PI : 0) });
  }
  const lights: ChartModel['lights'] = [];
  for (const p of nodes.filter((_, i) => [0, 10, 20, 30, 40, 50, 70, 90].includes(i))) {
    for (let t = 0; t < 30; t++) {
      const x = p.x + (r() < 0.5 ? -1 : 1) * (40 + r() * 50), y = p.y + (r() - 0.5) * 40;
      if (heightAt(x, y) > 0.06 && x > 14 && x < W - 14) { lights.push({ x, y }); break; }
    }
  }
  const waves: ChartModel['waves'] = [];
  for (let k = 0; k < (W * H) / 900; k++) {
    const x = r() * W, y = r() * H;
    if (heightAt(x, y) <= -0.2) waves.push({ x, y });
  }
  const mountains: ChartModel['mountains'] = [];
  for (let y = 10; y < H; y += 34) for (let x = 14; x < W - 10; x += 38) {
    const jx = x + (r() - 0.5) * 16, jy = y + (r() - 0.5) * 14;
    if (heightAt(jx, jy) > 0.72) mountains.push({ x: jx, y: jy, s: 7 + r() * 5 });
  }
  const roses: ChartModel['roses'] = [];
  for (let y = H - 260, side = 0; y > 0; y -= 520 + r() * 160, side ^= 1) {
    let best: P | null = null;
    for (let t = 0; t < 40 && !best; t++) {
      const x = side ? W * (0.62 + r() * 0.3) : W * (0.08 + r() * 0.3), yy = y + (r() - 0.5) * 160;
      if (!nearNode(x, yy, 58) && Math.abs(heightAt(x, yy)) > 0.12) best = { x, y: yy };
    }
    if (best) roses.push({ ...best, r: 22 + r() * 8 });
  }
  const fish: ChartModel['fish'] = [];
  for (let k = 0; k < waves.length; k += 17) {
    const w = waves[k]!;
    if (!nearNode(w.x, w.y, 40)) fish.push({ x: w.x, y: w.y, flip: r() < 0.5 });
  }
  model = { key, W, H, heightAt, bandOf, trees: trees.filter((_, i) => i % 7 === 0), rocks, buoys, boats, lights, waves, mountains, roses, fish };
  tileCache.clear();
  return model;
}

/**
 * Haritayı ekran çözünürlüğünde karolar hâlinde çizer (D-20). Eskiden tek, yarım çözünürlüklü tuval büyütülüyordu
 * (telefonda ~6× bulanık). Şimdi: yükseklik alanı harita biriminde 1 örnek, karo tuvali `scale` (cihaz pikseli /
 * harita birimi, en çok 2,5) ile; ağaç, kaya, tekne, fener gibi süslemeler vektörel ve keskin.
 */
export function careerChartTile(W: number, H: number, path: P[], nodes: P[], bandOf: (y: number) => ChartBand['kind'], tileIndex: number, scale: number, _sprites?: ChartSprites | null, forceK?: number, _tex?: ChartTextures | null): HTMLCanvasElement {
  const m = buildModel(W, H, path, nodes, bandOf);
  // forceK: önceden çizim aracı (D-58) tam çözünürlükte çizer
  const k = forceK ?? Math.round(Math.min(2, Math.max(1, scale)) * 4) / 4;
  const detail = forceK !== undefined;
  const ck = `${tileIndex}@${k}`;
  const hit = tileCache.get(ck);
  if (hit) return hit;
  const y0 = tileIndex * TILE_H, y1 = Math.min(H, y0 + TILE_H), th = y1 - y0;
  // 1) kaba ızgara (harita biriminde 1 örnek, ±1 satır pay): yükseklik, eğim (gölge) ve bitki örtüsü
  const gw = W + 1, gh = th + 1;
  const hgt = new Float32Array(gw * (gh + 2));
  const vegG = new Float32Array(gw * (gh + 2));
  for (let j = -1; j <= gh; j++) for (let i = 0; i < gw; i++) {
    hgt[(j + 1) * gw + i] = m.heightAt(i, y0 + j);
    vegG[(j + 1) * gw + i] = fbm(i * 0.045 + 30, (y0 + j) * 0.045, 3);
  }
  const at = (arr: Float32Array, i: number, j: number) => arr[(Math.min(gh, Math.max(-1, j)) + 1) * gw + Math.min(gw - 1, Math.max(0, i))]!;
  const shadeG = new Float32Array(gw * (gh + 2));
  const gradG = new Float32Array(gw * (gh + 2));
  for (let j = -1; j <= gh; j++) for (let i = 0; i < gw; i++) {
    const hx = at(hgt, i + 1, j) - at(hgt, i - 1, j), hy = at(hgt, i, j + 1) - at(hgt, i, j - 1);
    shadeG[(j + 1) * gw + i] = 1 + (-hx - hy) * 4.4;
    gradG[(j + 1) * gw + i] = Math.max(0.004, Math.hypot(hx, hy) / 2);
  }
  const bil = (arr: Float32Array, u: number, v: number) => {
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const a = at(arr, i, j), b = at(arr, i + 1, j), c = at(arr, i, j + 1), d = at(arr, i + 1, j + 1);
    return a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv;
  };
  // 2) renk: her cihaz pikseli için — parşömen, suluboya deniz, mürekkep kıyı, renkli kıyı şeridi, tarama (D-84)
  const cv = document.createElement('canvas');
  cv.width = Math.round(W * k);
  cv.height = Math.round(th * k);
  const g = cv.getContext('2d')!;
  const img = g.createImageData(cv.width, cv.height);
  const inv = 1 / k;
  // çizgi: |h-h0| / eğim = haritada uzaklık (birim); w birim kalınlık, yarım piksel yumuşak kenar
  const line = (h: number, h0: number, gr: number, w: number) => 1 - ss(w * 0.5, w * 0.5 + 0.6 * inv, Math.abs(h - h0) / gr);
  for (let py = 0; py < cv.height; py++) {
    const v = py * inv, yy = y0 + v;
    const band = bandOf(yy);
    for (let px = 0; px < cv.width; px++) {
      const u = px * inv;
      const fine = vnoise(u * 0.55, yy * 0.55) - 0.5;
      const grain = (vnoise(u * 1.9, yy * 1.9) - 0.5) * 0.06 + (detail ? (vnoise(u * 4.7 + 9, yy * 4.7) - 0.5) * 0.04 : 0);
      const h = bil(hgt, u, v) + fine * 0.03;
      const gr = bil(gradG, u, v);
      // parşömen: büyük lekeler + kenarlarda koyulaşma
      const stain = fbm(u * 0.009 + 3, yy * 0.009 + 7, 4);
      let c = mix(PARCH, PARCH_DARK, ss(0.42, 0.78, stain) * 0.75);
      c = mix(c, PARCH_DARK, ss(26, 0, Math.min(u, W - u)) * 0.6);
      if (h < 0) {
        // suluboya deniz: sığda açık, derinde biraz koyu; fırçanın düzensizliği
        const brush = fbm(u * 0.03 + 21, yy * 0.03, 3);
        c = mix(c, SEA_SHALLOW, 0.5 + (brush - 0.5) * 0.3);
        c = mix(c, SEA_DEEP, ss(-0.05, -0.65, h) * (0.45 + (brush - 0.5) * 0.4));
        if (band === 'storm') c = mix(c, [128, 134, 132], 0.35);
        // kıyıya paralel ince mürekkep çizgisi (eski haritalardaki gibi)
        c = mix(c, INK, line(h, -0.07, gr, 0.35) * 0.35);
      } else {
        // kıyı boyunca renkli şerit (kırmızı / yeşil / aşı boyası), içeride soluk
        const pick = fbm(u * 0.006 + 50, yy * 0.006 + 9, 2);
        const wash = pick < 0.44 ? WASH[0]! : pick < 0.56 ? WASH[1]! : WASH[2]!;
        c = mix(c, wash, 0.06 + (1 - ss(0.02, 0.2, h)) * 0.6);
        // ince çapraz tarama
        const hatch = ((u + yy) * 0.42) % 1;
        c = mix(c, INK, (hatch < 0.13 ? 0.11 : 0) * ss(0.02, 0.08, h));
        // hafif kabartma (sepya)
        const shade = bil(shadeG, u, v);
        c = [c[0] * (0.85 + shade * 0.15), c[1] * (0.85 + shade * 0.15), c[2] * (0.85 + shade * 0.15)];
      }
      // mürekkep kıyı çizgisi
      c = mix(c, INK, line(h, 0, gr, 0.9) * 0.95);
      c = [c[0] * (1 + grain), c[1] * (1 + grain), c[2] * (1 + grain)];
      if (band === 'night') c = mix([c[0] * 0.62, c[1] * 0.62, c[2] * 0.62], [38, 48, 82], 0.45);
      else if (band === 'gold') c = mix(c, [246, 196, 104], 0.16);
      const q = (py * cv.width + px) * 4;
      img.data[q] = Math.min(255, c[0]);
      img.data[q + 1] = Math.min(255, c[1]);
      img.data[q + 2] = Math.min(255, c[2]);
      img.data[q + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  g.setTransform(k, 0, 0, k, 0, -y0 * k);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const inTile = (y: number, pad: number) => y > y0 - pad && y < y1 + pad;
  const ink = (y: number, a = 1) => (bandOf(y) === 'night' ? `rgba(12,10,20,${a})` : `rgba(42,29,18,${a})`);
  // kerteriz ağı: her rüzgâr gülünden 32 kol (siyah ana yönler, kırmızı ara, yeşil çeyrek) — karoya kırpılır
  g.save();
  g.beginPath();
  g.rect(0, y0, W, th);
  g.clip();
  g.lineWidth = 0.55;
  for (const ro of m.roses) {
    if (Math.abs(ro.y - (y0 + th / 2)) > 1100) continue;
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16;
      g.strokeStyle = i % 4 === 0 ? 'rgba(42,29,18,.24)' : i % 2 === 0 ? 'rgba(168,50,31,.22)' : 'rgba(61,107,53,.22)';
      g.beginPath();
      g.moveTo(ro.x, ro.y);
      g.lineTo(ro.x + Math.sin(a) * 1200, ro.y - Math.cos(a) * 1200);
      g.stroke();
    }
  }
  g.restore();
  // dalga kıvrımları
  for (const w of m.waves) {
    if (!inTile(w.y, 4)) continue;
    g.strokeStyle = ink(w.y, 0.28);
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(w.x, w.y);
    g.quadraticCurveTo(w.x + 3, w.y - 3, w.x + 6, w.y);
    g.quadraticCurveTo(w.x + 9, w.y - 3, w.x + 12, w.y);
    g.stroke();
  }
  // dağlar: minyatür üçgen sıra
  for (const mt of m.mountains) {
    if (!inTile(mt.y, 14)) continue;
    const { x, y, s } = mt;
    g.fillStyle = bandOf(y) === 'night' ? '#4a4450' : '#b89664';
    g.strokeStyle = ink(y, 0.9);
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(x - s, y);
    g.lineTo(x, y - s * 1.35);
    g.lineTo(x + s, y);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = 'rgba(42,29,18,.25)';
    g.beginPath();
    g.moveTo(x, y - s * 1.35);
    g.lineTo(x + s, y);
    g.lineTo(x + s * 0.25, y);
    g.closePath();
    g.fill();
  }
  // servi ağaçları
  for (const t of m.trees) {
    if (!inTile(t.y, 12)) continue;
    const { x, y } = t, s = t.s * 1.1;
    g.strokeStyle = ink(y, 0.9);
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(x, y + s * 0.9);
    g.lineTo(x, y + s * 1.6);
    g.stroke();
    g.fillStyle = bandOf(y) === 'night' ? '#2c3b33' : '#4e7a3a';
    g.beginPath();
    g.ellipse(x, y, s * 0.55, s * 1.05, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  // kayalar (mürekkep) ve şamandıralar
  for (const o of m.rocks) {
    if (!inTile(o.y, 10)) continue;
    g.fillStyle = '#a2896a';
    g.strokeStyle = ink(o.y, 0.9);
    g.lineWidth = 0.8;
    g.beginPath();
    g.ellipse(o.x, o.y, 4.6, 3.3, o.rot * 3, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = ink(o.y, 0.8);
    for (let d = 0; d < 3; d++) g.fillRect(o.x - 6 + d * 5, o.y + 4.5, 0.9, 0.9);
  }
  for (const o of m.buoys) {
    if (!inTile(o.y, 6)) continue;
    g.fillStyle = o.side < 0 ? '#b8442c' : '#4e8a45';
    g.strokeStyle = ink(o.y, 0.9);
    g.lineWidth = 0.7;
    g.beginPath();
    g.arc(o.x, o.y, 2.6, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  // balıklar
  for (const f of m.fish) {
    if (!inTile(f.y, 12)) continue;
    g.save();
    g.translate(f.x, f.y);
    if (f.flip) g.scale(-1, 1);
    g.fillStyle = '#7f9c8a';
    g.strokeStyle = ink(f.y, 0.85);
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(-9, 0);
    g.quadraticCurveTo(-2, -5.5, 6, -1);
    g.quadraticCurveTo(8, 0, 6, 1);
    g.quadraticCurveTo(-2, 5.5, -9, 0);
    g.moveTo(-9, 0);
    g.lineTo(-13, -3.5);
    g.lineTo(-12, 0);
    g.lineTo(-13, 3.5);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = ink(f.y);
    g.beginPath();
    g.arc(4, -0.7, 0.6, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  // kadırgalar (yan görünüş, rota yönüne göre sağa ya da sola)
  for (const b of m.boats) {
    if (!inTile(b.y, 26)) continue;
    g.save();
    g.translate(b.x, b.y);
    if (Math.cos(b.ang) < 0) g.scale(-1, 1);
    g.scale(0.55, 0.55);
    g.strokeStyle = ink(b.y);
    g.lineWidth = 1.1;
    g.fillStyle = '#6b3b1d';
    g.beginPath();
    g.moveTo(-26, 0);
    g.quadraticCurveTo(0, 10, 26, 0);
    g.lineTo(22, 6);
    g.quadraticCurveTo(0, 14, -22, 6);
    g.closePath();
    g.fill();
    g.stroke();
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.moveTo(-18 + i * 6, 6);
      g.lineTo(-22 + i * 6, 14);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -30);
    g.moveTo(-12, 0);
    g.lineTo(-12, -20);
    g.stroke();
    g.fillStyle = '#f4ead2';
    g.beginPath();
    g.moveTo(-15, -27);
    g.quadraticCurveTo(0, -16, 17, -25);
    g.lineTo(13, -6);
    g.quadraticCurveTo(0, -10, -12, -6);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#a8321f';
    g.beginPath();
    g.moveTo(0, -30);
    g.lineTo(9, -33);
    g.lineTo(0, -36);
    g.fill();
    g.restore();
  }
  // fenerler ve kaleler (sırayla)
  m.lights.forEach((l, idx) => {
    if (!inTile(l.y, 44)) return;
    const night = bandOf(l.y) === 'night';
    g.strokeStyle = ink(l.y);
    g.lineWidth = 0.8;
    if (idx % 2 === 1) {
      g.fillStyle = night ? '#6a6070' : '#d9c08a';
      g.fillRect(l.x - 9, l.y - 8, 18, 9);
      g.strokeRect(l.x - 9, l.y - 8, 18, 9);
      for (const sx of [-12, 7]) {
        g.fillRect(l.x + sx, l.y - 15, 5, 16);
        g.strokeRect(l.x + sx, l.y - 15, 5, 16);
        g.fillStyle = '#a8321f';
        g.beginPath();
        g.moveTo(l.x + sx, l.y - 15);
        g.lineTo(l.x + sx + 2.5, l.y - 20);
        g.lineTo(l.x + sx + 5, l.y - 15);
        g.fill();
        g.fillStyle = night ? '#6a6070' : '#d9c08a';
      }
      g.fillStyle = ink(l.y, 0.85);
      g.fillRect(l.x - 2, l.y - 5, 4, 6);
      return;
    }
    if (night) {
      const gl = g.createRadialGradient(l.x, l.y - 16, 0, l.x, l.y - 16, 30);
      gl.addColorStop(0, 'rgba(255,226,150,.7)');
      gl.addColorStop(1, 'rgba(255,226,150,0)');
      g.fillStyle = gl;
      g.fillRect(l.x - 30, l.y - 46, 60, 60);
    }
    g.fillStyle = '#efe3c4';
    g.beginPath();
    g.moveTo(l.x - 4.5, l.y);
    g.lineTo(l.x - 2.8, l.y - 17);
    g.lineTo(l.x + 2.8, l.y - 17);
    g.lineTo(l.x + 4.5, l.y);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#a8321f';
    g.fillRect(l.x - 3.4, l.y - 12, 6.8, 2.6);
    g.beginPath();
    g.moveTo(l.x - 3.5, l.y - 17);
    g.lineTo(l.x, l.y - 22);
    g.lineTo(l.x + 3.5, l.y - 17);
    g.fill();
    g.fillStyle = night ? '#fff0b8' : '#f2c14e';
    g.beginPath();
    g.arc(l.x, l.y - 19.5, 1.6, 0, Math.PI * 2);
    g.fill();
  });
  // rüzgâr gülleri
  for (const ro of m.roses) {
    if (!inTile(ro.y, ro.r + 16)) continue;
    const R = ro.r;
    g.save();
    g.translate(ro.x, ro.y);
    g.fillStyle = '#f1dfb4';
    g.strokeStyle = ink(ro.y);
    g.lineWidth = 0.8;
    g.beginPath();
    g.arc(0, 0, R, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.strokeStyle = 'rgba(168,50,31,.9)';
    g.lineWidth = 0.6;
    g.beginPath();
    g.arc(0, 0, R * 0.82, 0, Math.PI * 2);
    g.stroke();
    for (let i = 15; i >= 0; i--) {
      const rr = R * (i % 4 === 0 ? 0.95 : i % 2 === 0 ? 0.7 : 0.5);
      const [c1, c2] = i % 4 === 0 ? ['#a8321f', '#5e1a10'] : i % 2 === 0 ? ['#3d6b35', '#22401e'] : ['#c9a24a', '#7a5a1e'];
      g.save();
      g.rotate((i * Math.PI) / 8);
      g.fillStyle = c1;
      g.beginPath();
      g.moveTo(0, -rr);
      g.lineTo(rr * 0.18, 0);
      g.lineTo(0, 0);
      g.fill();
      g.fillStyle = c2;
      g.beginPath();
      g.moveTo(0, -rr);
      g.lineTo(-rr * 0.18, 0);
      g.lineTo(0, 0);
      g.fill();
      g.restore();
    }
    g.fillStyle = '#c9a24a';
    g.beginPath();
    g.arc(0, 0, R * 0.12, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#a8321f';
    g.beginPath();
    g.moveTo(0, -R - 10);
    g.lineTo(3.5, -R - 3);
    g.lineTo(-3.5, -R - 3);
    g.fill();
    g.restore();
  }
  tileCache.set(ck, cv);
  return cv;
}
