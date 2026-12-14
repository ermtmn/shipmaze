/**
 * Kariyer haritasının zemini: oyundaki görünüme benzeyen, yukarıdan bakılmış bir takımada.
 * Bölüm rotası açık su kanalıdır; çevresinde adalar (kum, çimen, orman, kaya), sığ turkuaz su,
 * köpük, ağaçlar, kayalar, yelkenliler ve fenerler. Konu bölgeleri suyun rengini değiştirir
 * (gece bölgesi karanlık, fırtına bölgesi gri). Deterministik; bir kez çizilip önbellekte tutulur.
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

const DEEP: RGB = [14, 84, 116];
const SHALLOW: RGB = [52, 186, 196];
const FOAM: RGB = [236, 250, 252];
const SAND: RGB = [226, 206, 150];
const GRASS: RGB = [98, 140, 70];
const FOREST: RGB = [52, 96, 46];
const ROCK: RGB = [128, 120, 108];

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
}

let model: ChartModel | null = null;
const tileCache = new Map<string, HTMLCanvasElement>();

/** Karo yüksekliği (harita birimi = CSS piksel). */
export const TILE_H = 384;

/** D-59: önceden çizimde kullanılan gerçek zemin dokuları (Poly Haven, CC0; tools/tex). */
export interface ChartTex { w: number; h: number; d: Uint8ClampedArray; mean: RGB }
export interface ChartTextures { sand: ChartTex; grass: ChartTex; forest: ChartTex; rock: ChartTex }
/** dokuyu harita biriminde `per` birimde bir tekrar edecek şekilde örnekle; ortalamaya göre oran döndür */
function texAt(t: ChartTex, x: number, y: number, per: number): RGB {
  const tx = ((Math.floor((x / per) * t.w) % t.w) + t.w) % t.w, ty = ((Math.floor((y / per) * t.h) % t.h) + t.h) % t.h;
  const q = (ty * t.w + tx) * 4;
  return [t.d[q]! / t.mean[0], t.d[q + 1]! / t.mean[1], t.d[q + 2]! / t.mean[2]];
}
function texMix(base: RGB, t: ChartTex, x: number, y: number, per: number, amt: number): RGB {
  const r = texAt(t, x, y, per);
  // renk tonu paletten, ayrıntı ve hafif ton farkı dokudan
  const l = (r[0] + r[1] + r[2]) / 3;
  const f = (i: number) => base[i]! * (1 + (l - 1) * amt + (r[i]! - l) * amt * 0.5);
  return [f(0), f(1), f(2)];
}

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
  model = { key, W, H, heightAt, bandOf, trees, rocks, buoys, boats, lights, waves };
  tileCache.clear();
  return model;
}

/**
 * Haritayı ekran çözünürlüğünde karolar hâlinde çizer (D-20). Eskiden tek, yarım çözünürlüklü tuval büyütülüyordu
 * (telefonda ~6× bulanık). Şimdi: yükseklik alanı harita biriminde 1 örnek, karo tuvali `scale` (cihaz pikseli /
 * harita birimi, en çok 2,5) ile; ağaç, kaya, tekne, fener gibi süslemeler vektörel ve keskin.
 */
