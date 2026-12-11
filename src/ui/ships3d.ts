import * as THREE from 'three';
import type { ShipConfig } from '../data/types';

/**
 * Üç gemi tipinin 3D modelleri (şartname §16: üstten/eğik görünüşte baş net seçilebilir, ölçek tutarlı).
 * Modeller gerçek boyutta (metre) üretilir; burun −z yönünde (heading 0 = kuzey).
 */

const mat = (color: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });

/** Üstten gövde formu: sivri baş, dolgun kıç. fullness 0..1 (feribot daha dolgun). */
function hullShape(L: number, B: number, fullness: number): THREE.Shape {
  const h = L / 2, w = B / 2;
  const s = new THREE.Shape();
  const shoulder = h * (0.15 + 0.35 * fullness);
  s.moveTo(0, h);
  s.bezierCurveTo(w * 0.85, h * 0.62, w, shoulder, w, shoulder - h * 0.2);
  s.lineTo(w * (0.92 + 0.06 * fullness), -h);
  s.lineTo(-w * (0.92 + 0.06 * fullness), -h);
  s.lineTo(-w, shoulder - h * 0.2);
  s.bezierCurveTo(-w, shoulder, -w * 0.85, h * 0.62, 0, h);
  return s;
}

/** Şekli yatay düzleme koy (shape y → −z), yüksekliği y ekseninde. */
function extrudeFlat(shape: THREE.Shape, depth: number, bevel = 0): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 16 });
  g.rotateX(-Math.PI / 2);
  return g;
}

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  return b;
}

function navLights(g: THREE.Group, L: number, B: number, y: number): void {
  const red = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.12, B * 0.03), 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3344 }));
  const green = red.clone();
  green.material = new THREE.MeshBasicMaterial({ color: 0x33ff88 });
  red.position.set(-B * 0.44, y, -L * 0.18);
  green.position.set(B * 0.44, y, -L * 0.18);
  g.add(red, green);
}

function motorboat(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const hullG = extrudeFlat(hullShape(L, B, 0.1), B * 0.36, B * 0.08);
  const hull = new THREE.Mesh(hullG, mat('#f7f8fa', { roughness: 0.35 }));
  hull.position.y = -B * 0.12;
  const stripe = new THREE.Mesh(hullG.clone().scale(1.02, 0.18, 1.02), mat('#14324a'));
  stripe.position.y = -B * 0.02;
  const deck = new THREE.Mesh(new THREE.ShapeGeometry(hullShape(L * 0.86, B * 0.8, 0.1), 12).rotateX(-Math.PI / 2), mat('#b89a6e', { roughness: 0.85 }));
  deck.position.y = B * 0.33;
  g.add(hull, stripe, deck);
  g.add(box(B * 0.52, B * 0.36, L * 0.15, mat('#e8ecef'), 0, B * 0.52, -L * 0.03));
  const glass = box(B * 0.54, B * 0.18, 0.08, mat('#223a48', { roughness: 0.1, metalness: 0.3 }), 0, B * 0.75, -L * 0.1);
  glass.rotation.x = -0.5;
  g.add(glass);
  g.add(box(B * 0.66, 0.08, L * 0.23, mat('#dfe4e6'), 0, B * 0.98, L * 0.08));
  g.add(box(B * 0.24, B * 0.38, B * 0.24, mat('#2b2f33'), 0, B * 0.3, L * 0.51));
  navLights(g, L, B, B * 0.42);
  return g;
}

