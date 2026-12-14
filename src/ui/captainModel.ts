import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Dümendeki kaptan (D-40): Quaternius "Universal Base Characters" + "Modular Character Outfits – Fantasy"
 * (CC0 1.0, quaternius.com; Catch & Capital'da kullanılan aynı parçalar). Baş, kıyafet, saç ve bıyık ayrı GLB;
 * C&C'deki gibi kıyafet ve saç başın iskeletine bağlanır, renkler boyanır, kaptan şapkası başa takılır.
 * Kollar iki kemikli ters kinematikle dümen simidinin çemberine uzanır.
 * Modeller yüklenene kadar (ve testlerde) basit çizim kaptan görünür; yüklenince yerini alır.
 */

const BASE = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
const FILES = { head: 'head', outfit: 'outfit', hair: 'hair', moustache: 'moustache' } as const;
type Part = keyof typeof FILES;
type Assets = Record<Part, THREE.Group>;

let loading: Promise<Assets | null> | null = null;

export function loadCaptainAssets(): Promise<Assets | null> {
  if (loading) return loading;
  if (typeof document === 'undefined' || typeof fetch === 'undefined') return (loading = Promise.resolve(null));
  const loader = new GLTFLoader();
  const one = (p: Part) => loader.loadAsync(`${BASE}models/captain/${FILES[p]}.glb`).then((g: GLTF) => { g.scene.updateMatrixWorld(true); return g.scene; });
  loading = Promise.all((Object.keys(FILES) as Part[]).map((p) => one(p).then((s) => [p, s] as const)))
    .then((list) => Object.fromEntries(list) as Assets)
    .catch((e) => { console.warn('kaptan modeli yüklenemedi', e); return null; });
  return loading;
}

const SKIN = '#D9A27C', SKIN_BASE = [0.78, 0.55, 0.39], HAIR = '#2A1C12', HAIR_BASE = 0.66;
const tint = (hex: string, base: number[]) => { const c = new THREE.Color(hex); return new THREE.Color(Math.min(1.25, c.r / base[0]!), Math.min(1.25, c.g / base[1]!), Math.min(1.25, c.b / base[2]!)); };
const UNIFORM = { top: '#1F2A44', legs: '#2E3640', feet: '#141618', belt: '#3A2A1E' };

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3();
const wpos = (o: THREE.Object3D, v = new THREE.Vector3()) => { o.updateWorldMatrix(true, false); return v.setFromMatrixPosition(o.matrixWorld); };
const wquat = (o: THREE.Object3D, q = new THREE.Quaternion()) => { o.updateWorldMatrix(true, false); o.matrixWorld.decompose(_a, q, _s); return q; };
function setWorldQuat(b: THREE.Object3D, qw: THREE.Quaternion) {
  const p = b.parent!;
  p.updateWorldMatrix(true, false);
  p.matrixWorld.decompose(_a, _q2, _s);
  b.quaternion.copy(_q2.invert().multiply(qw));
  b.updateMatrixWorld(true);
}
/** Kemiği, çocuk ekleminin dünya konumu hedefe bakacak şekilde döndürür. */
function aim(bone: THREE.Object3D, child: THREE.Object3D, target: THREE.Vector3) {
  const from = wpos(child).sub(wpos(bone, _b)).normalize();
  const to = target.clone().sub(wpos(bone, _b)).normalize();
  _q.setFromUnitVectors(from, to);
  setWorldQuat(bone, _q.clone().multiply(wquat(bone)));
}

function assemble(A: Assets): { base: THREE.Object3D; bones: Record<string, THREE.Bone> } {
  const base = cloneSkinned(A.head);
  const bones: Record<string, THREE.Bone> = {};
  base.traverse((b) => { if ((b as THREE.Bone).isBone) bones[b.name] = b as THREE.Bone; });
  for (const p of ['outfit', 'hair', 'moustache'] as const) {
    const c = cloneSkinned(A[p]);
    const meshes: THREE.SkinnedMesh[] = [];
    c.traverse((m) => { if ((m as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(m as THREE.SkinnedMesh); });
    for (const m of meshes) {
      const sk = new THREE.Skeleton(m.skeleton.bones.map((b) => bones[b.name] ?? b), m.skeleton.boneInverses);
      const par = (m.parent && base.getObjectByName(m.parent.name)) || base;
      const bm = m.bindMatrix.clone();
      par.add(m);
      m.bind(sk, bm);
    }
  }
  const skinC = tint(SKIN, SKIN_BASE), hairC = tint(HAIR, [HAIR_BASE, HAIR_BASE, HAIR_BASE]);
  const cache: Record<string, THREE.Material> = {};
  const matFor = (m: THREE.Material, mesh: THREE.Object3D): THREE.Material => {
    const n = m.name || '', mn = mesh.name || '';
    let key: string, c: THREE.Color;
    if (/Regular_(Male|Female)/.test(n)) { key = 'skin'; c = skinC; }
    else if (/Hair/.test(n)) { key = 'hair'; c = hairC; }
    else if (/Eye/.test(n)) return m;
    else if (/Feet|Boots/.test(mn)) { key = 'feet'; c = new THREE.Color(UNIFORM.feet); }
    else if (/Legs/.test(mn)) { key = 'legs'; c = new THREE.Color(UNIFORM.legs); }
    else if (/Belt/.test(mn)) { key = 'belt'; c = new THREE.Color(UNIFORM.belt); }
    else { key = 'top'; c = new THREE.Color(UNIFORM.top); }
    if (!cache[key]) {
      const x = (m as THREE.MeshStandardMaterial).clone();
      x.color = c;
      x.roughness = 0.85;
      x.metalness = 0;
      cache[key] = x;
    }
    return cache[key]!;
  };
  base.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((x) => matFor(x, mesh)) : matFor(mesh.material, mesh);
  });
  return { base, bones };
}

function captainCap(): THREE.Group {
  const gr = new THREE.Group();
  const w = new THREE.MeshStandardMaterial({ color: '#F4F4F0', roughness: 0.6 }), d = new THREE.MeshStandardMaterial({ color: '#1C1E22', roughness: 0.5 });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.0, 0.55, 18), w);
  top.position.y = 0.3;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1.01, 1.01, 0.28, 18), d);
  band.position.y = 0.05;
  const vis = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.05, 14, 1, false, -Math.PI / 2.4, Math.PI / 1.2), d);
  vis.position.set(0, -0.06, 0.45);
  vis.scale.z = 0.9;
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.04), new THREE.MeshStandardMaterial({ color: '#D8B45A', metalness: 0.6, roughness: 0.3 }));
  badge.position.set(0, 0.3, 1.1);
  gr.add(top, band, vis, badge);
  gr.traverse((x) => { if ((x as THREE.Mesh).isMesh) x.castShadow = true; });
  return gr;
}

