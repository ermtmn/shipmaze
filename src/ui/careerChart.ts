/**
 * Kariyer haritasının zemini: oyundaki görünüme benzeyen, yukarıdan bakılmış bir takımada.
 * Bölüm rotası açık su kanalıdır; çevresinde adalar (kum, çimen, orman, kaya), sığ turkuaz su,
 * köpük, ağaçlar, kayalar, yelkenliler ve fenerler. Konu bölgeleri suyun rengini değiştirir
 * (gece bölgesi karanlık, fırtına bölgesi gri). Deterministik; bir kez çizilip önbellekte tutulur.
 */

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

let cache: { key: string; canvas: HTMLCanvasElement } | null = null;

/**
 * @param path örnekleme noktaları (rota boyunca sık), CSS piksel
 * @param bandOf y → bölge türü
 */
export function careerChart(W: number, H: number, path: P[], nodes: P[], bandOf: (y: number) => ChartBand['kind']): HTMLCanvasElement {
  const key = `${W}x${H}:${path.length}`;
  if (cache?.key === key) return cache.canvas;
  const S = 0.5; // yükseklik alanı çözünürlüğü (CSS pikselin yarısı), sonra yumuşak büyütülür
  const gw = Math.ceil(W * S), gh = Math.ceil(H * S);
  // rota mesafesi: satır başına yakın rota noktaları
  const byRow: P[][] = Array.from({ length: Math.ceil(H / 40) + 1 }, () => []);
  for (const p of path) {
    const r = Math.floor(p.y / 40);
    for (let k = r - 2; k <= r + 2; k++) byRow[k]?.push(p);
  }
  const hgt = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) {
    const y = j / S;
    const near = byRow[Math.floor(y / 40)] ?? [];
    for (let i = 0; i < gw; i++) {
      const x = i / S;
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
      // kenar şeritleri çoğunlukla kara (çerçeve hissi)
      h += ss(W * 0.3, W * 0.02, Math.min(x, W - x)) * 0.35;
      hgt[j * gw + i] = h;
    }
  }
  // renk + tepe gölgesi (ışık kuzeybatıdan)
  const low = document.createElement('canvas');
  low.width = gw;
  low.height = gh;
  const lc = low.getContext('2d')!;
  const img = lc.createImageData(gw, gh);
  for (let j = 0; j < gh; j++) {
    const band = bandOf(j / S);
    for (let i = 0; i < gw; i++) {
      const h = hgt[j * gw + i]!;
      const hx = hgt[j * gw + Math.min(gw - 1, i + 1)]! - hgt[j * gw + Math.max(0, i - 1)]!;
      const hy = hgt[Math.min(gh - 1, j + 1) * gw + i]! - hgt[Math.max(0, j - 1) * gw + i]!;
      let c: RGB;
      if (h < 0) {
        c = mix(DEEP, SHALLOW, ss(-0.55, -0.02, h));
        if (band === 'storm') c = mix(c, [70, 92, 104], 0.45);
        c = mix(c, FOAM, ss(-0.05, 0, h) * 0.85);
        // su dokusu
        c = mix(c, [255, 255, 255], (fbm(i * 0.4, j * 0.12, 2) - 0.5) * 0.1 + 0.02);
      } else {
        const veg = fbm(i * 0.09 + 30, j * 0.09, 3);
        c = mix(SAND, mix(GRASS, FOREST, ss(0.45, 0.65, veg)), ss(0.02, 0.1, h));
        c = mix(c, ROCK, ss(0.6, 0.95, h));
        const shade = 1 + (-hx - hy) * 2.2;
        c = [c[0] * shade, c[1] * shade, c[2] * shade];
      }
      if (band === 'night') c = [c[0] * 0.38, c[1] * 0.42, c[2] * 0.6];
      else if (band === 'gold') c = mix(c, [255, 196, 110], 0.12);
      const k = (j * gw + i) * 4;
      img.data[k] = c[0];
      img.data[k + 1] = c[1];
      img.data[k + 2] = c[2];
      img.data[k + 3] = 255;
    }
  }
  lc.putImageData(img, 0, 0);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(low, 0, 0, W, H);
  const at = (x: number, y: number) => hgt[Math.min(gh - 1, Math.max(0, Math.round(y * S))) * gw + Math.min(gw - 1, Math.max(0, Math.round(x * S)))]!;
  const r = rng(77);
  const nearNode = (x: number, y: number, rr: number) => nodes.some((p) => Math.abs(p.x - x) < rr && Math.abs(p.y - y) < rr);

  // ağaçlar (gölgeli tepeler, oyundaki gibi)
  for (let k = 0; k < (W * H) / 140; k++) {
    const x = r() * W, y = r() * H, h = at(x, y);
    if (h < 0.12 || h > 0.75 || fbm(x * 0.045 + 30, y * 0.045, 3) < 0.42) continue;
    const s = 2.2 + r() * 2.6;
    const night = bandOf(y) === 'night';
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
  for (let k = 0; k < path.length; k += 7) {
    const p = path[k]!;
    const side = r() < 0.5 ? -1 : 1;
    const x = p.x + side * (24 + r() * 12), y = p.y + (r() - 0.5) * 20;
    if (at(x, y) > -0.02 || nearNode(x, y, 26)) continue;
    if (r() < 0.55) {
      g.fillStyle = 'rgba(255,255,255,.55)';
      g.beginPath();
      g.ellipse(x, y + 1, 6, 4, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#5d564c';
      g.beginPath();
      g.ellipse(x, y, 4.5, 3.4, r(), 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#8f877a';
      g.beginPath();
      g.ellipse(x - 1, y - 1, 2.4, 1.8, 0, 0, Math.PI * 2);
      g.fill();
    } else {
      g.fillStyle = side < 0 ? '#e0453a' : '#2fae5e';
      g.beginPath();
      g.arc(x, y, 2.6, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,.7)';
      g.lineWidth = 1;
      g.stroke();
    }
  }
  // tekneler ve dümen suyu
  for (let k = 11; k < path.length - 5; k += 23 + Math.floor(r() * 10)) {
    const p = path[k]!, q = path[k + 3]!;
    if (nearNode(p.x, p.y, 34)) continue;
    const off = (r() < 0.5 ? -1 : 1) * 12;
    const ang = Math.atan2(q.y - p.y, q.x - p.x) + (r() < 0.5 ? Math.PI : 0);
    g.save();
    g.translate(p.x + off, p.y);
    g.rotate(ang + Math.PI / 2);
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
  // fenerler: her konu bölgesinin başında karada
  for (const p of nodes.filter((_, i) => [0, 10, 20, 30, 40, 50, 70, 90].includes(i))) {
    let best: P | null = null;
    for (let t = 0; t < 30 && !best; t++) {
      const x = p.x + (r() < 0.5 ? -1 : 1) * (40 + r() * 50), y = p.y + (r() - 0.5) * 40;
      if (at(x, y) > 0.06 && x > 14 && x < W - 14) best = { x, y };
    }
    if (!best) continue;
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
    for (let s = 0; s < 4; s++) {
      g.fillStyle = s % 2 ? '#d93b30' : '#f4f1ea';
      g.fillRect(best.x - 3 + s * 0.3, best.y - 4 - s * 3.5, 6 - s * 0.6, 3.5);
    }
    g.fillStyle = night ? '#fff4c0' : '#ffd166';
    g.fillRect(best.x - 2, best.y - 19, 4, 3.5);
  }
  // ince dalga çizgileri açık suda
  g.strokeStyle = 'rgba(220,248,255,.16)';
  g.lineWidth = 1.2;
  for (let k = 0; k < (W * H) / 900; k++) {
    const x = r() * W, y = r() * H;
    if (at(x, y) > -0.2) continue;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 4, y - 3, x + 8, y);
    g.quadraticCurveTo(x + 12, y + 3, x + 16, y);
    g.stroke();
  }
  cache = { key, canvas: cv };
  return cv;
}