function fishing(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const hullG = extrudeFlat(hullShape(L, B, 0.35), B * 0.42, B * 0.05);
  const hull = new THREE.Mesh(hullG, mat('#1f4f7a', { roughness: 0.55 }));
  hull.position.y = -B * 0.18;
  const sheer = new THREE.Mesh(hullG.clone().scale(1.015, 0.12, 1.015), mat('#f2efe6'));
  sheer.position.y = B * 0.2;
  const bottom = new THREE.Mesh(hullG.clone().scale(1.01, 0.25, 1.01), mat('#9b2c2c'));
  bottom.position.y = -B * 0.2;
  const deck = new THREE.Mesh(new THREE.ShapeGeometry(hullShape(L * 0.9, B * 0.86, 0.35), 12).rotateX(-Math.PI / 2), mat('#9c7a52', { roughness: 0.9 }));
  deck.position.y = B * 0.26;
  g.add(hull, sheer, bottom, deck);
  // kaptan köşkü (kıça yakın)
  g.add(box(B * 0.62, B * 0.5, L * 0.2, mat('#f4f1ea'), 0, B * 0.52, L * 0.18));
  g.add(box(B * 0.66, B * 0.06, L * 0.22, mat('#c0392b'), 0, B * 0.8, L * 0.18));
  g.add(box(B * 0.6, B * 0.14, 0.06, mat('#1d2f3a', { roughness: 0.15 }), 0, B * 0.62, L * 0.18 - L * 0.1 - 0.02));
  // direk ve bumba (başta)
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, B * 1.6), mat('#d9d4c7'));
  mast.position.set(0, B * 1.05, -L * 0.15);
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, L * 0.32), mat('#d9d4c7'));
  boom.rotation.x = Math.PI / 2 - 0.35;
  boom.position.set(0, B * 0.75, -L * 0.02);
  g.add(mast, boom);
  // ağ makarası ve şamandıralar (kıç)
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.16, B * 0.16, B * 0.55, 14), mat('#3a6b3a'));
  drum.rotation.z = Math.PI / 2;
  drum.position.set(0, B * 0.42, L * 0.38);
  g.add(drum);
  for (const sx of [-0.3, 0, 0.3]) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(B * 0.07, 8, 6), mat('#ff7a1a'));
    f.position.set(B * sx, B * 0.33, L * 0.44);
    g.add(f);
  }
  navLights(g, L, B, B * 0.48);
  return g;
}

function ferry(L: number, B: number): THREE.Group {
  const g = new THREE.Group();
  const hullG = extrudeFlat(hullShape(L, B, 0.85), B * 0.42, B * 0.03);
  const hull = new THREE.Mesh(hullG, mat('#f5f6f7', { roughness: 0.4 }));
  hull.position.y = -B * 0.2;
  const band = new THREE.Mesh(hullG.clone().scale(1.008, 0.35, 1.008), mat('#163a66'));
  band.position.y = -B * 0.2;
  const deck = new THREE.Mesh(new THREE.ShapeGeometry(hullShape(L * 0.96, B * 0.94, 0.85), 16).rotateX(-Math.PI / 2), mat('#7d8a93', { roughness: 0.9 }));
  deck.position.y = B * 0.22;
  g.add(hull, band, deck);
  // araç güvertesi şeritleri (başta açık alan)
  for (const sx of [-0.22, 0, 0.22]) g.add(box(0.25, 0.03, L * 0.22, mat('#f0e6a0'), B * sx, B * 0.225, -L * 0.28));
  // üst yapı: iki kat + köprüüstü
  const white = mat('#fbfbfb', { roughness: 0.45 });
  g.add(box(B * 0.9, B * 0.22, L * 0.52, white, 0, B * 0.34, L * 0.08));
  g.add(box(B * 0.82, B * 0.2, L * 0.42, white, 0, B * 0.55, L * 0.1));
  const win = mat('#1b2a36', { roughness: 0.1, metalness: 0.4 });
  for (const y of [0.37, 0.57]) for (const sx of [-1, 1]) g.add(box(0.06, B * 0.06, L * (y < 0.5 ? 0.48 : 0.38), win, sx * B * (y < 0.5 ? 0.451 : 0.411), B * y, L * 0.09));
  g.add(box(B * 0.98, B * 0.12, L * 0.09, white, 0, B * 0.71, -L * 0.1));
  g.add(box(B * 0.96, B * 0.06, 0.08, win, 0, B * 0.72, -L * 0.1 - L * 0.045 - 0.02));
  // baca
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.09, B * 0.11, B * 0.36, 16), mat('#163a66'));
  funnel.position.set(0, B * 0.82, L * 0.24);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.1, B * 0.1, B * 0.06, 16), mat('#f2c14e'));
  ring.position.set(0, B * 0.86, L * 0.24);
  g.add(funnel, ring);
  // can filikaları
  for (const sx of [-1, 1]) for (const z of [0, 0.14]) {
    const lb = new THREE.Mesh(new THREE.CapsuleGeometry(B * 0.045, L * 0.05, 4, 8), mat('#ff6a00'));
    lb.rotation.x = Math.PI / 2;
    lb.position.set(sx * B * 0.43, B * 0.67, L * (0.02 + z));
    g.add(lb);
  }
  navLights(g, L, B, B * 0.76);
  return g;
}

export function buildShipModel(cfg: ShipConfig): THREE.Group {
  const L = cfg.dimensions.length;
  const B = cfg.dimensions.beam;
  const g = cfg.id === 'ferry' || cfg.id === 'cargo' || cfg.id === 'container' || cfg.id === 'tanker' ? ferry(L, B) : cfg.id === 'fishing' ? fishing(L, B) : motorboat(L, B);
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.rotation.order = 'YXZ';
  return g;
}
