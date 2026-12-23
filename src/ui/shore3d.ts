import * as THREE from 'three';
import { heightAt, type HeightField } from '../world/terrain';

/**
 * Kıyı ayrıntıları (D-98): sahil evleri, küçük ahşap iskeleler ve bağlı kayıklar, su çizgisinde kayalar.
 * Yalnız görüntüdür. İskele ve kayıklar oyuncunun zaten karaya oturacağı sığlıktan (JETTY_MAX_DEPTH) öteye uzanmaz;
 * böylece ekranda görülen hiçbir şeyin "içinden geçilmez". Yerleşim bölüm tohumuyla sabittir.
 */
export const JETTY_MAX_DEPTH = 0.6;
const MAX_HOUSES = 46;

export interface ShorePlan {
  houses: { x: number; z: number; y: number; rot: number; w: number; d: number; h: number; tint: number }[];
  jetties: { x: number; z: number; rot: number; len: number }[];
  boats: { x: number; z: number; rot: number; tint: number }[];
  rocks: { x: number; z: number; y: number; size: number; rot: number; pick: number }[];
}

export function planShore(f: HeightField, seed: number): ShorePlan {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out: ShorePlan = { houses: [], jetties: [], boats: [], rocks: [] };
  const W = (f.cols - 1) * f.cell, H = (f.rows - 1) * f.cell;
  const at = (x: number, z: number) => heightAt(f, x, z);
  const inside = (x: number, z: number) => x > f.originX + 5 && z > f.originZ + 5 && x < f.originX + W - 5 && z < f.originZ + H - 5;
  /** Kıyı noktası: kara tarafı ve suya doğru birim yön. */
  const shorePoint = (): { x: number; z: number; dx: number; dz: number } | null => {
    for (let k = 0; k < 400; k++) {
      const x = f.originX + rnd() * W, z = f.originZ + rnd() * H;
      const h = at(x, z);
      if (h < 0.1 || h > 1.1) continue;
      const e = 4, gx = at(x + e, z) - at(x - e, z), gz = at(x, z + e) - at(x, z - e), g = Math.hypot(gx, gz);
      if (g < 0.15) continue;
      const dx = -gx / g, dz = -gz / g;
      if (at(x + dx * 14, z + dz * 14) < -0.5 && at(x - dx * 14, z - dz * 14) > 0.8) return { x, z, dx, dz };
    }
    return null;
  };

  const villages = Math.min(9, Math.max(2, Math.round((W * H) / 60000)));
  for (let v = 0; v < villages; v++) {
    const p = shorePoint();
    if (!p) break;
    const n = 3 + Math.floor(rnd() * 4), tx = -p.dz, tz = p.dx;
    for (let i = 0; i < n * 3 && out.houses.length < MAX_HOUSES; i++) {
      const along = (rnd() - 0.5) * 70, back = 13 + rnd() * 26;
      const x = p.x + tx * along - p.dx * back, z = p.z + tz * along - p.dz * back;
      if (!inside(x, z)) continue;
      const y = at(x, z);
      const lo = Math.min(at(x - 4, z - 4), at(x + 4, z - 4), at(x - 4, z + 4), at(x + 4, z + 4)), hi = Math.max(at(x - 4, z - 4), at(x + 4, z - 4), at(x - 4, z + 4), at(x + 4, z + 4));
      if (lo < 1.1 || hi - lo > 2.2 || y > 14) continue;
      if (out.houses.some((o) => Math.hypot(o.x - x, o.z - z) < 12)) continue;
      out.houses.push({ x, z, y: lo - 0.3, rot: Math.atan2(p.dx, p.dz) + (rnd() - 0.5) * 0.5, w: 6 + rnd() * 4, d: 5 + rnd() * 2, h: rnd() < 0.35 ? 5.6 : 3.4, tint: rnd() });
    }
    // köyün iskelesi: su çizgisinden, tekneyi yüzdürmeyecek sığlığa kadar
    let len = 0;
    while (len < 16 && at(p.x + p.dx * (len + 1), p.z + p.dz * (len + 1)) > -JETTY_MAX_DEPTH) len++;
    if (len >= 4) {
      out.jetties.push({ x: p.x, z: p.z, rot: Math.atan2(p.dx, p.dz), len });
      const bx = p.x + p.dx * (len - 1.5) + tx * 1.9, bz = p.z + p.dz * (len - 1.5) + tz * 1.9, bh = at(bx, bz);
      if (bh < -0.12 && bh > -JETTY_MAX_DEPTH) out.boats.push({ x: bx, z: bz, rot: Math.atan2(p.dx, p.dz) + (rnd() - 0.5) * 0.2, tint: rnd() });
    }
  }
  const wanted = Math.min(260, Math.round((W + H) / 5));
  for (let k = 0; k < wanted * 40 && out.rocks.length < wanted; k++) {
    const x = f.originX + rnd() * W, z = f.originZ + rnd() * H, h = at(x, z);
    if (h < -0.25 || h > 0.9) continue;
    // kayalar öbek öbek: her tohumun çevresine 2-4 tane
    const m = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < m; i++) {
      const rx = x + (rnd() - 0.5) * 5, rz = z + (rnd() - 0.5) * 5, ry = at(rx, rz);
      if (ry < -0.3 || ry > 1.2 || out.jetties.some((j) => Math.hypot(j.x - rx, j.z - rz) < 7)) continue;
      out.rocks.push({ x: rx, z: rz, y: ry, size: 0.5 + rnd() * rnd() * 1.9, rot: rnd() * Math.PI * 2, pick: rnd() });
    }
  }
  return out;
}

