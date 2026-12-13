import * as THREE from 'three';
import type { ShipConfig } from '../data/types';

/**
 * Gerçekçi gemi modelleri (şartname §16; Catch & Capital tarzı gerçeğe yakın tekneler).
 * Gövde, kesitlerden örülür (loft): kavisli küpeşte (sheer), yükselen baş, baş bodoslama eğimi,
 * V karina, ayna kıç; köşe renkleriyle boya bantları ve tahta suları. Gerçek boyut (metre);
 * burun −z yönünde (heading 0 = kuzey).
 */

interface HullSpec {
  L: number;
  B: number;
  /** Su hattından güverte kenarına yükseklik (orta) */
  freeboard: number;
  /** Su hattının altındaki derinlik (karina) */
  draft: number;
  /** Küpeştenin başta/kıçta ek yükselmesi */
  sheerBow: number;
  sheerStern: number;
  /** Baş bodoslamasının üstte öne taşması (m) */
  rake: number;
  /** Ayna kıç genişlik oranı (0 = sivri kıç/kayık) */
  transom: number;
  /** Kesit dolgunluğu (0 = keskin V, 1 = kutu) */
  fullness: number;
  /** Kayık kıçı: kıçta da daralıp yükselen sivri form */
  doubleEnded?: boolean;
  colors: { topside: string; sheerStrake?: string; boottop: string; bottom: string; planks?: boolean };
}

const ST = 30; // istasyon sayısı (boyuna)
const SEC = 9; // kesit noktası (güverteden omurgaya)

const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** t: 0 = kıç, 1 = baş */
function halfBeam(h: HullSpec, t: number): number {
  const bow = Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.45) / 0.55), 1.8)), 0.62);
  const stern = h.doubleEnded ? Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (0.38 - t) / 0.38), 2)), 0.7) : h.transom + (1 - h.transom) * smooth(0, 0.35, t);
  return (h.B / 2) * Math.min(bow, stern);
}

function sheer(h: HullSpec, t: number): number {
  return h.freeboard + h.sheerBow * Math.pow(smooth(0.45, 1, t), 1.6) + h.sheerStern * Math.pow(smooth(0.5, 0, t), 1.6);
}

/** Loft: istasyonlar × kesit noktaları; iki borda + ayna + güverte. */
function buildHull(h: HullSpec): { hull: THREE.BufferGeometry; deck: THREE.BufferGeometry; deckEdge: THREE.Vector3[][] } {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const cTop = new THREE.Color(h.colors.topside), cSheer = new THREE.Color(h.colors.sheerStrake ?? h.colors.topside);
  const cBoot = new THREE.Color(h.colors.boottop), cBottom = new THREE.Color(h.colors.bottom), tmp = new THREE.Color();
  const grid: THREE.Vector3[][] = [];
  for (let i = 0; i < ST; i++) {
    const t = i / (ST - 1);
    const w = Math.max(0.02, halfBeam(h, t));
    const top = sheer(h, t);
    const keel = -h.draft * (0.35 + 0.65 * smooth(0, 0.25, t) * smooth(1.02, 0.7, t)) * (h.doubleEnded ? smooth(-0.05, 0.25, t) * 0.7 + 0.3 : 1);
    const row: THREE.Vector3[] = [];
    for (let j = 0; j < SEC; j++) {
      const s = j / (SEC - 1); // 0 güverte kenarı, 1 omurga
      const y = top + (keel - top) * s;
      // kesit: üstte dik borda, altta V'ye kapanan karina
      const shape = s < 0.45 ? 1 - 0.06 * s : Math.pow(Math.max(0, 1 - (s - 0.45) / 0.55), 0.55 + 0.9 * (1 - h.fullness));
      const x = w * shape;
      // baş bodoslaması: üst kısım öne taşar
      const zt = -h.L / 2 + t * h.L;
      const rakeShift = h.rake * (1 - s) * Math.pow(smooth(0.82, 1, t), 1.5);
      const sternRake = h.doubleEnded ? h.rake * 0.5 * (1 - s) * Math.pow(smooth(0.18, 0, t), 1.5) : 0;
      row.push(new THREE.Vector3(x, y, -(zt + rakeShift) + sternRake));
    }
    grid.push(row);
  }
  const colorAt = (y: number, xNorm: number) => {
    if (y < -0.06 * h.draft) tmp.copy(cBottom);
    else if (y < 0.12 * h.freeboard) tmp.copy(cBoot);
    else if (y > sheerYCache - 0.3 * h.freeboard) tmp.copy(cSheer);
    else tmp.copy(cTop);
    if (h.colors.planks && y > 0) tmp.multiplyScalar(0.92 + 0.08 * Math.sin(y * 18) + 0.03 * xNorm);
    return tmp;
  };
  let sheerYCache = 0;
  for (const side of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i < ST; i++) {
      sheerYCache = grid[i]![0]!.y;
      for (let j = 0; j < SEC; j++) {
        const p = grid[i]![j]!;
        pos.push(p.x * side, p.y, p.z);
        const c = colorAt(p.y, j / SEC);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < ST - 1; i++) for (let j = 0; j < SEC - 1; j++) {
      const a = base + i * SEC + j, b = a + SEC, c = a + 1, d = b + 1;
      if (side === 1) idx.push(a, b, c, c, b, d); else idx.push(a, c, b, c, d, b);
    }
  }
  // ayna kıç (istasyon 0) — iki bordanın kesitlerini kapat
  if (!h.doubleEnded) {
    const base = pos.length / 3;
    sheerYCache = grid[0]![0]!.y;
    for (let j = 0; j < SEC; j++) for (const side of [1, -1]) {
      const p = grid[0]![j]!;
      pos.push(p.x * side, p.y, p.z);
      const c = colorAt(p.y, 0);
      col.push(c.r, c.g, c.b);
    }
    for (let j = 0; j < SEC - 1; j++) { const a = base + j * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  const hull = new THREE.BufferGeometry();
  hull.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  hull.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  hull.setIndex(idx);
  hull.computeVertexNormals();
  // güverte: iki güverte kenarı arasında şerit (biraz içeride ve aşağıda)
  const dpos: number[] = [], didx: number[] = [];
  const edge: THREE.Vector3[][] = [];
  for (let i = 0; i < ST; i++) {
    const p = grid[i]![0]!;
    const inset = 0.92;
    dpos.push(p.x * inset, p.y - 0.08 * h.freeboard, p.z, -p.x * inset, p.y - 0.08 * h.freeboard, p.z);
    edge.push([p.clone(), new THREE.Vector3(-p.x, p.y, p.z)]);
    if (i > 0) { const a = (i - 1) * 2; didx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const deck = new THREE.BufferGeometry();
  deck.setAttribute('position', new THREE.Float32BufferAttribute(dpos, 3));
  deck.setIndex(didx);
  deck.computeVertexNormals();
  return { hull, deck, deckEdge: edge };
}

const mat = (color: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
const hullMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  return b;
}
function cyl(r: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 10): THREE.Mesh {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m);
  c.position.set(x, y, z);
  return c;
}

/** Küpeşte boyunca boru korkuluk. */
function railing(edge: THREE.Vector3[][], from: number, to: number, height: number, r: number, m: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  for (const side of [0, 1]) {
    const pts = edge.slice(from, to).map((e) => e[side]!.clone().multiplyScalar(0.97).setY(e[side]!.y + height));
    if (pts.length < 2) continue;
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 3, r, 5), m));
    for (let k = 0; k < pts.length; k += 3) g.add(cyl(r * 0.8, height, m, pts[k]!.x, pts[k]!.y - height / 2, pts[k]!.z, 5));
  }
  return g;
}

