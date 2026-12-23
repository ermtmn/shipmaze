/**
 * Catch & Capital (Azaleasan) 3D çekirdeğinden taşınan malzeme ve geometri sistemi (D-26).
 *
 * - Geo: köşe renkli üçgen çorbası → malzemeye göre gruplu BufferGeometry (UV yok).
 * - MAT(key): malzeme anahtarına göre PBR malzeme; dokular nesne uzayında üç yönden (triplanar) yansıtılır.
 *   Dokular C&C'nin tools/texgen/gen.py ile sıfırdan üretilmiş döşenebilir PBR setidir (renk/normal/pürüz),
 *   public/tex altında JPEG olarak durur.
 * - Test ortamında (document yok) dokular 1×1 yer tutucu olur; geometri aynı kalır.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
type V3 = [number, number, number];
export type RGB = [number, number, number];

/** sRGB onaltılık → doğrusal RGB (Three renk yönetimiyle uyumlu köşe rengi). */
export const hex3 = (h: string): RGB => {
  const c = new THREE.Color(h);
  return [c.r, c.g, c.b];
};
export const mix3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export class Geo {
  parts: Record<string, { p: number[]; c: number[] }> = {};
  m = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  mat = 'paint';
  private v = new THREE.Vector3();

  push(m: THREE.Matrix4): this {
    this.stack.push(this.m.clone());
    this.m.multiply(m);
    return this;
  }
  pop(): this {
    this.m = this.stack.pop() ?? new THREE.Matrix4();
    return this;
  }
  private arr() {
    return (this.parts[this.mat] ??= { p: [], c: [] });
  }
  tri(a: V3, b: V3, c: V3, k: RGB = [1, 1, 1]): void {
    const o = this.arr();
    for (const q of [a, b, c]) {
      this.v.set(q[0], q[1], q[2]).applyMatrix4(this.m);
      o.p.push(this.v.x, this.v.y, this.v.z);
      o.c.push(k[0], k[1], k[2]);
    }
  }
  quad(a: V3, b: V3, c: V3, d: V3, k?: RGB): void {
    this.tri(a, b, c, k);
    this.tri(a, c, d, k);
  }
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, k: RGB, ks: Partial<Record<'f' | 'b' | 't' | 'd' | 'r' | 'l', RGB>> = {}): void {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], ks.f ?? k);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], ks.b ?? k);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], ks.t ?? k);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], ks.d ?? k);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], ks.r ?? k);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], ks.l ?? k);
  }
  /** Pahlı yumuşak kutu (minder, şilte): üç kutunun birleşimi. */
  cush(x: number, y: number, z: number, sx: number, sy: number, sz: number, k: RGB, b = 0.025): void {
    b = Math.min(b, sx / 3, sy / 3, sz / 3);
    this.box(x, y, z, sx, sy - 2 * b, sz - 2 * b, k);
    this.box(x, y, z, sx - 2 * b, sy, sz - 2 * b, k);
    this.box(x, y, z, sx - 2 * b, sy - 2 * b, sz, k);
  }
  cyl(p0: V3, p1: V3, r0: number, r1: number, seg: number, k: RGB, caps = false): void {
    const P0 = new THREE.Vector3(...p0), P1 = new THREE.Vector3(...p1);
    const ax = P1.clone().sub(P0).normalize();
    const up = Math.abs(ax.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = ax.clone().cross(up).normalize(), v = ax.clone().cross(u);
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * TAU, a1 = ((i + 1) / seg) * TAU;
      const d0 = u.clone().multiplyScalar(Math.cos(a0)).addScaledVector(v, Math.sin(a0));
      const d1 = u.clone().multiplyScalar(Math.cos(a1)).addScaledVector(v, Math.sin(a1));
      const A = P0.clone().addScaledVector(d0, r0), B = P0.clone().addScaledVector(d1, r0), C = P1.clone().addScaledVector(d1, r1), D = P1.clone().addScaledVector(d0, r1);
      this.quad(A.toArray() as V3, B.toArray() as V3, C.toArray() as V3, D.toArray() as V3, k);
      if (caps) {
        this.tri(p0, B.toArray() as V3, A.toArray() as V3, k);
        this.tri(p1, D.toArray() as V3, C.toArray() as V3, k);
      }
    }
  }
  sphere(c: V3, r: number, k: RGB, lat = 6, lon = 8, sy = 1): void {
    const P = (i: number, j: number): V3 => {
      const th = (i / lat) * Math.PI, ph = (j / lon) * TAU;
      return [c[0] + r * Math.sin(th) * Math.cos(ph), c[1] + r * sy * Math.cos(th), c[2] + r * Math.sin(th) * Math.sin(ph)];
    };
    for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), k);
  }
  torus(c: V3, R: number, r: number, k: RGB, seg = 14, side = 6, axis: 'x' | 'y' | 'z' = 'y'): void {
    const P = (i: number, j: number): V3 => {
      const a = (i / seg) * TAU, b = (j / side) * TAU;
      const x = (R + r * Math.cos(b)) * Math.cos(a), y = r * Math.sin(b), z = (R + r * Math.cos(b)) * Math.sin(a);
      return axis === 'z' ? [c[0] + x, c[1] + z, c[2] + y] : axis === 'x' ? [c[0] + y, c[1] + z, c[2] + x] : [c[0] + x, c[1] + y, c[2] + z];
    };
    for (let i = 0; i < seg; i++) for (let j = 0; j < side; j++) this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), k);
  }
  /**
   * Yandan (z, y) profil çokgeninden x yönünde kalınlığı w olan prizma (üst yapı, kamara).
   * z: −baş, +kıç. Çokgen içbükey olabilir (üçgenleme ShapeUtils ile).
   */
  prism(w: number, pts: [number, number][], k: RGB, x = 0, sideK?: RGB): void {
    const P = pts.map(([z, y]) => new THREE.Vector2(z, y));
    if (THREE.ShapeUtils.isClockWise(P)) P.reverse();
    const tris = THREE.ShapeUtils.triangulateShape(P, []);
    const xl = x - w / 2, xr = x + w / 2;
    for (const t of tris) {
      const A = P[t[0]!]!, B = P[t[1]!]!, C = P[t[2]!]!;
      this.tri([xr, A.y, A.x], [xr, C.y, C.x], [xr, B.y, B.x], sideK ?? k);
      this.tri([xl, A.y, A.x], [xl, B.y, B.x], [xl, C.y, C.x], sideK ?? k);
    }
    for (let i = 0; i < P.length; i++) {
      const A = P[i]!, B = P[(i + 1) % P.length]!;
      this.quad([xl, A.y, A.x], [xr, A.y, A.x], [xr, B.y, B.x], [xl, B.y, B.x], k);
    }
  }
  build(): THREE.Group {
    const grp = new THREE.Group();
    for (const key of Object.keys(this.parts)) {
      const o = this.parts[key]!;
      if (!o.p.length) continue;
      let geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3));
      if (/^hull/.test(key)) geo = mergeVertices(geo, 1e-4);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, MAT(key));
      m.castShadow = key !== 'glass' && key !== 'emit';
      m.receiveShadow = key !== 'glass';
      m.name = key;
      grp.add(m);
    }
    return grp;
  }
}

