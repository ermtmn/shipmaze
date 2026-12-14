import * as THREE from 'three';
import { loadNature, type NatureLib } from './nature3d';

/**
 * Ana menü haritası için doğa resimleri (D-46): Quaternius MegaKit modelleri (CC0) bir kez, yukarıdan eğik bakışla
 * küçük resimlere çizilir; kariyer haritasının karolarına bu resimler basılır. Gece bölümleri için karartılmış kopya.
 */
export interface ChartSprite { day: HTMLCanvasElement; night: HTMLCanvasElement }
export interface ChartSprites { trees: ChartSprite[]; pines: ChartSprite[]; bushes: ChartSprite[]; rocks: ChartSprite[] }

const SIZE = 112;
/** Hazır resim dosyasındaki sıra: 2 ağaç, 3 çam, 1 çalı, 3 kaya (tools: renderFromModels ile üretildi). */
export const ATLAS_LAYOUT = { trees: 2, pines: 3, bushes: 1, rocks: 3 } as const;
const BASE = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
let pending: Promise<ChartSprites | null> | null = null;

/**
 * Harita resimleri (D-48): modelleri açılışta çizmek ~1 sn gecikme yaptığından resimler önceden üretilip tek bir
 * PNG olarak gelir (public/models/nature/chart_sprites.png); burada parçalanır ve gece kopyası çıkarılır.
 */
export function chartSprites(): Promise<ChartSprites | null> {
  if (pending) return pending;
  if (typeof document === 'undefined' || typeof Image === 'undefined') return (pending = Promise.resolve(null));
  pending = new Promise<ChartSprites | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const cut = (i: number): ChartSprite => {
        const day = document.createElement('canvas');
        day.width = day.height = SIZE;
        day.getContext('2d')!.drawImage(img, i * SIZE, 0, SIZE, SIZE, 0, 0, SIZE, SIZE);
        return { day, night: darken(day) };
      };
      let i = 0;
      const take = (n: number) => Array.from({ length: n }, () => cut(i++));
      resolve({ trees: take(ATLAS_LAYOUT.trees), pines: take(ATLAS_LAYOUT.pines), bushes: take(ATLAS_LAYOUT.bushes), rocks: take(ATLAS_LAYOUT.rocks) });
    };
    img.onerror = () => resolve(null);
    img.src = `${BASE}models/nature/chart_sprites.png`;
  });
  return pending;
}

function darken(day: HTMLCanvasElement): HTMLCanvasElement {
  const night = document.createElement('canvas');
  night.width = night.height = SIZE;
  const nx = night.getContext('2d')!;
  nx.drawImage(day, 0, 0);
  const img = nx.getImageData(0, 0, SIZE, SIZE);
  for (let k = 0; k < img.data.length; k += 4) {
    img.data[k] = img.data[k]! * 0.36;
    img.data[k + 1] = img.data[k + 1]! * 0.42;
    img.data[k + 2] = img.data[k + 2]! * 0.62;
  }
  nx.putImageData(img, 0, 0);
  return night;
}

/** Geliştirme aracı: resimleri modellerden yeniden üretir (atlas güncellemek için). */
export async function renderFromModels(): Promise<ChartSprites | null> {
  const lib = await loadNature();
  return lib ? render(lib) : null;
}

function render(lib: NatureLib): ChartSprites {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#dff1ff', '#3d4a2a', 1.4));
  const sun = new THREE.DirectionalLight('#fff3dc', 2.4);
  sun.position.set(-0.6, 1, 0.5);
  scene.add(sun);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const shot = (name: string): ChartSprite | null => {
    const M = lib[name];
    if (!M) return null;
    const g = new THREE.Group();
    for (const p of M.parts) g.add(new THREE.Mesh(p.geo, p.mat));
    scene.add(g);
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    // yukarıdan ~60° eğik, güneyden bakış: tepe büyük, gövde biraz görünür
    const dir = new THREE.Vector3(0, 1.75, 1).normalize();
    cam.position.copy(c).addScaledVector(dir, r * 4);
    cam.left = cam.bottom = -r * 0.82;
    cam.right = cam.top = r * 0.82;
    cam.near = 0.1;
    cam.far = r * 10;
    cam.lookAt(c);
    cam.updateProjectionMatrix();
    renderer.render(scene, cam);
    scene.remove(g);
    const day = document.createElement('canvas');
    day.width = day.height = SIZE;
    day.getContext('2d')!.drawImage(canvas, 0, 0);
    const night = darken(day);
    return { day, night };
  };
  const pick = (names: string[]) => names.map(shot).filter((x): x is ChartSprite => !!x);
  const out: ChartSprites = {
    trees: pick(['tree_b', 'tree_c']),
    pines: pick(['pine_a', 'pine_b', 'pine_c']),
    bushes: pick(['bush']),
    rocks: pick(['rock_a', 'rock_b', 'rock_c']),
  };
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