let glowTex: THREE.Texture | null = null;
/** Fener halesi dokusu (radyal parıltı), tek sefer üretilir. */
function glowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

/** Gece görünen hale (sprite). userData.glow = true: sahne gece oranına göre büyüklük/opaklık verir. */
export function glowSprite(color: number, size: number): THREE.Sprite {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
  sp.scale.setScalar(size);
  sp.userData.glow = true;
  sp.userData.base = size;
  sp.renderOrder = 5;
  return sp;
}

/**
 * Seyir fenerleri (COLREG Kural 23): iskele kırmızı, sancak yeşil borda fenerleri, pruva direk feneri (beyaz),
 * pupa feneri (beyaz); 50 m'den uzun gemide ikinci (arka, daha yüksek) direk feneri.
 */
function navLights(g: THREE.Group, x: number, y: number, z: number, mast?: { y: number; z: number }, stern?: { y: number; z: number }, mast2?: { y: number; z: number }): void {
  const r = Math.max(0.1, x * 0.05);
  const halo = Math.max(1.6, 1.4 + x * 0.22);
  const lamp = (c: number, px: number, py: number, pz: number, rr: number) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(rr, 8, 6), new THREE.MeshBasicMaterial({ color: c }));
    m.position.set(px, py, pz);
    g.add(m);
    const sp = glowSprite(c, halo);
    sp.position.set(px, py, pz);
    g.add(sp);
  };
  lamp(0xff3344, -x, y, z, r);
  lamp(0x33ff88, x, y, z, r);
  if (mast) lamp(0xfff6d8, 0, mast.y, mast.z, r * 1.2);
  if (mast2) lamp(0xfff6d8, 0, mast2.y, mast2.z, r * 1.2);
  if (stern) lamp(0xfff6d8, 0, stern.y, stern.z, r);
}

/** Büyük ticari gemi gövdesi: dolgun, düz yan, bulb benzeri dik baş, ayna kıç. */
function bigHull(L: number, B: number, colors: HullSpec['colors'], freeK = 0.55): { g: THREE.Group; y0: number; h: HullSpec } {
  const g = new THREE.Group();
  const h: HullSpec = { L, B, freeboard: B * freeK * 0.45, draft: B * 0.3, sheerBow: B * 0.12, sheerStern: B * 0.02, rake: L * 0.02, transom: 0.82, fullness: 0.95, colors };
  const { hull, deck } = buildHull(h);
  g.add(new THREE.Mesh(hull, hullMat()));
  g.add(new THREE.Mesh(deck, mat('#7a3b2e', { roughness: 0.9 })));
  return { g, y0: h.freeboard, h };
}

/** Kıçta köprüüstü bloğu + baca. Döner: üst kat yüksekliği. */
function aftHouse(g: THREE.Group, L: number, B: number, y0: number, floors: number, color: string, funnelColor: string): number {
  const white = mat(color, { roughness: 0.5 });
  const win = mat('#17252f', { roughness: 0.08, metalness: 0.5 });
  const fh = 2.8;
  const z = L * 0.36;
  const len = Math.min(L * 0.12, 22);
  g.add(box(B * 0.8, fh * floors, len, white, 0, y0 + (fh * floors) / 2, z));
  for (let i = 0; i < floors; i++) g.add(box(B * 0.81, fh * 0.35, len * 0.9, win, 0, y0 + fh * (i + 0.62), z));
  const top = y0 + fh * floors;
  // köprüüstü kanatları
  g.add(box(B * 1.02, 0.5, len * 0.35, white, 0, top - 0.6, z - len * 0.3));
  g.add(box(B * 0.84, fh * 0.6, len * 0.4, win, 0, top - fh * 0.5, z - len * 0.5 + 0.1));
  const funnel = box(B * 0.22, fh * 2.2, len * 0.45, mat(funnelColor), 0, top + fh * 1.1, z + len * 0.25);
  g.add(funnel);
  g.add(box(B * 0.23, fh * 0.5, len * 0.46, mat('#1c1c1c'), 0, top + fh * 2.0, z + len * 0.25));
  g.add(cyl(0.25, fh * 2.4, mat('#d9dde0'), 0, top + fh * 1.2, z - len * 0.15, 6));
  const radar = box(B * 0.22, 0.25, 0.6, mat('#2d3338'), 0, top + fh * 2.2, z - len * 0.15);
  g.add(radar);
  g.userData.radar = radar;
  return top;
}

function cargo(L: number, B: number): THREE.Group {
  const { g, y0 } = bigHull(L, B, { topside: '#1f4e5f', sheerStrake: '#1f4e5f', boottop: '#151515', bottom: '#8c2a2a' });
  // ambar kapakları ve vinçler
  const hatchM = mat('#c8a24a', { roughness: 0.7 });
  const n = 4;
  for (let i = 0; i < n; i++) {
    const z = -L * 0.32 + i * L * 0.15;
    g.add(box(B * 0.7, 1.2, L * 0.11, hatchM, 0, y0 + 0.6, z));
    if (i < n - 1) {
      g.add(cyl(0.45, 9, mat('#d8b23a'), 0, y0 + 4.5, z + L * 0.075, 8));
      const boom = box(0.4, 0.4, L * 0.12, mat('#d8b23a'), 0, y0 + 7.5, z + L * 0.03);
      boom.rotation.x = -0.45;
      g.add(boom);
    }
  }
  // baş kasarası
  g.add(box(B * 0.85, 2.2, L * 0.06, mat('#e8e8e8'), 0, y0 + 1.1, -L * 0.44));
  const top = aftHouse(g, L, B, y0, 4, '#f4f4f4', '#2a5f8a');
  navLights(g, B * 0.52, top - 0.5, L * 0.3, { y: y0 + 12, z: -L * 0.4 }, { y: y0 + 2, z: L * 0.49 }, { y: top + 9, z: L * 0.33 });
  return g;
}

function container(L: number, B: number): THREE.Group {
  const { g, y0 } = bigHull(L, B, { topside: '#2b2f6b', sheerStrake: '#2b2f6b', boottop: '#151515', bottom: '#9a2c2c' }, 0.5);
  // konteyner yığınları (renkli)
  const cols = ['#c0392b', '#2471a3', '#d4ac0d', '#27ae60', '#7d3c98', '#e67e22', '#5d6d7e', '#f2f3f4'];
  const cw = 2.44, ch = 2.6, cl = 12.2;
  const rowsAcross = Math.floor((B * 0.88) / cw);
  const bays = Math.floor((L * 0.6) / (cl + 0.6));
  let k = 0;
  for (let bay = 0; bay < bays; bay++) {
    const z = -L * 0.38 + bay * (cl + 0.6) + cl / 2;
    const tiers = 3 + ((bay * 7) % 3);
    for (let tier = 0; tier < tiers; tier++) {
      for (let r = 0; r < rowsAcross; r++) {
        if (tier === tiers - 1 && (r + bay) % 4 === 0) continue;
        const c = cols[(k++ * 5 + bay * 3 + tier) % cols.length]!;
        g.add(box(cw * 0.96, ch * 0.96, cl, mat(c, { roughness: 0.75 }), (r - (rowsAcross - 1) / 2) * cw, y0 + ch / 2 + tier * ch, z));
      }
    }
  }
  const top = aftHouse(g, L, B, y0, 7, '#f4f4f4', '#c0392b');
  navLights(g, B * 0.52, top - 0.5, L * 0.3, { y: y0 + 18, z: -L * 0.42 }, { y: y0 + 2, z: L * 0.49 }, { y: top + 9, z: L * 0.33 });
  return g;
}