// ---------- Dokular (triplanar PBR) ----------
type TexKind = 'paint' | 'metal' | 'deck' | 'leather' | 'cloth' | 'wood';
const TEXDEF: Record<TexKind, { s: number; ns: number; rep: number }> = {
  deck: { s: 1.0, ns: 1.0, rep: 1.0 },
  wood: { s: 1.6, ns: 0.8, rep: 0.55 },
  paint: { s: 0.7, ns: 0.6, rep: 0 },
  metal: { s: 0.4, ns: 0.6, rep: 0 },
  cloth: { s: 7.0, ns: 1.0, rep: 0 },
  leather: { s: 5.0, ns: 0.8, rep: 0 },
};
const TEXC: Record<string, THREE.Texture> = {};
const hasDom = typeof document !== 'undefined' && typeof Image !== 'undefined';
const TEX_BASE = ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/') + 'tex/';

function tex(name: string, srgb = false): THREE.Texture {
  const hit = TEXC[name];
  if (hit) return hit;
  let t: THREE.Texture;
  if (hasDom) t = new THREE.TextureLoader().load(`${TEX_BASE}${name}.jpg`);
  else {
    t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    t.needsUpdate = true;
  }
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  TEXC[name] = t;
  return t;
}

const TRI_GLSL = `
uniform sampler2D tC, tN, tR; uniform float tS, tNS, tRep, tAmt; uniform mat3 normalMatrix;
vec3 triW(vec3 n){ vec3 w = pow(abs(n), vec3(5.0)); return w/(w.x+w.y+w.z+1e-5); }
vec4 tri(sampler2D t, vec3 p, vec3 w){ return texture2D(t, p.zy*tS)*w.x + texture2D(t, p.xz*tS)*w.y + texture2D(t, p.xy*tS)*w.z; }
vec3 triN(vec3 p, vec3 n, vec3 w){
  vec3 a = texture2D(tN, p.zy*tS).xyz*2.0-1.0, b = texture2D(tN, p.xz*tS).xyz*2.0-1.0, c = texture2D(tN, p.xy*tS).xyz*2.0-1.0;
  a.xy *= tNS; b.xy *= tNS; c.xy *= tNS;
  a = vec3(a.xy + n.zy, abs(a.z)*n.x); b = vec3(b.xy + n.xz, abs(b.z)*n.y); c = vec3(c.xy + n.xy, abs(c.z)*n.z);
  return normalize(a.zyx*w.x + b.xzy*w.y + c.xyz*w.z);
}`;