/**
 * Basit kaptanı (f) gerçek modelle değiştirir. f'nin yerel uzayında: ayaklar y=0, yüz −z (baş) yönünde.
 * wheel: dümen simidinin merkezi, yarıçapı (f'ye göre yerel) ve üstünün ileri (−z) yatma açısı (rad).
 */
export function upgradeCaptain(f: THREE.Group, wheel: { center: THREE.Vector3; radius: number; tilt: number }): void {
  void loadCaptainAssets().then((A) => {
    if (!A) return;
    try {
      const { base, bones } = assemble(A);
      const holder = new THREE.Group();
      holder.add(base);
      f.add(holder);
      holder.updateMatrixWorld(true);
      // yön: ayak bileğinden parmağa −z (teknenin başı) olmalı
      const fl = bones.foot_l, bl = bones.ball_l;
      const toLocal = (v: THREE.Vector3) => f.worldToLocal(v);
      if (fl && bl && toLocal(wpos(bl)).z - toLocal(wpos(fl)).z > 0) holder.rotation.y = Math.PI;
      holder.updateMatrixWorld(true);
      // boy 1.78 m, ayaklar güvertede
      const bb = new THREE.Box3().setFromObject(base);
      const inv = new THREE.Matrix4().copy(f.matrixWorld).invert();
      bb.applyMatrix4(inv);
      const h = Math.max(0.5, bb.max.y - bb.min.y), k = 1.78 / h;
      holder.scale.setScalar(k);
      holder.position.y = -bb.min.y * k;
      holder.updateMatrixWorld(true);
      // şapka: başın üstüne
      const HB = bones.Head;
      if (HB) {
        const cap = captainCap();
        let face: THREE.Object3D | null = null;
        base.traverse((m) => { if (!face && (m as THREE.SkinnedMesh).isSkinnedMesh && /Face|Regular/.test(m.name)) face = m; });
        const hb = new THREE.Box3().setFromObject(face ?? base);
        const rad = Math.max(0.03, (hb.max.x - hb.min.x) / 2) * 0.8;
        const hp = new THREE.Vector3((hb.min.x + hb.max.x) / 2, hb.max.y - rad * 0.75, (hb.min.z + hb.max.z) / 2);
        HB.updateWorldMatrix(true, false);
        cap.position.copy(hp.applyMatrix4(new THREE.Matrix4().copy(HB.matrixWorld).invert()));
        const qb = wquat(HB), qf = wquat(f);
        // şapkanın siperi yüzün yönünde (f'de −z): şapka yerel +z siper, bu yüzden f'ye göre π döndür
        cap.quaternion.copy(qb.invert().multiply(qf).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)));
        HB.matrixWorld.decompose(_a, _q2, _s);
        cap.scale.setScalar(rad / _s.x);
        HB.add(cap);
      }
      // kollar: eller simidin çemberinde (sol el ~10, sağ el ~2 yönünde)
      for (const side of ['l', 'r'] as const) {
        const ua = bones[`upperarm_${side}`], la = bones[`lowerarm_${side}`], hand = bones[`hand_${side}`];
        if (!ua || !la || !hand) continue;
        const S = wpos(ua);
        const sx = toLocal(S.clone()).x >= 0 ? 1 : -1;
        const up = wheel.radius * 0.45;
        const tgtL = wheel.center.clone().add(new THREE.Vector3(sx * wheel.radius * 0.86, up * Math.cos(wheel.tilt), -up * Math.sin(wheel.tilt) + 0.015));
        const T = f.localToWorld(tgtL);
        const a = wpos(la).distanceTo(S), b = wpos(hand).distanceTo(wpos(la));
        const d = Math.min(T.distanceTo(S), a + b - 1e-3);
        const dir = T.clone().sub(S).normalize();
        const x = (a * a - b * b + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, a * a - x * x));
        // dirsek: aşağı ve dışarı
        const poleL = new THREE.Vector3(sx * 0.6, -1, 0.15);
        const pole = f.localToWorld(poleL.add(f.worldToLocal(S.clone()))).sub(S);
        pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
        const E = S.clone().add(dir.clone().multiplyScalar(x)).add(pole.multiplyScalar(hgt));
        aim(ua, la, E);
        aim(la, hand, S.clone().add(dir.multiplyScalar(d)));
      }
      // basit çizim kaptanı gizle
      for (const c of f.children) if (c !== holder) c.visible = false;
      f.userData.modelReady = true;
    } catch (e) {
      console.warn('kaptan modeli kurulamadı', e);
    }
  });
}