function tanker(L: number, B: number): THREE.Group {
  const { g, y0 } = bigHull(L, B, { topside: '#2f2f33', sheerStrake: '#2f2f33', boottop: '#151515', bottom: '#9a2c2c' }, 0.42);
  // güverte boru hattı ve tank kapakları
  const pipeM = mat('#d6a53b', { roughness: 0.5, metalness: 0.3 });
  for (const sx of [-0.12, 0, 0.12]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, L * 0.62, 8), pipeM);
    p.rotation.x = Math.PI / 2;
    p.position.set(B * sx, y0 + 0.8, -L * 0.04);
    g.add(p);
  }
  for (let i = 0; i < 8; i++) g.add(cyl(1.0, 0.6, mat('#c7c7c7'), (i % 2 ? 1 : -1) * B * 0.28, y0 + 0.3, -L * 0.34 + i * L * 0.085, 12));
  // manifold ve vinç
  g.add(box(B * 0.6, 1.6, 3, pipeM, 0, y0 + 0.8, 0));
  g.add(cyl(0.5, 10, mat('#e8e8e8'), B * 0.3, y0 + 5, 2, 8));
  g.add(box(B * 0.8, 1.8, L * 0.05, mat('#e8e8e8'), 0, y0 + 0.9, -L * 0.45));
  const top = aftHouse(g, L, B, y0, 6, '#f2f2f2', '#d35400');
  navLights(g, B * 0.52, top - 0.5, L * 0.3, { y: y0 + 14, z: -L * 0.43 }, { y: y0 + 2, z: L * 0.49 }, { y: top + 9, z: L * 0.33 });
  return g;
}

function motorboat(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const h: HullSpec = { L, B, freeboard: B * 0.32, draft: B * 0.2, sheerBow: B * 0.12, sheerStern: 0, rake: L * 0.06, transom: 0.86, fullness: 0.2, colors: { topside: '#f6f7f8', sheerStrake: '#1b4f80', boottop: '#14324a', bottom: '#2b3a44' } };
  const { hull, deck, deckEdge } = buildHull(h);
  g.add(new THREE.Mesh(hull, hullMat()));
  g.add(new THREE.Mesh(deck, mat('#d8cdb6', { roughness: 0.85 })));
  const y0 = h.freeboard;
  // konsol, ön cam, tente, koltuk
  g.add(box(B * 0.5, B * 0.34, L * 0.13, mat('#eef1f3'), 0, y0 + B * 0.17, -L * 0.02));
  const glass = box(B * 0.52, B * 0.2, 0.06, mat('#203845', { roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.85 }), 0, y0 + B * 0.42, -L * 0.085);
  glass.rotation.x = -0.6;
  g.add(glass);
  g.add(box(B * 0.66, 0.06, L * 0.24, mat('#e6e9eb'), 0, y0 + B * 0.85, L * 0.06));
  for (const sx of [-1, 1]) for (const z of [-0.04, 0.17]) g.add(cyl(0.035, B * 0.6, mat('#c8d0d6', { metalness: 0.7, roughness: 0.3 }), sx * B * 0.3, y0 + B * 0.55, L * z, 6));
  g.add(box(B * 0.55, B * 0.12, L * 0.09, mat('#2f3b44'), 0, y0 + B * 0.06, L * 0.12));
  // dıştan takma motor
  const ob = new THREE.Group();
  ob.add(box(B * 0.2, B * 0.26, B * 0.24, mat('#1d2226', { roughness: 0.35 }), 0, y0 + B * 0.05, 0));
  ob.add(box(B * 0.07, B * 0.42, B * 0.1, mat('#2b3035'), 0, y0 - B * 0.25, B * 0.04));
  ob.position.z = L * 0.5 + B * 0.08;
  g.add(ob);
  g.add(railing(deckEdge, Math.round(ST * 0.55), ST - 1, B * 0.18, 0.025, mat('#c8d0d6', { metalness: 0.8, roughness: 0.25 })));
  navLights(g, B * 0.42, y0 + 0.08, -L * 0.25, { y: y0 + 1.6, z: -L * 0.05 }, { y: y0 + 0.4, z: L * 0.48 });
  return g;
}

