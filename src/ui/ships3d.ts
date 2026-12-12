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

function navLights(g: THREE.Group, x: number, y: number, z: number, mast?: { y: number; z: number }): void {
  const lamp = (c: number, px: number, py: number, pz: number, r: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color: c })); m.position.set(px, py, pz); g.add(m); };
  const r = Math.max(0.1, x * 0.05);
  lamp(0xff3344, -x, y, z, r);
  lamp(0x33ff88, x, y, z, r);
  if (mast) lamp(0xfff6d8, 0, mast.y, mast.z, r * 1.2);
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
  navLights(g, B * 0.42, y0 + 0.08, -L * 0.25);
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
  navLights(g, B * 0.47, y0 + B * 0.46 + B * 0.05, L * 0.09, { y: y0 + B * 1.72, z: -L * 0.12 });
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
  navLights(g, B * 0.53, y - B * 0.1, -L * 0.1, { y: y + B * 0.36, z: -L * 0.04 });
  return g;
}

export function buildShipModel(cfg: ShipConfig): THREE.Group {
  const L = cfg.dimensions.length;
  const B = cfg.dimensions.beam;
  const g = cfg.id === 'fishing' ? fishing(L, B) : cfg.id === 'motorboat' ? motorboat(L, B) : ferry(L, B);
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.rotation.order = 'YXZ';
  return g;
}