export function careerChartTile(W: number, H: number, path: P[], nodes: P[], bandOf: (y: number) => ChartBand['kind'], tileIndex: number, scale: number, sprites?: ChartSprites | null, forceK?: number, tex?: ChartTextures | null): HTMLCanvasElement {
  const m = buildModel(W, H, path, nodes, bandOf);
  // forceK: önceden çizim aracı (D-58) tam çözünürlükte çizer
  const k = forceK ?? Math.round(Math.min(2, Math.max(1, scale)) * 4) / 4;
  const detail = forceK !== undefined;
  const ck = `${tileIndex}@${k}${sprites ? 'q' : ''}`;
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
  for (let j = -1; j <= gh; j++) for (let i = 0; i < gw; i++) {
    const hx = at(hgt, i + 1, j) - at(hgt, i - 1, j), hy = at(hgt, i, j + 1) - at(hgt, i, j - 1);
    shadeG[(j + 1) * gw + i] = 1 + (-hx - hy) * 4.4;
  }
  const bil = (arr: Float32Array, u: number, v: number) => {
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const a = at(arr, i, j), b = at(arr, i + 1, j), c = at(arr, i, j + 1), d = at(arr, i + 1, j + 1);
    return a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv;
  };
  // 2) renk: her cihaz pikseli için (D-24) — kıyı çizgisi, gölge ve doku büyütülmeden keskin
  const cv = document.createElement('canvas');
  cv.width = Math.round(W * k);
  cv.height = Math.round(th * k);
  const g = cv.getContext('2d')!;
  const img = g.createImageData(cv.width, cv.height);
  const inv = 1 / k;
  for (let py = 0; py < cv.height; py++) {
    const v = py * inv, yy = y0 + v;
    const band = bandOf(yy);
    for (let px = 0; px < cv.width; px++) {
      const u = px * inv;
      // ince ayrıntı: kıyıya kırıntı, ağaçlık alana yaprak dokusu
      const fine = vnoise(u * 0.55, yy * 0.55) - 0.5;
      // D-58: önceden çizimde (3×) ek ince doku: çim/yaprak/kum tanesi, su dalgacığı
      const micro = detail ? vnoise(u * 2.3, yy * 2.3) - 0.5 + (vnoise(u * 5.1 + 11, yy * 5.1) - 0.5) * 0.6 : 0;
      const h = bil(hgt, u, v) + fine * 0.035 + micro * (detail ? 0.006 : 0);
      let c: RGB;
      if (h < 0) {
        c = mix(DEEP, SHALLOW, ss(-0.55, -0.02, h));
        if (band === 'storm') c = mix(c, [70, 92, 104], 0.45);
        c = mix(c, FOAM, ss(-0.045, 0, h) * 0.85);
        c = mix(c, [255, 255, 255], (vnoise(u * 0.2, yy * 0.06) - 0.5) * 0.1 + 0.02);
        if (detail) { const rip = vnoise(u * 0.9 + 3, yy * 2.6); c = mix(c, [235, 250, 255], Math.max(0, rip - 0.72) * 0.55 * (1 - ss(-0.5, -0.05, h) * 0.4)); }
      } else {
        const veg = bil(vegG, u, v) + fine * 0.12;
        if (tex) {
          const sand = texMix(SAND, tex.sand, u, yy, 70, 0.9);
          const grass = texMix(GRASS, tex.grass, u, yy, 60, 1.1);
          const forest = texMix(FOREST, tex.forest, u + 37, yy, 60, 1.2);
          const rock = texMix(ROCK, tex.rock, u, yy, 80, 1.1);
          c = mix(sand, mix(grass, forest, ss(0.45, 0.65, veg)), ss(0.02, 0.1, h));
          c = mix(c, rock, ss(0.6, 0.95, h));
        } else {
          c = mix(SAND, mix(GRASS, FOREST, ss(0.45, 0.65, veg)), ss(0.02, 0.1, h));
          c = mix(c, ROCK, ss(0.6, 0.95, h));
        }
        const shade = bil(shadeG, u, v) * (1 + fine * 0.16 + micro * (detail && !tex ? 0.22 : detail ? 0.08 : 0));
        c = [c[0] * shade, c[1] * shade, c[2] * shade];
      }
      if (band === 'night') c = [c[0] * 0.38, c[1] * 0.42, c[2] * 0.6];
      else if (band === 'gold') c = mix(c, [255, 196, 110], 0.12);
      const q = (py * cv.width + px) * 4;
      img.data[q] = Math.min(255, c[0]);
      img.data[q + 1] = Math.min(255, c[1]);
      img.data[q + 2] = Math.min(255, c[2]);
      img.data[q + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  g.setTransform(k, 0, 0, k, 0, -y0 * k);
  const inTile = (y: number, pad: number) => y > y0 - pad && y < y1 + pad;
  // ağaçlar (gölgeli tepeler, oyundaki gibi)
  for (const t of m.trees) {
    if (!inTile(t.y, 12)) continue;
    const { x, y, s } = t;
    const night = bandOf(y) === 'night';
    // D-46: Quaternius modellerinden çizilmiş resim (yüksekte çam, alçakta yapraklı ağaç, arada çalı)
    if (sprites && sprites.trees.length) {
      const hv = hash(Math.round(x * 3), Math.round(y * 3));
      const hh = m.heightAt(x, y);
      const set = s < 2.7 && hv < 0.35 ? sprites.bushes : hh > 0.42 || hv > 0.72 ? sprites.pines : sprites.trees;
      const sp = set[Math.floor(hv * 997) % set.length] ?? sprites.trees[0]!;
      const d = s * (set === sprites.bushes ? 2.8 : 4.2);
      g.fillStyle = 'rgba(0,0,0,.22)';
      g.beginPath();
      g.ellipse(x + s * 0.7, y + s * 0.55, s * 0.95, s * 0.7, 0, 0, Math.PI * 2);
      g.fill();
      g.drawImage(night ? sp.night : sp.day, x - d / 2, y - d * 0.62, d, d);
      continue;
    }
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.beginPath();
    g.ellipse(x + s * 0.6, y + s * 0.6, s, s * 0.8, 0, 0, Math.PI * 2);
    g.fill();
    const gr = g.createRadialGradient(x - s * 0.35, y - s * 0.35, 0.3, x, y, s);
    gr.addColorStop(0, night ? '#2b4a3a' : '#6fa055');
    gr.addColorStop(1, night ? '#0f2018' : '#24461f');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
  }
  // kayalar ve şamandıralar (kanal kenarında)
  for (const o of m.rocks) {
    if (!inTile(o.y, 10)) continue;
    const { x, y } = o;
    if (sprites && sprites.rocks.length) {
      const sp = sprites.rocks[Math.floor(o.rot * 997) % sprites.rocks.length]!;
      g.fillStyle = 'rgba(255,255,255,.5)';
      g.beginPath();
      g.ellipse(x, y + 1.5, 7, 4.5, 0, 0, Math.PI * 2);
      g.fill();
      g.drawImage(bandOf(y) === 'night' ? sp.night : sp.day, x - 7, y - 7.5, 14, 14);
      continue;
    }
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.beginPath();
    g.ellipse(x, y + 1, 6, 4, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#5d564c';
    g.beginPath();
    g.ellipse(x, y, 4.5, 3.4, o.rot, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#8f877a';
    g.beginPath();
    g.ellipse(x - 1, y - 1, 2.4, 1.8, 0, 0, Math.PI * 2);
    g.fill();
  }
  for (const o of m.buoys) {
    if (!inTile(o.y, 6)) continue;
    g.fillStyle = o.side < 0 ? '#e0453a' : '#2fae5e';
    g.beginPath();
    g.arc(o.x, o.y, 2.6, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.7)';
    g.lineWidth = 1;
    g.stroke();
  }
  // tekneler ve dümen suyu
  for (const b of m.boats) {
    if (!inTile(b.y, 26)) continue;
    g.save();
    g.translate(b.x, b.y);
    g.rotate(b.ang + Math.PI / 2);
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.beginPath();
    g.moveTo(-2, 4);
    g.lineTo(-7, 22);
    g.lineTo(7, 22);
    g.lineTo(2, 4);
    g.fill();
    g.fillStyle = '#fbfdff';
    g.beginPath();
    g.moveTo(0, -7);
    g.quadraticCurveTo(3.5, -2, 3, 5);
    g.lineTo(-3, 5);
    g.quadraticCurveTo(-3.5, -2, 0, -7);
    g.fill();
    g.fillStyle = '#26404d';
    g.fillRect(-1.5, -1, 3, 3);
    g.restore();
  }
  // fenerler
  for (const best of m.lights) {
    if (!inTile(best.y, 44)) continue;
    const night = bandOf(best.y) === 'night';
    if (night) {
      const gl = g.createRadialGradient(best.x, best.y - 8, 0, best.x, best.y - 8, 34);
      gl.addColorStop(0, 'rgba(255,240,180,.75)');
      gl.addColorStop(1, 'rgba(255,240,180,0)');
      g.fillStyle = gl;
      g.fillRect(best.x - 34, best.y - 42, 68, 68);
    }
    g.fillStyle = 'rgba(0,0,0,.3)';
    g.beginPath();
    g.ellipse(best.x + 3, best.y + 2, 6, 3, 0, 0, Math.PI * 2);
    g.fill();
    for (let s2 = 0; s2 < 4; s2++) {
      g.fillStyle = s2 % 2 ? '#d93b30' : '#f4f1ea';
      g.fillRect(best.x - 3 + s2 * 0.3, best.y - 4 - s2 * 3.5, 6 - s2 * 0.6, 3.5);
    }
    g.fillStyle = night ? '#fff4c0' : '#ffd166';
    g.fillRect(best.x - 2, best.y - 19, 4, 3.5);
  }
  // ince dalga çizgileri açık suda
  g.strokeStyle = 'rgba(220,248,255,.16)';
  g.lineWidth = 1.2;
  for (const w of m.waves) {
    if (!inTile(w.y, 4)) continue;
    g.beginPath();
    g.moveTo(w.x, w.y);
    g.quadraticCurveTo(w.x + 4, w.y - 3, w.x + 8, w.y);
    g.quadraticCurveTo(w.x + 12, w.y + 3, w.x + 16, w.y);
    g.stroke();
  }
  tileCache.set(ck, cv);
  return cv;
}