/** Ege tirhandil / kayık tarzı balıkçı (Catch & Capital'daki tekneler gibi). */
function fishing(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const h: HullSpec = { L, B, freeboard: B * 0.28, draft: B * 0.36, sheerBow: B * 0.26, sheerStern: B * 0.14, rake: L * 0.05, transom: 0, fullness: 0.55, doubleEnded: true, colors: { topside: '#f3efe4', sheerStrake: '#2763a8', boottop: '#2763a8', bottom: '#9e2b25', planks: true } };
  const { hull, deck, deckEdge } = buildHull(h);
  g.add(new THREE.Mesh(hull, hullMat()));
  g.add(new THREE.Mesh(deck, mat('#9a7650', { roughness: 0.9 })));
  const y0 = h.freeboard;
  const wood = mat('#7a5230', { roughness: 0.85 });
  // kıvrık baş bodoslaması (kayık ruhu)
  const stemPts = [new THREE.Vector3(0, -h.draft * 0.3, -L * 0.5), new THREE.Vector3(0, y0, -L * 0.52 - h.rake * 0.6), new THREE.Vector3(0, y0 + h.sheerBow * 1.25, -L * 0.53 - h.rake)];
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stemPts), 12, B * 0.035, 6), wood));
  // küpeşte (tahta parmaklık) ve borda usturmaça lastikleri
  for (const side of [0, 1]) {
    const pts = deckEdge.map((e) => e[side]!.clone().setY(e[side]!.y + B * 0.04));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, B * 0.03, 5), wood));
    for (let k = 9; k < ST - 8; k += 4) {
      const e = deckEdge[k]![side]!;
      const tire = new THREE.Mesh(new THREE.TorusGeometry(B * 0.075, B * 0.03, 6, 12), mat('#1b1b1b', { roughness: 0.95 }));
      tire.position.set(e.x * 1.02, e.y - B * 0.12, e.z);
      tire.rotation.y = Math.PI / 2;
      g.add(tire);
    }
  }
  // kaptan köşkü (kıça yakın), pencereler, çatı
  const cab = new THREE.Group();
  cab.add(box(B * 0.56, B * 0.46, L * 0.17, mat('#f6f3ea'), 0, B * 0.23, 0));
  cab.add(box(B * 0.62, B * 0.05, L * 0.2, mat('#2763a8'), 0, B * 0.48, 0));
  const win = mat('#1a2c38', { roughness: 0.1, metalness: 0.4 });
  cab.add(box(B * 0.5, B * 0.12, 0.05, win, 0, B * 0.33, -L * 0.087));
  for (const sx of [-1, 1]) cab.add(box(0.05, B * 0.12, L * 0.1, win, sx * B * 0.282, B * 0.33, 0));
  cab.position.set(0, y0, L * 0.16);
  g.add(cab);
  // direk, bumba, seyir fenerleri; ağ makarası, ağ yığını, şamandıralar
  const mast = cyl(B * 0.03, B * 1.7, mat('#d6cfbf'), 0, y0 + B * 0.85, -L * 0.12, 8);
  g.add(mast);
  const boom = cyl(B * 0.022, L * 0.34, mat('#d6cfbf'), 0, y0 + B * 0.55, L * 0.02, 6);
  boom.rotation.x = Math.PI / 2 - 0.3;
  g.add(boom);
  const drum = cyl(B * 0.15, B * 0.5, mat('#3c6e3c'), 0, y0 + B * 0.16, L * 0.36, 14);
  drum.rotation.z = Math.PI / 2;
  g.add(drum);
  const net = new THREE.Mesh(new THREE.SphereGeometry(B * 0.22, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#5d7f6a', { roughness: 1 }));
  net.scale.set(1.2, 0.5, 1.6);
  net.position.set(0, y0, -L * 0.02);
  g.add(net);
  for (const sx of [-0.25, 0.05, 0.3]) { const f = new THREE.Mesh(new THREE.SphereGeometry(B * 0.06, 8, 6), mat('#ff7a1a')); f.position.set(B * sx, y0 + B * 0.06, L * 0.29); g.add(f); }
  navLights(g, B * 0.47, y0 + B * 0.46 + B * 0.05, L * 0.09, { y: y0 + B * 1.72, z: -L * 0.12 }, { y: y0 + 0.8, z: L * 0.47 });
  return g;
}

/** Ro-ro yolcu/araç feribotu. */
function ferry(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const h: HullSpec = { L, B, freeboard: B * 0.32, draft: B * 0.23, sheerBow: B * 0.08, sheerStern: 0.0, rake: L * 0.025, transom: 0.9, fullness: 0.85, colors: { topside: '#f7f8f9', sheerStrake: '#f7f8f9', boottop: '#123a6b', bottom: '#8c2a2a' } };
  const { hull, deck } = buildHull(h);
  g.add(new THREE.Mesh(hull, hullMat()));
  g.add(new THREE.Mesh(deck, mat('#6f7b84', { roughness: 0.9 })));
  const y0 = h.freeboard;
  const white = mat('#fbfbfb', { roughness: 0.45 });
  const win = mat('#17252f', { roughness: 0.08, metalness: 0.5 });
  const blue = mat('#123a6b');
  // gövde şeridi ve şirket rengi
  for (const sx of [-1, 1]) g.add(box(0.08, B * 0.05, L * 0.62, blue, sx * B * 0.499, y0 * 0.62, L * 0.05));
  // araç güvertesi (başta açık) ve şeritler
  for (const sx of [-0.25, 0, 0.25]) g.add(box(0.22, 0.03, L * 0.2, mat('#f0e6a0'), B * sx, y0 - 0.05, -L * 0.3));
  // üst yapı: üç kat, pencere bantları
  const decks = [{ w: 0.92, h: 0.2, len: 0.56, z: 0.06 }, { w: 0.86, h: 0.18, len: 0.46, z: 0.08 }, { w: 0.7, h: 0.15, len: 0.24, z: 0.0 }];
  let y = y0;
  for (const d of decks) {
    g.add(box(B * d.w, B * d.h, L * d.len, white, 0, y + (B * d.h) / 2, L * d.z));
    for (const sx of [-1, 1]) g.add(box(0.06, B * d.h * 0.42, L * d.len * 0.94, win, sx * B * d.w * 0.502, y + B * d.h * 0.55, L * d.z));
    g.add(box(B * d.w * 0.94, B * d.h * 0.42, 0.06, win, 0, y + B * d.h * 0.55, L * d.z - L * d.len * 0.502));
    y += B * d.h;
  }
  // köprüüstü kanatları
  g.add(box(B * 1.06, B * 0.04, L * 0.035, white, 0, y - B * 0.11, L * 0.0 - L * 0.1));
  // radar direği, radar, baca
  g.add(cyl(B * 0.012, B * 0.35, mat('#d9dde0'), 0, y + B * 0.17, -L * 0.04, 6));
  const radar = box(B * 0.26, B * 0.02, B * 0.04, mat('#2d3338'), 0, y + B * 0.32, -L * 0.04);
  g.add(radar);
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.085, B * 0.11, B * 0.34, 18), blue);
  funnel.position.set(0, y + B * 0.08, L * 0.22);
  funnel.scale.z = 1.6;
  g.add(funnel);
  const band = cyl(B * 0.1, B * 0.05, mat('#f2c14e'), 0, y + B * 0.16, L * 0.22, 18);
  band.scale.z = 1.6;
  g.add(band);
  // can filikaları
  for (const sx of [-1, 1]) for (const z of [0, 0.12, 0.24]) {
    const lb = new THREE.Mesh(new THREE.CapsuleGeometry(B * 0.04, L * 0.05, 4, 8), mat('#ff6a00'));
    lb.rotation.x = Math.PI / 2;
    lb.position.set(sx * B * 0.45, y0 + B * 0.42, L * (-0.08 + z));
    g.add(lb);
  }
  // kıç rampası
  const ramp = box(B * 0.5, B * 0.04, L * 0.04, mat('#5d666d'), 0, y0 + B * 0.02, L * 0.51);
  ramp.rotation.x = 0.25;
  g.add(ramp);
  g.userData.radar = radar;
  navLights(g, B * 0.53, y - B * 0.1, -L * 0.1, { y: y + B * 0.36, z: -L * 0.04 }, { y: y0 + B * 0.3, z: L * 0.5 }, { y: y + B * 0.5, z: L * 0.2 });
  return g;
}


// ------------------------------------------------------------------
// Oyuncunun hızlı tekneleri (D-16): 10 sürat teknesi / motoryat + trafik yelkenlisi.
// Ortak parçalar: profil blok (yandan çizilen eğik üst yapı), cam, kokpit konsolu ve dümen simidi.
// Her model userData.helm (kokpit kamerası göz noktası, yerel) ve userData.wheel (dönen simit) taşır.
// ------------------------------------------------------------------

const glassMat = () => mat('#16242e', { roughness: 0.06, metalness: 0.55 });
const chrome = () => mat('#cfd6db', { metalness: 0.85, roughness: 0.25 });

/** Yandan (z, y) profil çokgeninden x boyunca genişliği w olan blok. z: −baş, +kıç. */
function profileBlock(w: number, pts: [number, number][], m: THREE.Material, x = 0): THREE.Mesh {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: true, bevelSize: Math.min(0.08, w * 0.03), bevelThickness: Math.min(0.08, w * 0.03), bevelSegments: 1 });
  geo.rotateY(Math.PI / 2);
  geo.translate(-w / 2 + x, 0, 0);
  return new THREE.Mesh(geo, m);
}

/** Profil bloğun iki yanına ve önüne koyu cam bandı (biraz dışarıda). */
function windowBand(g: THREE.Group, w: number, pts: [number, number][]): void {
  g.add(profileBlock(w + 0.06, pts, glassMat()));
}