const WALLS = ['#f3eee2', '#efe3c8', '#e9d3bd', '#dfe6e6', '#f2dcc4', '#e4c9b0'];
const ROOFS = ['#a8472f', '#b5573a', '#8f3f2c', '#9c5a3c'];
const BOATS = ['#2f6f9e', '#c8452f', '#e9e4d6', '#3f8a63'];

export interface ShoreView { objects: THREE.Object3D[]; windows: THREE.MeshStandardMaterial }

export function buildShore(p: ShorePlan): ShoreView {
  const objects: THREE.Object3D[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, shadow = true) => {
    const im = new THREE.InstancedMesh(geo, mat, n);
    im.castShadow = shadow;
    im.receiveShadow = true;
    objects.push(im);
    return im;
  };
  const windows = new THREE.MeshStandardMaterial({ color: '#3d5563', roughness: 0.25, emissive: '#ffc76b', emissiveIntensity: 0 });
  if (p.houses.length) {
    const n = p.houses.length;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    // beşik çatı: üçgen kesitli prizma, saçaklı
    const tri = new THREE.Shape([new THREE.Vector2(-0.58, 0), new THREE.Vector2(0.58, 0), new THREE.Vector2(0, 0.5)]);
    const roofG = new THREE.ExtrudeGeometry(tri, { depth: 1.12, bevelEnabled: false }).translate(0, 0, -0.56).rotateY(Math.PI / 2);
    const walls = inst(box, new THREE.MeshStandardMaterial({ roughness: 0.9 }), n);
    const roofs = inst(roofG, new THREE.MeshStandardMaterial({ roughness: 0.85 }), n);
    const doors = inst(new THREE.BoxGeometry(1, 2.1, 0.12).translate(0, 1.05, 0), new THREE.MeshStandardMaterial({ color: '#5d4630', roughness: 0.8 }), n, false);
    const chim = inst(new THREE.BoxGeometry(0.7, 1.8, 0.7).translate(0, 0.9, 0), new THREE.MeshStandardMaterial({ color: '#b9a48c', roughness: 0.9 }), n);
    const win: THREE.Matrix4[] = [];
    p.houses.forEach((h, i) => {
      q.setFromAxisAngle(up, h.rot);
      const base = new THREE.Matrix4().compose(v.set(h.x, h.y, h.z), q, sc.set(1, 1, 1));
      const wallH = h.h + 0.6;
      walls.setMatrixAt(i, m.copy(base).scale(sc.set(h.w, wallH, h.d)));
      walls.setColorAt(i, c.set(WALLS[Math.floor(h.tint * WALLS.length)]!));
      roofs.setMatrixAt(i, m.copy(base).multiply(new THREE.Matrix4().makeTranslation(0, wallH, 0)).scale(sc.set(h.w, h.d * 0.85, h.d)));
      roofs.setColorAt(i, c.set(ROOFS[Math.floor(h.tint * 97) % ROOFS.length]!));
      doors.setMatrixAt(i, m.copy(base).multiply(new THREE.Matrix4().makeTranslation(h.w * 0.1, 0.5, h.d / 2)));
      chim.setMatrixAt(i, m.copy(base).multiply(new THREE.Matrix4().makeTranslation(h.w * 0.28, wallH + h.d * 0.15, h.d * 0.1)));
      for (let fl = 0; fl < (h.h > 5 ? 2 : 1); fl++) {
        for (const side of [-0.32, 0.36]) win.push(base.clone().multiply(new THREE.Matrix4().makeTranslation(h.w * side, 1.9 + fl * 2.5, h.d / 2)));
        win.push(base.clone().multiply(new THREE.Matrix4().makeTranslation(h.w / 2, 1.9 + fl * 2.5, 0)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)));
        win.push(base.clone().multiply(new THREE.Matrix4().makeTranslation(-h.w / 2, 1.9 + fl * 2.5, 0)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)));
      }
    });
    const wm = inst(new THREE.BoxGeometry(1.1, 1.2, 0.14), windows, win.length, false);
    win.forEach((w, i) => wm.setMatrixAt(i, w));
  }
  if (p.jetties.length) {
    const wood = new THREE.MeshStandardMaterial({ color: '#8a6a45', roughness: 0.9 });
    const deck = inst(new THREE.BoxGeometry(1.7, 0.14, 1).translate(0, 0, 0.5), wood, p.jetties.length);
    const posts: THREE.Matrix4[] = [];
    p.jetties.forEach((j, i) => {
      q.setFromAxisAngle(up, j.rot);
      const base = new THREE.Matrix4().compose(v.set(j.x, 0.75, j.z), q, sc.set(1, 1, 1));
      deck.setMatrixAt(i, m.copy(base).multiply(new THREE.Matrix4().makeTranslation(0, 0, -3)).scale(sc.set(1, 1, j.len + 3)));
      for (let d = 0.5; d <= j.len; d += 2.4) for (const sx of [-0.8, 0.8]) posts.push(base.clone().multiply(new THREE.Matrix4().makeTranslation(sx, -0.5, d)));
    });
    const pm = inst(new THREE.CylinderGeometry(0.1, 0.12, 2.2, 6), wood, posts.length, false);
    posts.forEach((x, i) => pm.setMatrixAt(i, x));
  }
  if (p.boats.length) {
    // kayık: kıçı küt, başı sivri tekne; içi koyu
    const hull = new THREE.Shape([new THREE.Vector2(-0.6, -1.7), new THREE.Vector2(0.6, -1.7), new THREE.Vector2(0.78, 0.2), new THREE.Vector2(0.45, 1.3), new THREE.Vector2(0, 1.9), new THREE.Vector2(-0.45, 1.3), new THREE.Vector2(-0.78, 0.2)]);
    const g = new THREE.ExtrudeGeometry(hull, { depth: 0.5, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0.42, 0);
    const boats = inst(g, new THREE.MeshStandardMaterial({ roughness: 0.6 }), p.boats.length);
    const inner = inst(new THREE.ShapeGeometry(hull).scale(0.8, 0.86, 1).rotateX(Math.PI / 2).translate(0, 0.43, 0), new THREE.MeshStandardMaterial({ color: '#5a4430', roughness: 0.9, side: THREE.DoubleSide }), p.boats.length, false);
    p.boats.forEach((b, i) => {
      q.setFromAxisAngle(up, b.rot);
      m.compose(v.set(b.x, 0, b.z), q, sc.set(1, 1, 1));
      boats.setMatrixAt(i, m);
      inner.setMatrixAt(i, m);
      boats.setColorAt(i, c.set(BOATS[Math.floor(b.tint * BOATS.length)]!));
    });
  }
  return { objects, windows };
}