/** amt: dokunun renge etkisi (tekne boyasında düşük tutulur, yoksa gövde alacalı görünür). */
function texturize<M extends THREE.MeshStandardMaterial>(m: M, kind: TexKind, amt = 1): M {
  const D = TEXDEF[kind];
  const U = {
    tC: { value: tex(`${kind}_c`, true) }, tN: { value: tex(`${kind}_n`) }, tR: { value: tex(`${kind}_r`) },
    tS: { value: D.s }, tNS: { value: D.ns * (0.4 + 0.6 * amt) }, tRep: { value: D.rep }, tAmt: { value: amt },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvON = objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = transformed;');
    let fc = 'vec3 g3w = triW(normalize(vON)); vec3 g3c = tri(tC, vOP, g3w).rgb; float g3l = dot(g3c, vec3(0.299,0.587,0.114)); diffuseColor.rgb = (tRep > 0.0) ? mix(diffuseColor.rgb * g3l * 2.0, g3c, tRep) : diffuseColor.rgb * mix(vec3(1.0), g3c * (1.0 + 0.2 * (1.0 - tAmt)), tAmt);';
    if (m.side === THREE.DoubleSide) fc += 'if(!gl_FrontFacing) diffuseColor.rgb *= 0.8;';
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;\n' + TRI_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + fc)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normalMatrix * triN(vOP, normalize(vON), g3w)) * faceDirection;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * mix(1.0, 0.35 + 1.3 * tri(tR, vOP, g3w).r, tAmt), 0.04, 1.0);');
  };
  m.customProgramCacheKey = () => `g3t${kind}${amt}${m.side === THREE.DoubleSide ? 'd' : 's'}`;
  return m;
}

const MATS: Record<string, THREE.Material> = {};
let ENV: { tex: THREE.Texture; k: number } | null = null;
const envOf = (m: THREE.Material, base: number) => {
  // MeshBasicMaterial'de de envMap alanı var ama yansıma rengi çarpar: ışıklı ekran ve göstergeler simsiyah kalıyordu (D-97)
  if (!ENV || !(m instanceof THREE.MeshStandardMaterial)) return;
  const sm = m as THREE.MeshStandardMaterial;
  sm.envMap = ENV.tex;
  sm.envMapIntensity = base * ENV.k;
  sm.needsUpdate = true;
};
const ENV_BASE: Record<string, number> = { glass: 1.6, clear: 1.4, steel: 1.2, hull: 0.9, hullt: 0.9, super: 0.9 };
/**
 * Tekne malzemelerine gökyüzü yansıması (yalnızca bu sistemin malzemeleri; arazi ve deniz etkilenmez).
 * k: genel şiddet (gece düşük).
 */