/** Eğik ön cam: z konumunda, genişlik w, yükseklik h, geriye yatık. */
function windshield(w: number, h: number, y: number, z: number, tilt = 0.55): THREE.Group {
  const g = new THREE.Group();
  const gl = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), mat('#9fc3d4', { roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.45 }));
  gl.position.set(0, h / 2, 0);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.05, 0.06), chrome());
  frame.position.set(0, h, 0);
  g.add(gl, frame);
  g.position.set(0, y, z);
  g.rotation.x = -tilt;
  return g;
}

/**
 * Dümen konsolu: gösterge panosu (iki ışıklı saat + harita ekranı), eğik dümen simidi, gaz kolu.
 * Göz noktası simidin ~2 m gerisinde, ~0,9 m yukarısında.
 */
function helmConsole(g: THREE.Group, x: number, y: number, z: number, body = '#eef1f3', w = 0.95, standing = true, eyeH?: number): void {
  const c = new THREE.Group();
  const dark = mat('#1c2328', { roughness: 0.5 });
  c.add(box(w, 0.85, 0.55, mat(body), 0, 0.425, 0));
  const dash = box(w * 0.96, 0.05, 0.5, dark, 0, 0.9, -0.02);
  dash.rotation.x = 0.35;
  c.add(dash);
  // saatler ve ekran
  const glow = (col: string) => new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.55, roughness: 0.4 });
  for (const sx of [-0.28, 0.28]) {
    const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 16), glow('#e9f3ff'));
    gauge.rotation.x = Math.PI / 2 - 0.35;
    gauge.position.set(sx * w, 0.98, -0.12);
    c.add(gauge);
  }
  const screen = box(0.32, 0.2, 0.03, glow('#2f87b8'), 0, 0.99, -0.1);
  screen.rotation.x = -0.35;
  c.add(screen);
  // dümen simidi (eğik)
  const wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.018, 8, 24), mat('#20262b', { roughness: 0.4 })));
  for (let k = 0; k < 3; k++) { const sp = box(0.36, 0.022, 0.02, chrome()); sp.rotation.z = (k * Math.PI) / 3; wheel.add(sp); }
  wheel.add(cyl(0.035, 0.05, chrome()).rotateX(Math.PI / 2));
  const mount = new THREE.Group();
  mount.add(wheel);
  mount.position.set(-0.05, 1.03, 0.3);
  mount.rotation.x = -0.5;
  c.add(mount);
  // gaz kolu
  const lever = cyl(0.015, 0.16, chrome(), w * 0.36, 1.0, 0.16);
  lever.rotation.x = 0.5;
  c.add(lever, box(0.04, 0.04, 0.04, dark, w * 0.36, 1.08, 0.12));
  c.position.set(x, y, z);
  g.add(c);
  g.userData.wheel = wheel;
  // göz: simidin ~1,4 m gerisinde, ~0,8 m yukarısında — konsol ekranın alt yarısını doldurur (D-21)
  const eye = { x: x - 0.05, y: y + (eyeH ?? (standing ? 1.95 : 1.85)) - 0.1, z: z + 1.7 };
  g.userData.helm = eye;
  g.userData.shell = cockpitShell(eye);
  g.add(g.userData.shell as THREE.Group);
  // dümendeki kaptan (dış görünümde; kokpitte kamera onun gözüdür) (D-23)
  const cap = captainFigure();
  cap.position.set(x - 0.05, y, z + 0.62);
  g.add(cap);
  g.userData.captain = cap;
}

/**
 * Kokpit kabuğu (D-21): yalnızca iç kamerada görünür. Gözün üstünde tavan döşemesi, önde cam üst çerçevesi
 * ve iki ön dikme — ekranın üstü gökyüzü/çatı kesiği yerine kabin içi gibi görünür.
 */
function cockpitShell(eye: { x: number; y: number; z: number }): THREE.Group {
  const sh = new THREE.Group();
  const lining = new THREE.MeshStandardMaterial({ color: '#d9d2c3', emissive: '#a39c8e', emissiveIntensity: 0.85, roughness: 0.95, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ color: '#23292e', roughness: 0.6 });
  const top = eye.y + 0.42, front = eye.z - 1.25, back = eye.z + 0.6;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.05, back - front), lining);
  roof.position.set(eye.x, top + 0.025, (front + back) / 2);
  const header = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 0.1), trim);
  header.position.set(eye.x, top - 0.05, front);
  sh.add(roof, header);
  for (const sx of [-1, 1]) {
    const h = 1.15;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.09), trim);
    pillar.position.set(eye.x + sx * 0.42, top - h / 2, front + 0.18);
    pillar.rotation.x = -0.22;
    pillar.rotation.z = sx * 0.06;
    sh.add(pillar);
    // tavan kenar şeridi (yanlarda çerçeve hissi)
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, back - front), trim);
    rail.position.set(eye.x + sx * 0.92, top - 0.04, (front + back) / 2);
    sh.add(rail);
  }
  sh.visible = false;
  sh.userData.cockpitOnly = true;
  return sh;
}

/** Basit kaptan figürü: lacivert kazak, beyaz kaptan şapkası, ayakta; ~1,75 m. Burun −z yönünde. */
function captainFigure(): THREE.Group {
  const f = new THREE.Group();
  const navy = mat('#1d2f4f', { roughness: 0.8 }), pants = mat('#2b2f36', { roughness: 0.85 }), skin = mat('#d9a27c', { roughness: 0.7 }), white = mat('#f4f4f2', { roughness: 0.5 });
  for (const sx of [-1, 1]) {
    const leg = cyl(0.075, 0.85, pants, sx * 0.1, 0.425, 0, 8);
    f.add(leg);
    const arm = cyl(0.055, 0.6, navy, sx * 0.25, 1.12, -0.12, 8);
    arm.rotation.x = 0.75; // eller dümende
    f.add(arm);
    f.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), skin).translateX(sx * 0.22).translateY(0.92).translateZ(-0.34));
  }
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.4, 4, 10), navy);
  torso.position.set(0, 1.13, 0);
  torso.scale.z = 0.7;
  f.add(torso);
  f.add(new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), skin).translateY(1.55));
  const crown = cyl(0.13, 0.09, white, 0, 1.66, 0.01, 14);
  crown.scale.z = 1.08;
  f.add(crown);
  f.add(cyl(0.122, 0.03, mat('#111'), 0, 1.625, 0.01, 14));
  const visor = box(0.2, 0.02, 0.1, mat('#111'), 0, 1.615, -0.13);
  visor.rotation.x = 0.25;
  f.add(visor);
  f.add(box(0.06, 0.04, 0.01, mat('#d8b45a', { metalness: 0.6, roughness: 0.3 }), 0, 1.67, -0.12)); // şapka arması
  return f;
}

/** Ortak hızlı tekne gövdesi (V karina, ayna kıç, yükselen baş). */
function planingHull(g: THREE.Group, L: number, B: number, colors: HullSpec['colors'], deckColor = '#e9e5db', o: Partial<HullSpec> = {}): { y0: number; edge: THREE.Vector3[][]; h: HullSpec } {
  const h: HullSpec = { L, B, freeboard: B * 0.34, draft: B * 0.18, sheerBow: B * 0.14, sheerStern: 0, rake: L * 0.06, transom: 0.88, fullness: 0.18, colors, ...o };
  const { hull, deck, deckEdge } = buildHull(h);
  g.add(new THREE.Mesh(hull, hullMat()));
  g.add(new THREE.Mesh(deck, mat(deckColor, { roughness: 0.85 })));
  return { y0: h.freeboard, edge: deckEdge, h };
}

