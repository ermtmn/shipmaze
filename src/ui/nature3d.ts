import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Doğa modelleri (D-41): Quaternius "Stylized Nature MegaKit" (CC0 1.0). Ağaç, çam, çalı, kaya, çim, eğrelti.
 * public/models/nature/*.glb: dokular 256 px, normal haritaları atılmış, köşe verisi nicemlenmiş (KHR_mesh_quantization).
 * Çizim: model başına, harita parçası (CHUNK m) başına bir InstancedMesh; ekran dışındaki parçalar çizilmez.
 * Modeller yüklenene kadar (ve testlerde) eski basit çizimler görünür.
 */

export type NatureKind = 'tree' | 'pine' | 'bush' | 'rock' | 'grass' | 'fern';
export const NATURE_SETS: Record<NatureKind, string[]> = {
  tree: ['tree_b', 'tree_c'],
  pine: ['pine_a', 'pine_b', 'pine_c'],
  bush: ['bush'],
  rock: ['rock_a', 'rock_b', 'rock_c'],
  grass: ['grass_a', 'grass_b'],
  fern: ['fern'],
};

interface Part { geo: THREE.BufferGeometry; mat: THREE.Material }
export interface NatureModel { parts: Part[]; size: THREE.Vector3 }
export type NatureLib = Record<string, NatureModel>;

const BASE = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
let loading: Promise<NatureLib | null> | null = null;

export function loadNature(): Promise<NatureLib | null> {
  if (loading) return loading;
  if (typeof document === 'undefined' || typeof fetch === 'undefined') return (loading = Promise.resolve(null));
  const loader = new GLTFLoader();
  const names = [...new Set(Object.values(NATURE_SETS).flat())];
  loading = Promise.all(
    names.map((n) =>
      loader.loadAsync(`${BASE}models/nature/${n}.glb`).then((g) => {
        g.scene.updateMatrixWorld(true);
        const parts: Part[] = [];
        g.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          // nicemlenmiş (tam sayı) köşe verisi ondalığa açılır: dönüşüm tam sayı dizisine yazılınca bozulur
          const geo = new THREE.BufferGeometry();
          for (const [name, attr] of Object.entries(m.geometry.attributes)) {
            const a = attr as THREE.BufferAttribute;
            const arr = new Float32Array(a.count * a.itemSize);
            for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.getComponent(i, c);
            geo.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
          }
          if (m.geometry.index) geo.setIndex(m.geometry.index.clone());
          geo.applyMatrix4(m.matrixWorld);
          // köşe rengi Quaternius'ta rüzgâr/gölge verisi: bizim ışıkta yaprakları karartır
          if (geo.getAttribute('color')) geo.deleteAttribute('color');
          const src = (Array.isArray(m.material) ? m.material[0]! : m.material) as THREE.MeshStandardMaterial;
          const mat = src.clone();
          mat.vertexColors = false;
          mat.metalness = 0;
          mat.roughness = 0.95;
          if (mat.alphaTest > 0 || mat.transparent) {
            // yaprak kartları: iki yüzlü, kenar kesme (saydamlık sıralaması yok)
            mat.transparent = false;
            mat.alphaTest = 0.2;
            mat.side = THREE.DoubleSide;
            // uzakta küçülen dokuda yapraklar kaybolmasın: mip düzeyleri alfayı inceltir
            if (mat.map) { mat.map.generateMipmaps = false; mat.map.minFilter = THREE.LinearFilter; mat.map.needsUpdate = true; }
            // yaprak kartlarının arka yüzü ışık almaz ve kararır: dokunun kendisinden hafif öz ışık
            if (/Lea|Flower/.test(src.name) && mat.map) { mat.emissive = new THREE.Color('#ffffff'); mat.emissiveMap = mat.map; mat.emissiveIntensity = LEAF_GLOW; }
          }
          parts.push({ geo, mat });
        });
        const box = new THREE.Box3();
        for (const p of parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox!); }
        return [n, { parts, size: box.getSize(new THREE.Vector3()) }] as const;
      }),
    ),
  )
    .then((list) => Object.fromEntries(list) as NatureLib)
    .catch((e) => { console.warn('doğa modelleri yüklenemedi', e); return null; });
  return loading;
}

export interface NatureItem {
  kind: NatureKind;
  x: number;
  /** Zemin yüksekliği (m). */
  y: number;
  z: number;
  /** Hedef yükseklik (m); model bu boya ölçeklenir. */
  height: number;
  /** Yatay genişlik çarpanı (1 = modelin kendi oranı). */
  widen?: number;
  rot: number;
  /** 0..1, aynı türün hangi modelinin seçileceği. */
  pick: number;
  /** Renk tonu çarpanı (yeşillik/kaya tonu çeşitlemesi). */
  tint?: number;
}

/** Yaprak kartlarının gündüz öz ışığı. */
const LEAF_GLOW = 0.38;

/** Öz ışık gün ışığını taklit eder; gece kısılmazsa ağaçlar karanlıkta parlar (D-92). @param night 0 gündüz … 1 gece */
export function setLeafGlow(lib: NatureLib, night: number): void {
  for (const m of Object.values(lib)) for (const p of m.parts) {
    const mat = p.mat as THREE.MeshStandardMaterial;
    if (mat.emissiveMap) mat.emissiveIntensity = LEAF_GLOW * (1 - night * 0.9);
  }
}

const CHUNK = 160;

/** Öğeleri model × harita parçası gruplarında InstancedMesh olarak kurar; eklenen nesneleri döndürür. */
export function buildNature(lib: NatureLib, items: NatureItem[]): THREE.Object3D[] {
  const groups = new Map<string, { model: string; items: NatureItem[] }>();
  for (const it of items) {
    const set = NATURE_SETS[it.kind];
    const model = set[Math.min(set.length - 1, Math.floor(it.pick * set.length))]!;
    if (!lib[model]) continue;
    const key = `${model}|${Math.floor(it.x / CHUNK)}|${Math.floor(it.z / CHUNK)}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { model, items: [] }));
    g.items.push(it);
  }
  const out: THREE.Object3D[] = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  for (const { model, items: list } of groups.values()) {
    const M = lib[model]!;
    for (const part of M.parts) {
      const im = new THREE.InstancedMesh(part.geo, part.mat, list.length);
      list.forEach((it, i) => {
        const k = it.height / Math.max(0.1, M.size.y);
        const w = k * (it.widen ?? 1);
        s.set(w, k, w);
        q.setFromAxisAngle(up, it.rot);
        p.set(it.x, it.y, it.z);
        im.setMatrixAt(i, m4.compose(p, q, s));
        if (it.tint !== undefined) im.setColorAt(i, c.setScalar(it.tint));
      });
      im.computeBoundingSphere();
      im.castShadow = it0IsBig(list[0]!);
      im.receiveShadow = false;
      out.push(im);
    }
  }
  return out;
}

/** Gölgeyi yalnız büyük öğeler (ağaç, kaya) düşürür; çim ve çalı gölge haritasını yormasın. */
function it0IsBig(it: NatureItem): boolean {
  return it.kind === 'tree' || it.kind === 'pine' || it.kind === 'rock';
}