export function setBoatEnvironment(tex: THREE.Texture | null, k = 1): void {
  ENV = tex ? { tex, k } : null;
  for (const [key, m] of Object.entries(MATS)) {
    if (ENV) envOf(m, ENV_BASE[key] ?? 0.5);
    else if ('envMap' in m) { (m as THREE.MeshStandardMaterial).envMap = null; m.needsUpdate = true; }
  }
}
/** Malzeme anahtarları C&C ile aynı adlandırma: hull, paint, deck, steel, metal, glass, emit, leather, fabric, rubber, wood. */
export function MAT(key: string): THREE.Material {
  const hit = MATS[key];
  if (hit) return hit;
  const std = (o: THREE.MeshStandardMaterialParameters, kind: TexKind, amt?: number) =>
    texturize(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, ...o }), kind, amt);
  let m: THREE.Material;
  if (key === 'glass') m = new THREE.MeshPhysicalMaterial({ color: 0x2a4352, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.72, envMapIntensity: 1.6 }); // tek yüzlü: içeriden bakışı karartmasın
  else if (key === 'clear') m = new THREE.MeshPhysicalMaterial({ color: 0x9fc4d6, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.4 });
  else if (key === 'emit') m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  else if (key === 'metal') m = std({ roughness: 0.45, metalness: 0.65, side: THREE.DoubleSide }, 'metal');
  else if (key === 'steel') m = std({ roughness: 0.22, metalness: 0.85, side: THREE.DoubleSide }, 'metal', 0.12); // paslanmaz
  else if (key === 'deck') m = std({ roughness: 0.85, side: THREE.DoubleSide }, 'deck'); // tik
  else if (key === 'wood') m = std({ roughness: 0.6, side: THREE.DoubleSide }, 'wood');
  else if (key === 'leather') m = std({ roughness: 0.5 }, 'leather');
  else if (key === 'fabric') m = std({ roughness: 0.95, side: THREE.DoubleSide }, 'cloth');
  else if (key === 'rubber') m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
  else if (key === 'hull' || key === 'hullt') m = std({ roughness: 0.22, side: THREE.DoubleSide }, 'paint', 0.18); // cilalı jelkot
  else if (key === 'super') m = std({ roughness: 0.25 }, 'paint', 0.15); // üst yapı jelkotu: tek yüzlü (kokpit kamerası içeriden bakabilsin)
  else if (key === 'liner') m = std({ roughness: 0.35, side: THREE.DoubleSide }, 'paint', 0.15); // iç borda kaplaması
  else if (key === 'nonskid') m = std({ roughness: 0.7, side: THREE.DoubleSide }, 'paint', 0.45); // kaymaz güverte
  else m = std({ roughness: 0.4, side: THREE.DoubleSide }, 'paint', 0.25);
  MATS[key] = m;
  envOf(m, ENV_BASE[key] ?? 0.5);
  return m;
}

/**
 * Gökyüzü renginden yansıma ortamı (C&C'deki yansıma küpünün hafif karşılığı): degrade gök kubbesi + güneş lekesi,
 * PMREM ile ön filtrelenir. Cam, krom ve cilalı jelkot bu sayede gökyüzünü yansıtır.
 */
export function skyEnvironment(renderer: THREE.WebGLRenderer, sky: THREE.Color, sunDir: THREE.Vector3, night = 0): THREE.Texture {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uSky: { value: sky.clone() }, uSun: { value: sunDir.clone().normalize() }, uNight: { value: night } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vD; uniform vec3 uSky, uSun; uniform float uNight;
      void main(){ float h = vD.y; vec3 top = uSky*0.75, hor = mix(uSky, vec3(1.0), 0.35), sea = vec3(0.04,0.10,0.14);
        vec3 c = h > 0.0 ? mix(hor, top, pow(h, 0.6)) : mix(hor*0.6, sea, pow(-h, 0.4));
        float s = max(dot(vD, uSun), 0.0); c += vec3(1.0,0.95,0.85) * (pow(s, 400.0)*18.0 + pow(s, 12.0)*0.35) * (1.0 - uNight);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat));
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.02);
  pm.dispose();
  mat.dispose();
  // doku bırakılınca hedefin kendisi de bırakılsın: yalnız texture.dispose() ekran kartı belleğini geri vermez
  rt.texture.addEventListener('dispose', () => rt.dispose());
  return rt.texture;
}