function outboards(g: THREE.Group, n: number, L: number, B: number, y0: number, color = '#f1f1f1'): void {
  for (let i = 0; i < n; i++) {
    const ox = n === 1 ? 0 : (i - (n - 1) / 2) * B * 0.28;
    const ob = new THREE.Group();
    ob.add(box(0.42, 0.55, 0.5, mat(color, { roughness: 0.35 }), 0, y0 + 0.12, 0));
    ob.add(box(0.14, 0.9, 0.2, mat('#2b3035'), 0, y0 - 0.55, 0.06));
    ob.position.set(ox, 0, L * 0.5 + 0.3);
    g.add(ob);
  }
}

function swimPlatform(g: THREE.Group, L: number, B: number, y: number): void {
  g.add(box(B * 0.86, 0.1, Math.max(0.6, L * 0.05), mat('#a8754a', { roughness: 0.8 }), 0, y, L * 0.5 + Math.max(0.3, L * 0.025)));
}

function bowrider(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const { y0, edge } = planingHull(g, L, B, { topside: '#fbfbfb', sheerStrake: '#1d4f91', boottop: '#1d4f91', bottom: '#30404b' });
  const cushion = mat('#efe6d2', { roughness: 0.9 });
  // açık baş oturma yeri (U)
  for (const sx of [-1, 1]) g.add(box(0.35, 0.3, L * 0.2, cushion, sx * B * 0.3, y0 + 0.12, -L * 0.25));
  g.add(windshield(B * 0.86, 0.42, y0 + 0.35, -L * 0.07, 0.75));
  // iki yan konsol: sancakta dümen
  g.add(box(0.7, 0.6, 0.6, mat('#f4f4f4'), -B * 0.26, y0 + 0.3, -L * 0.01));
  helmConsole(g, B * 0.24, y0 - 0.25, -L * 0.02, '#f4f4f4', 0.7, false);
  g.add(box(B * 0.82, 0.38, 0.55, cushion, 0, y0 + 0.15, L * 0.36));
  outboards(g, 1, L, B, y0);
  g.add(railing(edge, Math.round(ST * 0.7), ST - 1, 0.25, 0.02, chrome()));
  navLights(g, B * 0.44, y0 + 0.12, -L * 0.32, { y: y0 + 1.4, z: L * 0.42 }, { y: y0 + 1.4, z: L * 0.42 });
  return g;
}

function rib(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const { y0, edge } = planingHull(g, L, B * 0.86, { topside: '#3a4249', boottop: '#2a3036', bottom: '#2a3036' }, '#3e464d', { freeboard: B * 0.24 });
  // şişme borular
  const tube = mat('#3b3f44', { roughness: 0.7 });
  for (const side of [0, 1]) {
    const pts = edge.slice(1).map((e) => e[side]!.clone().multiplyScalar(1.08).setY(e[side]!.y + 0.12));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, B * 0.12, 10), tube));
  }
  const bowPts = [edge[ST - 2]![0]!.clone().multiplyScalar(1.08), edge[ST - 1]![0]!.clone().setX(0), edge[ST - 2]![1]!.clone().multiplyScalar(1.08)].map((p) => p.setY(p.y + 0.12));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bowPts), 10, B * 0.12, 10), tube));
  for (const sx of [-1, 1]) g.add(box(0.05, 0.12, L * 0.5, mat('#ff7a1a'), sx * B * 0.55, y0 + 0.18, 0));
  helmConsole(g, 0, y0 - 0.15, -L * 0.02, '#2f363c', 0.6);
  g.add(windshield(0.7, 0.28, y0 + 0.75, -L * 0.02 - 0.3, 0.6));
  g.add(box(0.5, 0.75, 0.45, mat('#22282d'), 0, y0 + 0.35, L * 0.12));
  outboards(g, 1, L, B, y0, '#1c1f22');
  navLights(g, B * 0.4, y0 + 0.3, -L * 0.3, { y: y0 + 1.6, z: L * 0.3 }, { y: y0 + 1.6, z: L * 0.3 });
  return g;
}

function centerConsole(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const { y0, edge } = planingHull(g, L, B, { topside: '#f7f8f8', sheerStrake: '#5aa7d6', boottop: '#2b6f9e', bottom: '#2c3a44' });
  helmConsole(g, 0, y0 - 0.2, -L * 0.02, '#f7f8f8', 0.9);
  g.add(windshield(1.0, 0.35, y0 + 0.65, -L * 0.02 - 0.32, 0.5));
  // T-top: dört boru, tente
  for (const sx of [-1, 1]) for (const dz of [-0.55, 0.85]) g.add(cyl(0.035, 2.1, chrome(), sx * 0.5, y0 + 1.25, -L * 0.02 + dz, 6));
  g.add(box(1.5, 0.08, 1.9, mat('#e9eef1'), 0, y0 + 2.32, -L * 0.02 + 0.15));
  g.add(box(0.8, 0.8, 0.5, mat('#e9e5db'), 0, y0 + 0.2, L * 0.13));
  g.add(box(0.7, 0.45, 0.5, mat('#e9e5db'), 0, y0 + 0.1, -L * 0.25));
  outboards(g, 2, L, B, y0);
  g.add(railing(edge, Math.round(ST * 0.7), ST - 1, 0.28, 0.022, chrome()));
  navLights(g, B * 0.44, y0 + 0.15, -L * 0.32, { y: y0 + 2.5, z: -L * 0.02 }, { y: y0 + 2.5, z: -L * 0.02 });
  return g;
}

function cabinCruiser(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const { y0, edge } = planingHull(g, L, B, { topside: '#fafafa', sheerStrake: '#b5202b', boottop: '#b5202b', bottom: '#2d3a44' });
  const white = mat('#fbfbfb', { roughness: 0.45 });
  const cab: [number, number][] = [[-L * 0.4, y0 + 0.05], [-L * 0.12, y0 + 0.62], [-L * 0.06, y0 + 0.62], [-L * 0.06, y0 - 0.05], [-L * 0.4, y0 - 0.05]];
  g.add(profileBlock(B * 0.72, cab, white));
  windowBand(g, B * 0.72, [[-L * 0.28, y0 + 0.28], [-L * 0.15, y0 + 0.5], [-L * 0.1, y0 + 0.5], [-L * 0.1, y0 + 0.32]]);
  g.add(windshield(B * 0.85, 0.5, y0 + 0.62, -L * 0.06, 0.6));
  helmConsole(g, B * 0.22, y0 - 0.2, L * 0.03, '#f4f4f4', 0.75, false);
  g.add(box(B * 0.8, 0.4, 0.6, mat('#e7dcc6'), 0, y0 + 0.1, L * 0.36));
  swimPlatform(g, L, B, 0.3);
  g.add(railing(edge, Math.round(ST * 0.62), ST - 1, 0.3, 0.022, chrome()));
  navLights(g, B * 0.44, y0 + 0.2, -L * 0.3, { y: y0 + 1.9, z: L * 0.1 }, { y: y0 + 1.0, z: L * 0.48 });
  return g;
}

function pilotBoat(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const { y0 } = planingHull(g, L, B, { topside: '#ee7623', sheerStrake: '#ee7623', boottop: '#1b1b1b', bottom: '#1b1b1b' }, '#5c6368', { fullness: 0.3, freeboard: B * 0.36 });
  // usturmaça (siyah yastık) küpeşte boyunca
  for (const sx of [-1, 1]) g.add(box(0.22, 0.3, L * 0.78, mat('#151515', { roughness: 0.9 }), sx * B * 0.5, y0 - 0.1, L * 0.02));
  const wh: [number, number][] = [[-L * 0.12, y0], [-L * 0.08, y0 + 2.1], [L * 0.2, y0 + 2.1], [L * 0.22, y0]];
  g.add(profileBlock(B * 0.7, wh, mat('#f4f4f2', { roughness: 0.4 })));
  windowBand(g, B * 0.7, [[-L * 0.1, y0 + 1.2], [-L * 0.085, y0 + 1.95], [L * 0.19, y0 + 1.95], [L * 0.2, y0 + 1.2]]);
  helmConsole(g, 0, y0 - 0.1, -L * 0.04, '#5c6368', 1.1);
  g.add(cyl(0.06, 2.0, mat('#d9dde0'), 0, y0 + 3.1, L * 0.2, 6));
  const radar = box(1.2, 0.08, 0.2, mat('#2d3338'), 0, y0 + 3.5, L * 0.2);
  g.add(radar);
  g.userData.radar = radar;
  navLights(g, B * 0.47, y0 + 1.6, -L * 0.04, { y: y0 + 4.0, z: L * 0.2 }, { y: y0 + 0.6, z: L * 0.49 });
  return g;
}

function sportCruiser(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const { y0, edge } = planingHull(g, L, B, { topside: '#f8f8f8', sheerStrake: '#2e3338', boottop: '#2e3338', bottom: '#2c3a44' }, '#b98b5e');
  const white = mat('#fafafa', { roughness: 0.4 });
  // uzun, eğik üst yapı + hardtop
  const sup: [number, number][] = [[-L * 0.3, y0 + 0.1], [-L * 0.08, y0 + 1.6], [L * 0.2, y0 + 1.65], [L * 0.22, y0 + 1.4], [L * 0.22, y0 - 0.05], [-L * 0.3, y0 - 0.05]];
  g.add(profileBlock(B * 0.78, sup, white));
  windowBand(g, B * 0.78, [[-L * 0.22, y0 + 0.45], [-L * 0.08, y0 + 1.5], [L * 0.2, y0 + 1.55], [L * 0.2, y0 + 0.6]]);
  for (const sx of [-1, 1]) g.add(box(0.05, 0.16, L * 0.45, glassMat(), sx * B * 0.5, y0 - 0.3, -L * 0.02));
  helmConsole(g, B * 0.2, y0 - 0.4, -L * 0.04, '#f4f4f4', 0.8, false, 1.85);
  swimPlatform(g, L, B, 0.32);
  g.add(railing(edge, Math.round(ST * 0.66), ST - 1, 0.3, 0.022, chrome()));
  navLights(g, B * 0.45, y0 + 0.2, -L * 0.33, { y: y0 + 1.5, z: L * 0.12 }, { y: y0 + 0.9, z: L * 0.49 });
  return g;
}

function patrolBoat(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const grey = '#7c8a94';
  const { y0, edge } = planingHull(g, L, B, { topside: grey, sheerStrake: '#e8702a', boottop: '#262c31', bottom: '#262c31' }, '#4e575e', { fullness: 0.25 });
  for (const sx of [-1, 1]) g.add(box(0.06, 0.25, L * 0.5, mat('#e8702a'), sx * B * 0.5, y0 * 0.6, -L * 0.1));
  const wh: [number, number][] = [[-L * 0.14, y0], [-L * 0.08, y0 + 2.2], [L * 0.16, y0 + 2.2], [L * 0.18, y0]];
  g.add(profileBlock(B * 0.74, wh, mat('#cdd3d7', { roughness: 0.5 })));
  windowBand(g, B * 0.74, [[-L * 0.12, y0 + 1.3], [-L * 0.085, y0 + 2.05], [L * 0.15, y0 + 2.05], [L * 0.16, y0 + 1.3]]);
  helmConsole(g, 0, y0 - 0.1, -L * 0.06, '#4e575e', 1.1);
  // direk, ışık çubuğu (mavi tepe lambası)
  g.add(cyl(0.07, 2.4, mat('#d9dde0'), 0, y0 + 3.3, L * 0.2, 6));
  g.add(box(1.3, 0.1, 0.25, mat('#2d3338'), 0, y0 + 3.6, L * 0.2));
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: 0x3a7bff }));
  beacon.position.set(0, y0 + 4.55, L * 0.2);
  const bs = glowSprite(0x3a7bff, 3);
  bs.position.copy(beacon.position);
  bs.userData.flash = 8;
  g.add(beacon, bs);
  g.add(railing(edge, Math.round(ST * 0.55), ST - 1, 0.45, 0.03, mat('#c8d0d6')));
  navLights(g, B * 0.47, y0 + 1.7, -L * 0.06, { y: y0 + 4.2, z: L * 0.2 }, { y: y0 + 0.6, z: L * 0.49 });
  return g;
}

function flybridge(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const { y0, edge } = planingHull(g, L, B, { topside: '#fbfbfb', sheerStrake: '#0f2a4a', boottop: '#0f2a4a', bottom: '#2a3843' }, '#b98b5e', { freeboard: B * 0.38 });
  const white = mat('#fbfbfb', { roughness: 0.4 });
  const salon: [number, number][] = [[-L * 0.28, y0], [-L * 0.16, y0 + 1.9], [L * 0.22, y0 + 1.95], [L * 0.24, y0]];
  g.add(profileBlock(B * 0.84, salon, white));
  windowBand(g, B * 0.84, [[-L * 0.24, y0 + 0.75], [-L * 0.17, y0 + 1.6], [L * 0.2, y0 + 1.62], [L * 0.21, y0 + 0.8]]);
  // flybridge güvertesi ve üst dümen
  const fb = y0 + 2.0;
  g.add(profileBlock(B * 0.8, [[-L * 0.14, fb], [-L * 0.12, fb + 0.35], [L * 0.24, fb + 0.35], [L * 0.24, fb]], white));
  helmConsole(g, B * 0.12, fb + 0.3, -L * 0.07, '#f4f4f4', 0.9, false);
  g.add(windshield(B * 0.6, 0.3, fb + 0.6, -L * 0.13, 0.7));
  for (const sx of [-1, 1]) for (const dz of [-0.05, 0.2]) g.add(cyl(0.035, 2.2, chrome(), sx * B * 0.36, fb + 1.45, L * dz, 6));
  g.add(box(B * 0.78, 0.07, L * 0.3, mat('#1d3f63'), 0, fb + 2.55, L * 0.08));
  swimPlatform(g, L, B, 0.4);
  g.add(railing(edge, Math.round(ST * 0.45), ST - 1, 0.65, 0.025, chrome()));
  navLights(g, B * 0.46, y0 + 1.0, -L * 0.2, { y: fb + 3.0, z: L * 0.12 }, { y: y0 + 0.8, z: L * 0.49 });
  return g;
}

function trawlerYacht(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const { y0, edge } = planingHull(g, L, B, { topside: '#21493b', sheerStrake: '#f4f1e8', boottop: '#f4f1e8', bottom: '#7a2421' }, '#a8754a', { fullness: 0.55, freeboard: B * 0.42, sheerBow: B * 0.2, draft: B * 0.3, rake: L * 0.03, transom: 0.8 });
  const cream = mat('#f4f1e8', { roughness: 0.5 });
  g.add(profileBlock(B * 0.82, [[-L * 0.2, y0], [-L * 0.2, y0 + 2.0], [L * 0.3, y0 + 2.0], [L * 0.3, y0]], cream));
  windowBand(g, B * 0.82, [[-L * 0.18, y0 + 1.0], [-L * 0.18, y0 + 1.7], [L * 0.28, y0 + 1.7], [L * 0.28, y0 + 1.0]]);
  // dik camlı dümen evi
  const ph = y0 + 2.0;
  g.add(profileBlock(B * 0.66, [[-L * 0.17, ph], [-L * 0.15, ph + 1.9], [L * 0.06, ph + 1.9], [L * 0.06, ph]], cream));
  windowBand(g, B * 0.66, [[-L * 0.165, ph + 0.9], [-L * 0.151, ph + 1.82], [L * 0.05, ph + 1.82], [L * 0.05, ph + 0.9]]);
  helmConsole(g, 0, ph - 0.2, -L * 0.1, '#7a5638', 1.0);
  g.add(cyl(0.08, 3.4, mat('#d9dde0'), 0, ph + 3.5, L * 0.1, 6));
  const boom = cyl(0.05, L * 0.25, mat('#d9dde0'), 0, ph + 2.3, L * 0.22, 6);
  boom.rotation.x = Math.PI / 2 - 0.3;
  g.add(boom);
  g.add(railing(edge, 2, ST - 1, 0.7, 0.03, mat('#a8754a', { roughness: 0.8 })));
  navLights(g, B * 0.47, ph + 0.4, -L * 0.14, { y: ph + 5.0, z: L * 0.1 }, { y: y0 + 0.8, z: L * 0.49 });
  return g;
}

function superyacht(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const { y0, edge } = planingHull(g, L, B, { topside: '#fdfdfd', sheerStrake: '#fdfdfd', boottop: '#1a2733', bottom: '#2a3843' }, '#b98b5e', { freeboard: B * 0.4, fullness: 0.32 });
  const white = mat('#fdfdfd', { roughness: 0.35 });
  for (const sx of [-1, 1]) g.add(box(0.05, 0.45, L * 0.55, glassMat(), sx * B * 0.49, y0 * 0.6, -L * 0.02));
  const decks: { f: number; a: number; h: number; w: number }[] = [
    { f: -0.3, a: 0.34, h: 2.2, w: 0.9 },
    { f: -0.18, a: 0.22, h: 2.0, w: 0.82 },
    { f: -0.06, a: 0.1, h: 1.6, w: 0.64 },
  ];
  let y = y0;
  for (const d of decks) {
    g.add(profileBlock(B * d.w, [[L * d.f, y], [L * (d.f + 0.06), y + d.h], [L * d.a, y + d.h], [L * (d.a + 0.02), y]], white));
    windowBand(g, B * d.w, [[L * (d.f + 0.02), y + d.h * 0.35], [L * (d.f + 0.055), y + d.h * 0.85], [L * (d.a - 0.01), y + d.h * 0.85], [L * d.a, y + d.h * 0.35]]);
    y += d.h;
  }
  // açık köprü: en üst katın çatısında (kokpit kamerası cam bantlarının üstünden bakar)
  helmConsole(g, 0, y, L * -0.035, '#20262b', 1.1);
  g.add(windshield(B * 0.5, 0.35, y + 0.95, L * -0.035 - 0.3, 0.6));
  // radar kemeri
  const arch = new THREE.Mesh(new THREE.TorusGeometry(B * 0.28, 0.12, 8, 20, Math.PI), white);
  arch.position.set(0, y, L * 0.1);
  g.add(arch);
  const radar = box(1.8, 0.1, 0.3, mat('#2d3338'), 0, y + B * 0.3, L * 0.1);
  g.add(radar);
  g.userData.radar = radar;
  swimPlatform(g, L, B, 0.45);
  g.add(railing(edge, Math.round(ST * 0.5), ST - 1, 0.8, 0.03, chrome()));
  navLights(g, B * 0.48, y0 + 2.6, -L * 0.15, { y: y + B * 0.42, z: L * 0.1 }, { y: y0 + 0.9, z: L * 0.49 });
  return g;
}

/** Trafik yelkenlisi: direk, ana yelken ve flok (motorsuz seyir; Kural 18). */
function sailboat(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const h: HullSpec = { L, B, freeboard: B * 0.3, draft: B * 0.25, sheerBow: B * 0.1, sheerStern: B * 0.02, rake: L * 0.06, transom: 0.6, fullness: 0.35, colors: { topside: '#f7f7f5', sheerStrake: '#1d3f63', boottop: '#1d3f63', bottom: '#8c2a2a' } };
  const { hull, deck } = buildHull(h);
  g.add(new THREE.Mesh(hull, hullMat()), new THREE.Mesh(deck, mat('#c9a477', { roughness: 0.85 })));
  const y0 = h.freeboard;
  g.add(profileBlock(B * 0.5, [[-L * 0.12, y0], [-L * 0.05, y0 + 0.45], [L * 0.12, y0 + 0.45], [L * 0.14, y0]], mat('#f7f7f5')));
  const mastH = L * 1.25;
  g.add(cyl(0.07, mastH, mat('#d9dde0'), 0, y0 + mastH / 2, -L * 0.08, 6));
  const sailMat = new THREE.MeshStandardMaterial({ color: '#fbfaf4', roughness: 0.8, side: THREE.DoubleSide });
  const tri = (pts: [number, number][]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(([z, y]) => [0, y, z]), 3));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, sailMat);
  };
  const main = tri([[-L * 0.08, y0 + 1.0], [-L * 0.08, y0 + mastH * 0.96], [L * 0.32, y0 + 1.1]]);
  const jib = tri([[-L * 0.45, y0 + 0.4], [-L * 0.09, y0 + mastH * 0.82], [-L * 0.12, y0 + 0.8]]);
  main.rotation.y = 0.25;
  jib.rotation.y = 0.18;
  g.add(main, jib);
  const boom = cyl(0.05, L * 0.4, mat('#d9dde0'), 0, y0 + 1.05, L * 0.12, 6);
  boom.rotation.x = Math.PI / 2;
  boom.rotation.z = 0.25;
  g.add(boom);
  navLights(g, B * 0.44, y0 + 0.15, -L * 0.36, undefined, { y: y0 + 0.5, z: L * 0.5 }, { y: y0 + mastH, z: -L * 0.08 });
  return g;
}

export function buildShipModel(cfg: ShipConfig): THREE.Group {
  const L = cfg.dimensions.length;
  const B = cfg.dimensions.beam;
  const build = {
    motorboat, fishing, ferry, cargo, container, tanker, sailboat,
    bowrider, rib, center_console: centerConsole, cabin_cruiser: cabinCruiser, pilot_boat: pilotBoat,
    sport_cruiser: sportCruiser, patrol_boat: patrolBoat, flybridge, trawler_yacht: trawlerYacht, superyacht,
  }[cfg.id] ?? ferry;
  const g = build(L, B);
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !(o.userData.glow)) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.rotation.order = 'YXZ';
  return g;
}
