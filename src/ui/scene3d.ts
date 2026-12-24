import * as THREE from 'three';
import { sharedRenderer } from './sharedRenderer';
import { buildNature, loadNature, setLeafGlow, type NatureItem } from './nature3d';
import { fbm, hash2, vnoise } from '../core/noise';
import { headingVec } from '../core/math';
import { shipWaveMotion, shoalFactor, waveField, waveHeight, WAVE_COMPONENTS, type WaveField } from '../core/waves';
import type { Buoy, LevelConfig, MapConfig, ShipConfig } from '../data/types';
import type { Mission } from '../rules/mission';
import type { NpcShip } from '../rules/traffic';
import type { WorldMap } from '../world/map';
import { buildHeightField, heightAt, sampleHeight, type HeightField } from '../world/terrain';
import { buildShore, planShore, type ShorePlan } from './shore3d';
import { QUALITY } from './quality';
import { CameraRig, COCKPIT_FOV, FOV_DEG } from './camera3d';
import { setBoatEnvironment, skyEnvironment } from './pbr';
import { MarineLife } from './marine3d';
import { SkyDome } from './sky3d';
import { buildShipModel, glowSprite } from './ships3d';

/**
 * 3D sahne (karar D-01: gerçekçi, eğik kamera, kuzey yukarı). Harita verisinden üretilir;
 * su rengi fiziksel derinlik modelinden gelir. Oyun kuralları bu dosyaya bağlı değildir.
 */

const WAVE_GLSL = /* glsl */ `
uniform float uWDX[4]; uniform float uWDZ[4]; uniform float uWK[4]; uniform float uWW[4]; uniform float uWA[4]; uniform float uWP[4];
vec3 waveHG(vec2 p, float t){ // (yükseklik, dh/dx, dh/dz) — core/waves.ts ile birebir aynı
  vec3 r = vec3(0.);
  for (int i = 0; i < 4; i++) {
    float ph = uWK[i] * (uWDX[i]*p.x + uWDZ[i]*p.y) - uWW[i]*t + uWP[i];
    r.x += uWA[i] * sin(ph);
    float c = uWA[i] * uWK[i] * cos(ph);
    r.y += c * uWDX[i]; r.z += c * uWDZ[i];
  }
  return r;
}`;

const WATER_VERT = /* glsl */ `
uniform sampler2D uH; uniform vec2 uOrigin; uniform vec2 uSize; uniform float uTime;
uniform vec2 uGridCenter; uniform float uGridSize; uniform float uIsFar;
${WAVE_GLSL}
varying vec3 vW; varying vec3 vWave;
void main(){
  vec3 p = position;
  if (uIsFar < 0.5) p = vec3(position.x * uGridSize + uGridCenter.x, 0., position.z * uGridSize + uGridCenter.y);
  vec4 w = modelMatrix * vec4(p, 1.);
  vWave = vec3(0.);
  if (uIsFar < 0.5) {
    float h = texture(uH, (w.xz - uOrigin) / uSize).r;
    float depth = max(0., -h);
    float att = smoothstep(0., 5., depth);
    vec2 e = abs(position.xz) * 2.;
    att *= 1. - smoothstep(0.8, 1., max(e.x, e.y)); // ızgara kenarında söner, uzak düzlemle dikişsiz
    vWave = waveHG(w.xz, uTime) * att;
    w.y += vWave.x;
  }
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const WAKE_VERT = /* glsl */ `
uniform sampler2D uH; uniform vec2 uOrigin; uniform vec2 uSize; uniform float uTime;
${WAVE_GLSL}
varying float vA; varying vec2 vUv; varying vec2 vW;
void main(){
  vA = instanceColor.r; vUv = uv;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.);
  vW = w.xz;
  float depth = max(0., -texture(uH, (w.xz - uOrigin) / uSize).r);
  w.y += waveHG(w.xz, uTime).x * smoothstep(0., 5., depth);
  vec4 v = viewMatrix * w;
  // su ızgarasının iri üçgenleri araya girmesin: kameraya doğru küçük pay
  float lift = 0.3 + 0.5 * (uWA[0] + uWA[1] + uWA[2] + uWA[3]);
  v.xyz *= 1. - min(0.2, lift / max(1., length(v.xyz)));
  gl_Position = projectionMatrix * v;
}`;

const WAKE_FRAG = /* glsl */ `
varying float vA; varying vec2 vUv; varying vec2 vW;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
  return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }
void main(){
  float r = length(vUv - .5) * 2.;
  float n = n2(vW * 1.9) * .6 + n2(vW * 4.7 + 13.) * .4;
  gl_FragColor = vec4(vec3(.97, .99, 1.), vA * (1. - smoothstep(.25, 1., r)) * smoothstep(.12, .85, n) * 1.15);
}`;

const WATER_FRAG = /* glsl */ `
uniform sampler2D uH; uniform vec2 uOrigin; uniform vec2 uSize; uniform float uTime; uniform vec3 uSun;
uniform vec2 uGridCenter; uniform float uGridSize; uniform float uIsFar;
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky; uniform vec3 uSand; uniform float uWave;
uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar; uniform float uLight;
uniform samplerCube uEnv; uniform vec3 uSunCol; uniform float uDay; uniform float uCov; uniform float uStorm;
${WAVE_GLSL}
varying vec3 vW; varying vec3 vWave;
float hh(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.-2.*f);
  float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5453), b=fract(sin(dot(i+vec2(1,0),vec2(127.1,311.7)))*43758.5453),
        c=fract(sin(dot(i+vec2(0,1),vec2(127.1,311.7)))*43758.5453), d=fract(sin(dot(i+vec2(1,1),vec2(127.1,311.7)))*43758.5453);
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float fbm2(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*hh(p); p=p*2.03+vec2(1.7,9.2); a*=.5;} return s/.9375; }
void main(){
  vec2 w = vW.xz;
  if (uIsFar > 0.5) { vec2 d = abs(w - uGridCenter); if (max(d.x, d.y) < uGridSize * 0.5 - 1.) discard; }
  float h = texture2D(uH, (w - uOrigin) / uSize).r + (hh(w*0.35)-.5)*0.25;
  if (h > 0.5) discard;
  float depth = max(0., -h);
  vec2 q = w*0.11; float t = uTime; float e = 0.35;
  float n0 = fbm2(q + vec2(t*.05, t*.02)) + .6*fbm2(q*2.3 - vec2(t*.04, -t*.06));
  float nx = fbm2(q+vec2(e,0.) + vec2(t*.05, t*.02)) + .6*fbm2((q+vec2(e,0.))*2.3 - vec2(t*.04, -t*.06));
  float nz = fbm2(q+vec2(0.,e) + vec2(t*.05, t*.02)) + .6*fbm2((q+vec2(0.,e))*2.3 - vec2(t*.04, -t*.06));
  float amp = mix(1.6, 0.6, exp(-depth*.25)) * uWave;
  vec3 V = normalize(cameraPosition - vW);
  float dist = length(cameraPosition - vW);
  // D-87: Catch & Capital denizi — ince dalgacık ayrıntısı (yakında belirgin, uzakta söner)
  vec2 qa = w*0.32 + vec2(t*0.22, t*0.15); float e2 = 0.07;
  float b0 = fbm2(qa), bx = fbm2(qa+vec2(e2,0.)), bz = fbm2(qa+vec2(0.,e2));
  vec2 qb = w*1.7 - vec2(t*0.5, t*0.31);
  float c0 = hh(qb), cx = hh(qb+vec2(e2,0.)), cz = hh(qb+vec2(0.,e2));
  float det = exp(-dist/90.) * (0.6 + 0.4*uWave);
  vec3 N = normalize(vec3(-(nx-n0)/e*amp*.08 - vWave.y, 1., -(nz-n0)/e*amp*.08 - vWave.z)
         + (vec3(b0-bx, 0., b0-bz)*0.6 + vec3(c0-cx, 0., c0-cz)*0.3)*det);
  float crest = smoothstep(0.55, 1.0, vWave.x / max(0.05, uWA[0] * 2.2));
  vec3 L = normalize(uSun);
  // açık deniz rengi: dalga tepeleri ışığı içinden geçirir (C&C), sığda ShipMaze kıyı rengi ve kum
  // D-98: tepeden bakışta dalga tepe/çukur renk farkı ve bulut gölgesi leke gibi durmasın
  float top = smoothstep(0.55, 0.92, V.y);
  float hN = clamp(vWave.x/(uWA[0]*1.6+0.01)*0.5+0.5, 0., 1.);
  hN = mix(hN, 0.5 + (hN - 0.5)*0.4, top);
  const vec3 OD = vec3(0.0015, 0.0319, 0.0685), OS = vec3(0.0103, 0.2623, 0.3231); // C&C #05324A / #1A8C9A (doğrusal)
  vec3 ocean = mix(OD, OS, pow(hN,1.7)*0.7);
  float sss = pow(max(dot(V, -L)*0.5+0.5, 0.), 4.) * hN * (0.4+0.6*uDay);
  ocean += OS*sss*0.9;
  float k = 1. - exp(-depth*0.23);
  vec3 col = mix(uShallow, ocean, k);
  col *= 0.86 + 0.28*fbm2(w*0.012 + vec2(3.1, t*0.004));
  float see = exp(-depth*0.85);
  float c1 = fbm2(w*0.32 + vec2(t*.35, t*.2)), c2 = fbm2(w*0.32*1.27 - vec2(t*.28, -t*.31));
  float caust = pow(1. - abs(c1 - c2), 10.);
  vec3 bed = uSand * (0.75 + 0.5*hh(w*0.6)) + caust*0.55;
  col = mix(col, bed, see*0.78);
  col *= uLight;
  // gökyüzü yansıması (gökyüzü kubbesinden yakalanan küp), Fresnel
  vec3 r = reflect(-V, N); r.y = abs(r.y);
  vec3 sky = textureLod(uEnv, r, 1.0).rgb * 0.62;
  float fres = 0.02 + 0.98*pow(1. - max(dot(N, V), 0.), 5.);
  col = mix(col, sky, clamp(fres, 0., 1.)*0.5);
  // güneş / ay yolu: keskin parlama + dalga yüzlerinde çakıp sönen kıvılcımlar
  float sp = max(dot(r, L), 0.);
  col += uSunCol * (pow(sp, 600.)*5. + pow(sp, 60.)*0.14) * (1. - uStorm*0.8);
  float gl = step(0.955, hh(w*3.1 + vec2(t*1.3, -t*0.9))) * pow(sp, 90.);
  col += uSunCol * gl * 2.2 * exp(-dist/220.) * (1. - uStorm*0.8);
  // bulut gölgeleri denizde akar
  float cs = smoothstep(0.58-uCov*0.35, 0.9-uCov*0.2, fbm2(w*0.006 + vec2(t*0.012, t*0.005)));
  col *= 1. - mix(0.28, 0.13, top)*cs*uDay*(1. - uStorm*0.5);
  float foam = smoothstep(0.6, 0.0, depth) * (0.5 + 0.5*fbm2(w*0.35 + vec2(t*.4)));
  float band = sin(depth*5.5 - t*2.1 + fbm2(w*0.08)*5.);
  foam += smoothstep(0.86, 1.0, band) * smoothstep(1.3, 0.2, depth) * (0.3 + 0.7*fbm2(w*0.2 - t*.2));
  foam += smoothstep(0.78, 0.95, fbm2(w*0.05 + vec2(t*0.03, 0.))) * 0.25 * max(0., uWave - 1.);
  foam += crest * (0.25 + 0.75*fbm2(w*0.25 + vec2(t*.3))) * smoothstep(0.3, 1.2, uWA[0]);
  col = mix(col, vec3(0.92, 0.96, 0.98)*uLight, clamp(foam, 0., 1.)*0.85);
  col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, dist));
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const NIGHT_SKY = new THREE.Color('#0a1424');
const SKY: Record<string, string> = { clear: '#b7ccd4', rain: '#8d99a1', fog: '#c3c9cc', strong_wind: '#a9bcc6', rough_sea: '#9fb2bc', storm: '#5d6a72' };
const WAVE: Record<string, number> = { calm: 0.7, slight: 1, moderate: 1.4, rough: 1.9, very_rough: 2.4 };

export interface Scene3DOptions {
  canvas: HTMLCanvasElement;
  map: MapConfig;
  world: WorldMap;
  level: LevelConfig;
  ship: ShipConfig;
  /** Trafik gemileri (COLREG). */
  npcs?: readonly NpcShip[];
  /** Erişilebilirlik (D-70): şamandıralarda ■ iskele / ▲ sancak işareti. */
  colorBlind?: boolean;
  /** Oyuncunun tekne boyası (D-95). */
  livery?: { top?: string; stripe?: string } | null;
}

/** Renk körü işareti: koyu daire üzerinde beyaz şekil (her zaman kameraya bakar). */
function shapeSprite(shape: 'square' | 'triangle'): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(10,22,28,.85)';
  g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#fff';
  if (shape === 'square') g.fillRect(18, 18, 28, 28);
  else { g.beginPath(); g.moveTo(32, 13); g.lineTo(50, 46); g.lineTo(14, 46); g.closePath(); g.fill(); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(2.6, 2.6, 1);
  sp.renderOrder = 5;
  sp.userData.cbMark = true;
  return sp;
}

/** Harita başına arazi hesapları (D-75): yeniden denemede yeniden hesaplanmaz. */
const terrainCache = new WeakMap<object, { pos: Float32Array; col: Float32Array; idx: Uint32Array; normal: Float32Array; trees: [number, number, number, number][] }>();

const SUN_DIR = { x: 0.35, y: 0.42, z: -0.84 };

/**
 * Gölge alanının merkezi (D-105): bakış noktasına en yakın yer, ama tekneden uzaklığı ışık düzleminde tam gölge
 * pikseli katıdır; böylece tekne ilerlerken kendi gölgesi piksel ızgarasında kaymaz.
 */
export function shadowCenter(bx: number, bz: number, tx: number, tz: number, texel: number): { x: number; z: number } {
  const h = Math.hypot(SUN_DIR.x, SUN_DIR.z), fx = SUN_DIR.x / h, fz = SUN_DIR.z / h; // güneşe doğru yatay yön
  const rise = SUN_DIR.y / Math.hypot(h, SUN_DIR.y); // yatay yolun ışık düzlemindeki izdüşümü
  const dx = tx - bx, dz = tz - bz, step = texel / rise;
  const along = Math.round((dx * fx + dz * fz) / step) * step, side = Math.round((-dx * fz + dz * fx) / texel) * texel;
  return { x: bx + along * fx - side * fz, z: bz + along * fz + side * fx };
}

export class Scene3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly rig = new CameraRig();
  private o: Scene3DOptions;
  readonly field: HeightField;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private waterMat: THREE.ShaderMaterial;
  private farWaterMat: THREE.ShaderMaterial | null = null;
  private pose = { heave: 0, pitch: 0, roll: 0 };
  private shipModel: THREE.Group;
  private buoyGroups: THREE.Group[] = [];
  private cbMarks: THREE.Sprite[] = [];
  /** Harita sınırını gösteren sarı özel işaret şamandıraları (D-15): konumlar + her parça için yerel matris. */
  private edgeBuoys: { pts: { x: number; z: number }[]; parts: { mesh: THREE.InstancedMesh; local: THREE.Matrix4 }[]; mat: THREE.MeshStandardMaterial } | null = null;
  private goal: THREE.Group;
  private wake: THREE.InstancedMesh;
  private wakeData: { x: number; z: number; vx: number; vz: number; age: number; s: number; k: number; life: number; grow: number; fade: number }[] = [];
  readonly marine: MarineLife;
  private npcViews: { npc: NpcShip; model: THREE.Group; pose: { heave: number; pitch: number; roll: number }; wakeT: number }[] = [];
  private wakeHead = 0;
  private wakeTimer = 0;
  private rain: THREE.LineSegments;
  private rainPos: Float32Array;
  private rainSeed = new Float32Array(1600 * 3);
  private skyColor = new THREE.Color(SKY.clear);
  /** 0 gündüz, 0.45 alacakaranlık, 1 gece. */
  private night = 0;
  private skyDome: SkyDome;
  // D-87: deniz yansıması için gökyüzü küpü (yalnız gök kubbesi çizilir, ~1 sn'de bir yenilenir)
  private skyCube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private skyCubeCam = new THREE.CubeCamera(1, 9000, this.skyCube);
  private skyCubeT = -99;
  /** D-41: gerçek doğa modelleri gelene kadar görünen basit ağaç/kaya ve modellerin yerleşimi. */
  private procTrees: THREE.Object3D[] = [];
  private procRocks: THREE.Object3D[] = [];
  private natureItems: NatureItem[] = [];
  private natureMounted = false;
  /** Seyir feneri gövdeleri (D-36): yalnız gece/alacakaranlıkta yanar. */
  private lamps: THREE.Mesh[] = [];
  private lampsLit: boolean | null = null;
  /** Kokpitte göz hizası üstünü kesen düzlem (D-47). */
  private cockpitClip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  private cockpitOn = false;
  /** Gaz kolu kademesi (−4..4), oyun döngüsü ayarlar. */
  throttlePos = 0;
  private boatEnv: THREE.Texture | null = null;
  private glows: THREE.Sprite[] = [];
  private time = 0;
  private shake = 0;
  private lastImpactSeen = -Infinity;
  private m4 = new THREE.Matrix4();
  private col = new THREE.Color();

  constructor(o: Scene3DOptions) {
    this.o = o;
    this.renderer = sharedRenderer().renderer;
    this.renderer.localClippingEnabled = false;
    this.renderer.clippingPlanes = [];
    this.camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 1, 8000);

    this.scene.background = this.skyColor.clone();
    this.scene.fog = new THREE.Fog(this.skyColor.clone(), 300, 1200);
    this.hemi = new THREE.HemisphereLight(SKY.clear, '#2a3a2a', 0.75);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffe2b0', 3.0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.4;
    this.scene.add(this.sun, this.sun.target);

    this.field = buildHeightField(o.world);
    this.buildTerrain();
    this.waterMat = this.buildWater();
    this.buildPiers();
    this.buildRocks();
    this.buildProps();
    this.buildShoreDetails();
    this.buildTrees();
    this.mountNature();
    for (const b of o.map.buoys) this.buildBuoy(b);
    this.buildEdgeBuoys();
    this.goal = this.buildGoal();
    this.shipModel = buildShipModel(o.ship, o.livery);
    this.scene.add(this.shipModel);
    this.wake = this.buildWake();
    for (const npc of o.npcs ?? []) {
      const model = buildShipModel(npc.cfg);
      this.scene.add(model);
      this.npcViews.push({ npc, model, pose: { heave: 0, pitch: 0, roll: 0 }, wakeT: 0 });
    }
    this.marine = new MarineLife(this.scene, o.world, [...o.level.id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 9973);
    this.night = o.level.timeOfDay === 'night' ? 1 : o.level.timeOfDay === 'dusk' ? 0.45 : 0;
    this.scene.traverse((ob) => {
      if (ob.userData.glow) this.glows.push(ob as THREE.Sprite);
      if (ob.userData.navLamp !== undefined) this.lamps.push(ob as THREE.Mesh);
    });
    this.skyColor.set(SKY[o.level.weatherTimeline[0]?.type ?? 'clear'] ?? SKY.clear!).lerp(NIGHT_SKY, this.night * 0.92);
    (this.scene.background as THREE.Color).copy(this.skyColor);
    // gökyüzü kubbesi: bulutlar, güneş, ay, yıldızlar (D-86, Catch & Capital'dan)
    this.skyDome = new SkyDome(o.level.timeOfDay ?? 'day', new THREE.Vector3(0.35, 0.42, -0.84));
    this.skyDome.setWeather(o.level.weatherTimeline[0]?.type ?? 'clear', this.skyColor, 1);
    this.scene.add(this.skyDome.group);
    this.skyCubeCam.layers.set(SkyDome.LAYER);
    const r = this.buildRain();
    this.rain = r.lines;
    this.rainPos = r.pos;
    // tekne malzemelerine gökyüzü yansıması (D-26)
    this.boatEnv = skyEnvironment(this.renderer, this.skyColor, new THREE.Vector3(0.35, 0.42, -0.84), this.night);
    setBoatEnvironment(this.boatEnv, 1 - this.night * 0.75);
  }

  private mfdTex: THREE.CanvasTexture | null = null;

  /** Kokpit harita ekranı (D-97): HUD'un çizdiği tuval konsoldaki ekrana yansır. */
  attachMfd(canvas: HTMLCanvasElement): void {
    const mesh = this.shipModel.userData.mfd as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined;
    if (!mesh) return;
    this.mfdTex = new THREE.CanvasTexture(canvas);
    this.mfdTex.colorSpace = THREE.SRGBColorSpace;
    this.mfdTex.anisotropy = 4;
    mesh.material.map = this.mfdTex;
    mesh.material.color.set('#ffffff').multiplyScalar(1 - this.night * 0.45); // gece göz almasın
    mesh.material.needsUpdate = true;
  }
  refreshMfd(): void {
    if (this.mfdTex) this.mfdTex.needsUpdate = true;
  }

  private foliage: THREE.Object3D[] = [];
  private foliageShadow = true;

  /** Görüntü kalitesi seviyesi (D-94): çözünürlük, gölge haritası boyu ve ağaç gölgeleri. */
  setQuality(level: number): void {
    const q = QUALITY[level] ?? QUALITY[0]!;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.foliageShadow = q.foliageShadow;
    for (const o of this.foliage) o.castShadow = o.userData.casts && q.foliageShadow;
    if (this.sun.shadow.mapSize.x !== q.shadowSize) {
      this.sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  // ---------------- Kurulum ----------------

  private readonly tc = {
    sand: new THREE.Color('#dccb9b'), g1: new THREE.Color('#5a7a42'), g2: new THREE.Color('#41612f'), forest: new THREE.Color('#28451f'),
    rock: new THREE.Color('#7d776b'), bed: new THREE.Color('#d4bf8f'),
  };

  private terrainColor(x: number, z: number, hgt: number, slope: number, out: THREE.Color): THREE.Color {
    const c = this.tc;
    const ss = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
    const inRock = this.o.world.areas.some((a) => a.kind === 'rock' && x >= a.bounds.minX - 1 && x <= a.bounds.maxX + 1 && z >= a.bounds.minY - 1 && z <= a.bounds.maxY + 1);
    const n = fbm(x * 0.03, z * 0.03, 3), n2 = vnoise(x * 0.3, z * 0.3);
    out.copy(c.g1).lerp(c.g2, n).lerp(c.forest, ss(0.5, 0.62, n) * 0.75);
    out.lerp(c.rock, Math.max(ss(0.6, 1.0, slope), ss(14, 18, hgt), inRock ? 1 : 0));
    out.lerp(c.sand, 1 - ss(0.6, 1.7, hgt));
    if (hgt < 0) out.copy(c.bed);
    return out.multiplyScalar(0.9 + n2 * 0.2);
  }

  /** Harita dışındaki görsel yükseklik: kenar değerini sürdürür, karada uzaklaştıkça tepeler yükselir. */
  private skirtHeight(x: number, z: number): number {
    const f = this.field;
    const x0 = f.originX, x1 = f.originX + (f.cols - 1) * f.cell, z0 = f.originZ, z1 = f.originZ + (f.rows - 1) * f.cell;
    const base = sampleHeight(this.o.world, x, z);
    if (base <= 0) return Math.max(base, -8);
    // ayrıntılı arazinin kenarından uzaklık: kenarda 0 → dikiş yerinde basamak oluşmaz
    const dOut = Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1));
    const hills = fbm(x * 0.006 + 3, z * 0.006 + 7, 4);
    return base + Math.min(dOut * 0.03, 25) * (0.35 + hills);
  }

  /**
   * Tek parça arazi (zoom out'ta dikiş yok): ayrıntılı yükseklik alanı ızgarası olduğu gibi kullanılır,
   * dışına doğru hücreler geometrik büyür (3 km'ye kadar). Normaller ve renk tek mesh üzerinde hesaplanır.
   */
  private buildTerrain(): void {
    const f = this.field;
    // aynı harita yeniden kurulurken (tekrar dene) hesaplar önbellekten (D-75)
    const hit = terrainCache.get(this.o.map);
    if (hit) {
      this.addTerrainMesh(hit.pos, hit.col, hit.idx, hit.normal);
      this.addOuterTrees(hit.trees);
      return;
    }
    const x0 = f.originX, x1 = f.originX + (f.cols - 1) * f.cell;
    const z0 = f.originZ, z1 = f.originZ + (f.rows - 1) * f.cell;
    const M = 3000;
    const outer = (): number[] => {
      const d: number[] = [];
      let step = f.cell, acc = 0;
      while (acc < M) { step *= 1.12; acc += step; d.push(acc); }
      return d;
    };
    const od = outer();
    const axis = (a0: number, n: number): number[] => [
      ...od.slice().reverse().map((v) => a0 - v),
      ...Array.from({ length: n }, (_, i) => a0 + i * f.cell),
      ...od.map((v) => a0 + (n - 1) * f.cell + v),
    ];
    const xs = axis(x0, f.cols), zs = axis(z0, f.rows);
    const nx = xs.length, nz = zs.length, ox = od.length, oz = od.length;
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3);
    const hs = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const fi = i - ox, fj = j - oz;
        const inside = fi >= 0 && fi < f.cols && fj >= 0 && fj < f.rows;
        hs[j * nx + i] = inside ? Math.max(f.heights[fj * f.cols + fi]!, -8) : this.skirtHeight(xs[i]!, zs[j]!);
      }
    }
    const tmp = new THREE.Color();
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i, x = xs[i]!, z = zs[j]!, hgt = hs[k]!;
        pos[k * 3] = x; pos[k * 3 + 1] = hgt; pos[k * 3 + 2] = z;
        const il = Math.max(0, i - 1), ir = Math.min(nx - 1, i + 1), jl = Math.max(0, j - 1), jr = Math.min(nz - 1, j + 1);
        const gx = (hs[j * nx + ir]! - hs[j * nx + il]!) / Math.max(1e-3, xs[ir]! - xs[il]!);
        const gz = (hs[jr * nx + i]! - hs[jl * nx + i]!) / Math.max(1e-3, zs[jr]! - zs[jl]!);
        // renk için yükseklik sınırlı: uzak tepeler kaya rengine dönüp kararmasın (iç ve dış aynı kural → dikiş yok)
        this.terrainColor(x, z, hgt > 0 ? Math.min(hgt, 13) : hgt, Math.min(Math.hypot(gx, gz), 0.9), tmp);
        col[k * 3] = tmp.r; col[k * 3 + 1] = tmp.g; col[k * 3 + 2] = tmp.b;
      }
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let q = 0;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
      }
    }
    const normal = this.addTerrainMesh(pos, col, idx, null);
    const trees = this.outerTreePoints(x0, x1, z0, z1);
    this.addOuterTrees(trees);
    terrainCache.set(this.o.map, { pos, col, idx, normal, trees });
  }

  private addTerrainMesh(pos: Float32Array, col: Float32Array, idx: Uint32Array, normal: Float32Array | null): Float32Array {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    if (normal) geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    else geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    mesh.receiveShadow = mesh.castShadow = true;
    this.scene.add(mesh);
    return (geo.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array;
  }

  private outerTreePoints(x0: number, x1: number, z0: number, z1: number): [number, number, number, number][] {
    // Etek üzerinde seyrek ağaçlar (yakın halka)
    const pts: [number, number, number, number][] = [];
    let seed = 29;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const R = 700;
    for (let k = 0; k < 12000 && pts.length < 1400; k++) {
      const x = x0 - R + rnd() * (x1 - x0 + 2 * R), z = z0 - R + rnd() * (z1 - z0 + 2 * R);
      if (x > x0 && x < x1 && z > z0 && z < z1) continue;
      const h = this.skirtHeight(x, z);
      if (h < 2.2 || h > 45 || fbm(x * 0.03, z * 0.03, 3) < 0.46) continue;
      pts.push([x, h, z, 0.8 + rnd() * 0.7]);
    }
    return pts;
  }

  private addOuterTrees(pts: [number, number, number, number][]): void {
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.7, 0).scale(1, 1.25, 1), new THREE.MeshStandardMaterial({ color: '#2f5a2a', roughness: 1 }), pts.length);
    const q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), tint = new THREE.Color();
    pts.forEach(([x, h, z, s2], i) => {
      sc.set(s2, s2, s2);
      p.set(x, h + 3.6 * s2, z);
      crowns.setMatrixAt(i, this.m4.compose(p, q, sc));
      crowns.setColorAt(i, tint.set('#2f5a2a').multiplyScalar(0.75 + hash2(i, 7) * 0.45));
    });
    this.scene.add(crowns);
  }

  private buildWater(): THREE.ShaderMaterial {
    const f = this.field;
    const half = new Uint16Array(f.heights.length);
    for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(f.heights[i]!);
    const tex = new THREE.DataTexture(half, f.cols, f.rows, THREE.RedFormat, THREE.HalfFloatType);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    const zeros = () => new Array(WAVE_COMPONENTS).fill(0);
    const uniforms = {
      // texel merkezleri ızgara köşelerine denk gelsin: uv = (w − (origin − cell/2)) / (n·cell)
      uH: { value: tex }, uOrigin: { value: new THREE.Vector2(f.originX - f.cell / 2, f.originZ - f.cell / 2) }, uSize: { value: new THREE.Vector2(f.cols * f.cell, f.rows * f.cell) },
      uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0.35, 0.42, -0.84) }, uDeep: { value: new THREE.Color('#0b3048') }, uShallow: { value: new THREE.Color('#2aa7a6') },
      uSky: { value: this.skyColor.clone() }, uSand: { value: new THREE.Color('#d4bf8f') }, uWave: { value: 1 },
      uFogColor: { value: this.skyColor.clone() }, uFogNear: { value: 300 }, uFogFar: { value: 1200 },
      uGridCenter: { value: new THREE.Vector2() }, uGridSize: { value: 400 }, uIsFar: { value: 0 }, uLight: { value: 1 },
      uEnv: { value: this.skyCube.texture }, uSunCol: { value: new THREE.Vector3(1, 0.96, 0.9) }, uDay: { value: 1 }, uCov: { value: 0.3 }, uStorm: { value: 0 },
      uWDX: { value: zeros() }, uWDZ: { value: zeros() }, uWK: { value: zeros() }, uWW: { value: zeros() }, uWA: { value: zeros() }, uWP: { value: zeros() },
    };
    const near = new THREE.ShaderMaterial({ uniforms, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG });
    // Uzak düzlem: aynı shader, dalgasız; yakın ızgaranın kapladığı alanı boş bırakır
    const far = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uIsFar: { value: 1 } }, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG });
    const grid = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 220, 220).rotateX(-Math.PI / 2), near);
    grid.frustumCulled = false;
    const big = Math.max(this.o.map.size.w, this.o.map.size.h) * 6 + 7000;
    const farMesh = new THREE.Mesh(new THREE.PlaneGeometry(big, big).rotateX(-Math.PI / 2).translate(this.o.map.size.w / 2, 0, this.o.map.size.h / 2), far);
    this.scene.add(grid, farMesh);
    this.farWaterMat = far;
    return near;
  }

  private buildPiers(): void {
    const deck = new THREE.MeshStandardMaterial({ color: '#b9b2a4', roughness: 0.9 });
    for (const a of this.o.map.areas.filter((x) => x.kind === 'pier')) {
      const s = new THREE.Shape(a.points.map(([x, y]) => new THREE.Vector2(x, -y)));
      const g = new THREE.ExtrudeGeometry(s, { depth: 3.2, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, deck);
      m.position.y = -1.6;
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  private buildRocks(): void {
    const mat = new THREE.MeshStandardMaterial({ color: '#7d776b', roughness: 0.95, flatShading: true });
    for (const a of this.o.world.areas.filter((x) => x.kind === 'rock')) {
      const xs = a.points.map((p) => p[0]), ys = a.points.map((p) => p[1]);
      const cx = xs.reduce((s, v) => s + v, 0) / xs.length, cz = ys.reduce((s, v) => s + v, 0) / ys.length;
      const r = Math.max(...a.points.map(([x, y]) => Math.hypot(x - cx, y - cz)));
      for (let k = 0; k < 5; k++) {
        const ang = hash2(k, Math.round(cx)) * Math.PI * 2, d = k === 0 ? 0 : r * 0.45 * hash2(Math.round(cz), k);
        const s = r * (k === 0 ? 0.75 : 0.4 + 0.25 * hash2(k, 7));
        const g = new THREE.DodecahedronGeometry(s, 1);
        const p = g.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.8 + hash2(i, k) * 0.4), p.getY(i) * (0.5 + hash2(k, i) * 0.3), p.getZ(i) * (0.8 + hash2(i + 3, k) * 0.4));
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, mat);
        m.position.set(cx + Math.cos(ang) * d, s * 0.25, cz + Math.sin(ang) * d);
        m.rotation.y = ang;
        m.castShadow = m.receiveShadow = true;
        this.scene.add(m);
        this.procRocks.push(m);
        this.natureItems.push({ kind: 'rock', x: m.position.x, y: -s * 0.3, z: m.position.z, height: s * 1.25, widen: 1.3, rot: ang, pick: hash2(k, Math.round(cx + cz)), tint: 0.8 + hash2(k + 9, Math.round(cz)) * 0.3 });
      }
    }
  }

  /** Yolda kalmış tekneler (yan yatmış, tehlike feneri) ve kaya adacıkta deniz fenerleri (D-12). */
  private wrecks: { g: THREE.Group; x: number; z: number; ph: number }[] = [];
  private beams: THREE.Mesh[] = [];

  private buildProps(): void {
    for (const [i, p] of (this.o.map.props ?? []).entries()) {
      if (p.type === 'wreck') {
        const id = p.shipId ?? 'fishing';
        const [L, B] = id === 'fishing' ? [14, 4.6] : [8, 2.8];
        const g = new THREE.Group();
        const model = buildShipModel({ id, dimensions: { length: L, beam: B } } as ShipConfig);
        // terk edilmiş görünüm: soluk renk, yana yatık, baş hafif aşağıda
        model.traverse((o) => {
          const mm = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if ((o as THREE.Mesh).isMesh && mm && 'color' in mm && !o.userData.glow) {
            const c = mm.clone();
            c.color.lerp(new THREE.Color('#6b5d4f'), 0.35);
            (o as THREE.Mesh).material = c;
          }
        });
        model.rotation.z = 0.16;
        model.rotation.x = -0.05;
        g.add(model);
        // tehlike feneri (gece çakar) ve ıssız tekne işareti: turuncu can simidi
        const lamp = glowSprite(0xff8a2a, 3.4);
        lamp.position.set(0, B * 0.9 + 1.4, 0);
        lamp.userData.flash = 6;
        g.add(lamp);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.12, 6, 16), new THREE.MeshStandardMaterial({ color: '#ff6a1a', roughness: 0.6 }));
        ring.rotation.x = Math.PI / 2;
        ring.position.set(B * 0.9, 0.12, L * 0.1);
        g.add(ring);
        g.position.set(p.x, -0.15, p.y);
        g.rotation.y = -((p.headingDeg ?? 0) * Math.PI) / 180;
        this.scene.add(g);
        this.wrecks.push({ g, x: p.x, z: p.y, ph: i * 1.7 });
      } else {
        const g = new THREE.Group();
        const white = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.6 });
        const red = new THREE.MeshStandardMaterial({ color: '#c8362b', roughness: 0.6 });
        const H = 14, base = 3;
        for (let k = 0; k < 5; k++) {
          const r0 = 2 - (k / 5) * 0.7, r1 = 2 - ((k + 1) / 5) * 0.7;
          const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, H / 5, 16), k % 2 ? red : white);
          seg.position.y = base + (H / 5) * (k + 0.5);
          seg.castShadow = true;
          g.add(seg);
        }
        const gallery = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.3, 16), new THREE.MeshStandardMaterial({ color: '#2b2f33' }));
        gallery.position.y = base + H + 0.15;
        const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.6, 12), new THREE.MeshStandardMaterial({ color: '#fff3b0', emissive: '#ffd36b', emissiveIntensity: 0.7, roughness: 0.2 }));
        lantern.position.y = base + H + 1.1;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.3, 12), red);
        cap.position.y = base + H + 2.55;
        g.add(gallery, lantern, cap);
        const lamp = glowSprite(0xfff1c0, 9);
        lamp.position.y = base + H + 1.1;
        lamp.userData.flash = 2.5;
        g.add(lamp);
        // dönen ışık huzmesi (gece)
        const beamGeo = new THREE.ConeGeometry(9, 140, 16, 1, true);
        beamGeo.translate(0, -70, 0);
        beamGeo.rotateZ(Math.PI / 2);
        const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: '#fff4c8', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        beam.position.y = base + H + 1.1;
        g.add(beam);
        this.beams.push(beam);
        g.position.set(p.x, 0, p.y);
        this.scene.add(g);
      }
    }
  }

  private shore: ShorePlan | null = null;
  private shoreWindows: THREE.MeshStandardMaterial | null = null;

  /** Sahil evleri, küçük iskeleler, kayıklar ve kıyı kayaları (D-98); yalnız görüntü. */
  private buildShoreDetails(): void {
    const seed = [...this.o.level.id].reduce((a, ch) => (a * 33 + ch.charCodeAt(0)) % 2147483647, 5381);
    this.shore = planShore(this.field, seed);
    const v = buildShore(this.shore);
    this.shoreWindows = v.windows;
    for (const o of v.objects) this.scene.add(o);
    for (const r of this.shore.rocks) this.natureItems.push({ kind: 'rock', x: r.x, y: r.y - r.size * 0.3, z: r.z, height: r.size * 1.1, widen: 1.2, rot: r.rot, pick: r.pick, tint: 0.85 + r.pick * 0.3 });
  }

  /** Evin üstünde ağaç bitmesin. */
  private nearHouse(x: number, z: number, d: number): boolean {
    return !!this.shore?.houses.some((h) => Math.hypot(h.x - x, h.z - z) < d);
  }

  private buildTrees(): void {
    const f = this.field;
    const pts: [number, number, number, number][] = [];
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const W = this.o.map.size.w, H = this.o.map.size.h;
    const limit = Math.min(2400, Math.round((W * H) / 300));
    for (let k = 0; k < limit * 12 && pts.length < limit; k++) {
      const x = f.originX + rnd() * (f.cols - 1) * f.cell, z = f.originZ + rnd() * (f.rows - 1) * f.cell;
      const h = heightAt(f, x, z);
      if (h < 2.2 || h > 18) continue;
      const gx = heightAt(f, x + 2, z) - heightAt(f, x - 2, z), gz = heightAt(f, x, z + 2) - heightAt(f, x, z - 2);
      if (Math.hypot(gx, gz) / 4 > 0.7 || fbm(x * 0.03, z * 0.03, 3) < 0.48 || this.nearHouse(x, z, 9)) continue;
      pts.push([x, h, z, 0.75 + rnd() * 0.6]);
    }
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.7, 1).scale(1, 1.25, 1), new THREE.MeshStandardMaterial({ color: '#2f5a2a', roughness: 1 }), pts.length);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.4, 2.2, 5), new THREE.MeshStandardMaterial({ color: '#5a3d22' }), pts.length);
    const q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), tint = new THREE.Color();
    pts.forEach(([x, h, z, s], i) => {
      sc.set(s, s, s);
      p.set(x, h + 4.4 * s, z);
      crowns.setMatrixAt(i, this.m4.compose(p, q, sc));
      crowns.setColorAt(i, tint.set('#2f5a2a').multiplyScalar(0.8 + hash2(i, 3) * 0.45));
      p.set(x, h + 1.0 * s, z);
      trunks.setMatrixAt(i, this.m4.compose(p, q, sc));
    });
    crowns.castShadow = trunks.castShadow = true;
    this.scene.add(crowns, trunks);
    this.procTrees.push(crowns, trunks);
    // D-41: gerçek modeller için aynı yerler; yükseklerde ve kuzey yamaçlarda çam
    pts.forEach(([x, h, z, sz], i) => {
      const pine = h > 9 || fbm(x * 0.011 + 7, z * 0.011, 2) > 0.56;
      this.natureItems.push({ kind: pine ? 'pine' : 'tree', x, y: h - 0.2, z, height: (pine ? 10 : 9) * sz, rot: hash2(i, 5) * Math.PI * 2, pick: hash2(i, 11), tint: 0.82 + hash2(i, 3) * 0.3 });
    });
    // çalı, çim ve eğrelti: kıyıya yakın alçak arazide
    let seed2 = 71;
    const rnd2 = () => (seed2 = (seed2 * 16807) % 2147483647) / 2147483647;
    const limitU = Math.min(1400, Math.round((W * H) / 450));
    let n = 0;
    for (let k = 0; k < limitU * 10 && n < limitU; k++) {
      const x = f.originX + rnd2() * (f.cols - 1) * f.cell, z = f.originZ + rnd2() * (f.rows - 1) * f.cell;
      const h = heightAt(f, x, z);
      if (h < 1.3 || h > 12) continue;
      const gx = heightAt(f, x + 2, z) - heightAt(f, x - 2, z), gz = heightAt(f, x, z + 2) - heightAt(f, x, z - 2);
      if (Math.hypot(gx, gz) / 4 > 0.8 || this.nearHouse(x, z, 6)) continue;
      const r = rnd2();
      const kind: 'grass' | 'bush' | 'fern' = h < 4 ? (r < 0.75 ? 'grass' : 'bush') : r < 0.45 ? 'bush' : r < 0.75 ? 'fern' : 'grass';
      const height = kind === 'grass' ? 1.1 + rnd2() * 0.8 : kind === 'bush' ? 1.4 + rnd2() * 1.2 : 0.7 + rnd2() * 0.4;
      this.natureItems.push({ kind, x, y: h - 0.1, z, height, widen: kind === 'grass' ? 1.4 : 1, rot: rnd2() * Math.PI * 2, pick: rnd2(), tint: 0.85 + rnd2() * 0.25 });
      n++;
    }
  }

  /** Doğa modelleri yüklenince (D-41) basit ağaç ve kayaların yerine geçer. */
  private mountNature(): void {
    void loadNature().then((lib) => {
      if (!lib || this.natureMounted) return;
      this.natureMounted = true;
      for (const o of [...this.procTrees, ...this.procRocks]) {
        this.scene.remove(o);
        (o as THREE.Mesh).geometry?.dispose();
      }
      this.procTrees = [];
      this.procRocks = [];
      setLeafGlow(lib, this.night);
      for (const o of buildNature(lib, this.natureItems)) {
        o.userData.casts = o.castShadow;
        o.castShadow = o.castShadow && this.foliageShadow;
        this.foliage.push(o);
        this.scene.add(o);
      }
    });
  }

  /** Erişilebilirlik ayarı oyun sırasında değişince (D-70). */
  setColorBlind(on: boolean): void {
    this.o.colorBlind = on;
    for (const m of this.cbMarks) m.visible = on;
  }

  private buildBuoy(b: Buoy): void {
    const g = new THREE.Group();
    const std = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 });
    const body = (c: string) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 2, 12), std(c)); m.position.y = 0.6; g.add(m); };
    const band = (c: string, y: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.6, 12), std(c)); m.position.y = y; g.add(m); };
    const cone = (up: boolean, y: number) => { const m = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.8, 10), std('#111')); m.position.y = y; if (!up) m.rotation.x = Math.PI; g.add(m); };
    const pole = () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.6), std('#333')); m.position.y = 2.2; g.add(m); };
    switch (b.type) {
      case 'port': body('#d62828'); { const t = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), std('#d62828')); t.position.y = 2.2; g.add(t); } break;
      case 'starboard': body('#2a9d8f'); { const t = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.1, 10), std('#2a9d8f')); t.position.y = 2.2; g.add(t); } break;
      case 'safe_water': body('#f4f1ea'); band('#d62828', 0.6); { const t = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), std('#d62828')); t.position.y = 2.2; g.add(t); } break;
      case 'isolated_danger': body('#111'); band('#d62828', 0.7); pole(); { for (const y of [2.6, 3.3]) { const t = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), std('#111')); t.position.y = y; g.add(t); } } break;
      default: {
        body('#ffd60a');
        pole();
        const t = b.type;
        if (t === 'north' || t === 'west') band('#111', 1.2);
        if (t === 'south' || t === 'west') band('#111', 0.1);
        if (t === 'east') band('#111', 0.6);
        if (t === 'north') { cone(true, 2.7); cone(true, 3.4); }
        else if (t === 'south') { cone(false, 2.7); cone(false, 3.4); }
        else if (t === 'east') { cone(true, 3.4); cone(false, 2.7); }
        else { cone(false, 3.4); cone(true, 2.7); }
      }
    }
    // fener (gece): IALA renkleri — iskele kırmızı, sancak yeşil, diğerleri beyaz; çakar
    const lc = b.type === 'port' ? 0xff3344 : b.type === 'starboard' ? 0x33ff88 : b.type === 'isolated_danger' ? 0xffffff : 0xfff3c4;
    if (b.type === 'port' || b.type === 'starboard') {
      const mk = shapeSprite(b.type === 'port' ? 'square' : 'triangle');
      mk.position.y = 5.2;
      mk.visible = !!this.o.colorBlind;
      g.add(mk);
      this.cbMarks.push(mk);
    }
    const lamp = glowSprite(lc, 3.2);
    lamp.position.y = 3.3;
    lamp.userData.flash = b.type === 'port' || b.type === 'starboard' ? 4 : b.type === 'safe_water' ? 10 : 1;
    g.add(lamp);
    g.position.set(b.x, 0, b.y);
    g.traverse((o) => { if (!o.userData.glow) o.castShadow = true; });
    this.scene.add(g);
    this.buoyGroups.push(g);
  }

  /**
   * Harita sınırı boyunca, kenardan 6 m içeride her ~42 m'de bir sarı "X" tepelikli özel işaret
   * şamandırası (IALA özel işaret). Karada/iskelede olanlar atlanır. Tek InstancedMesh grubu.
   */
  private buildEdgeBuoys(): void {
    const w = this.o.world, W = w.width, H = w.height, IN = 6, STEP = 42;
    const pts: { x: number; z: number }[] = [];
    const add = (x: number, z: number) => {
      if (w.depthAt(x, z) < 1.5) return;
      const hit = w.hardHit(x, z);
      if (hit && hit.kind !== 'edge') return;
      pts.push({ x, z });
    };
    const nx = Math.max(1, Math.round((W - 2 * IN) / STEP)), nz = Math.max(1, Math.round((H - 2 * IN) / STEP));
    for (let i = 0; i <= nx; i++) { const x = IN + ((W - 2 * IN) * i) / nx; add(x, IN); add(x, H - IN); }
    for (let j = 1; j < nz; j++) { const z = IN + ((H - 2 * IN) * j) / nz; add(IN, z); add(W - IN, z); }
    if (pts.length === 0) return;
    const yellow = new THREE.MeshStandardMaterial({ color: '#ffcc00', roughness: 0.45, emissive: '#5a4300', emissiveIntensity: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: '#2b2b2b', roughness: 0.6 });
    const M = (x: number, y: number, z: number, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(1, 1, 1));
    const defs: [THREE.BufferGeometry, THREE.Material, THREE.Matrix4][] = [
      [new THREE.CylinderGeometry(0.85, 1.05, 2, 10), yellow, M(0, 0.6, 0)],
      [new THREE.CylinderGeometry(0.07, 0.07, 1.4, 5), dark, M(0, 2.2, 0)],
      [new THREE.BoxGeometry(1.1, 0.22, 0.22), yellow, M(0, 3.0, 0, Math.PI / 4)],
      [new THREE.BoxGeometry(1.1, 0.22, 0.22), yellow, M(0, 3.0, 0, -Math.PI / 4)],
    ];
    const parts = defs.map(([geo, mat, local]) => {
      const mesh = new THREE.InstancedMesh(geo, mat, pts.length);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      return { mesh, local };
    });
    this.edgeBuoys = { pts, parts, mat: yellow };
  }

  private buildGoal(): THREE.Group {
    const z = this.o.level.goal.zone;
    const g = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.9, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(z.radius - Math.max(0.6, z.radius * 0.06), z.radius, 72).rotateX(-Math.PI / 2), ringMat);
    ring.position.y = 0.15;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(z.radius, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.12, depthWrite: false }));
    disc.position.y = 0.12;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(z.radius * 0.08, z.radius * 0.08, z.radius * 2.5, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = z.radius * 1.25;
    g.add(ring, disc, beam);
    const goal = this.o.level.goal;
    if (goal.type === 'dock') {
      const L = z.radius * 1.2;
      const shape = new THREE.Shape([new THREE.Vector2(0, L / 2), new THREE.Vector2(L * 0.22, L * 0.15), new THREE.Vector2(L * 0.08, L * 0.15), new THREE.Vector2(L * 0.08, -L / 2), new THREE.Vector2(-L * 0.08, -L / 2), new THREE.Vector2(-L * 0.08, L * 0.15), new THREE.Vector2(-L * 0.22, L * 0.15)]);
      const arrow = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.55, depthWrite: false }));
      arrow.rotation.y = -(goal.headingDeg * Math.PI) / 180;
      arrow.position.y = 0.2;
      g.add(arrow);
    }
    g.position.set(z.x, 0, z.y);
    this.scene.add(g);
    return g;
  }

  private emitWake(x: number, z: number, heading: number, speed: number, cfg: ShipConfig): void {
    const L = cfg.dimensions.length, B = cfg.dimensions.beam;
    const speedN = Math.min(1, speed / cfg.movement.maxSpeed);
    const f = headingVec(heading);
    const rt = { x: -f.y, y: f.x };
    for (const side of [-1, 0, 1]) {
      const d = this.wakeData[(this.wakeHead = (this.wakeHead + 1) % this.wakeData.length)]!;
      const back = side === 0 ? L * 0.52 : L * 0.2;
      d.x = x - f.x * back + rt.x * side * B * 0.42;
      d.z = z - f.y * back + rt.y * side * B * 0.42;
      d.vx = rt.x * side * 0.9 * speedN * Math.sqrt(B / 3);
      d.vz = rt.y * side * 0.9 * speedN * Math.sqrt(B / 3);
      d.age = 0;
      d.s = (side === 0 ? 0.38 : 0.22) * B * Math.min(1, Math.sqrt(8 / L) * 1.6);
      d.k = 0.35 + 0.65 * speedN;
      d.life = 3.2 * Math.max(1, Math.sqrt(L / 8));
      d.grow = 0.25 * B * Math.min(1, Math.sqrt(8 / L) * 1.4);
      d.fade = Math.min(1, Math.sqrt(14 / L));
    }
  }

  private buildWake(): THREE.InstancedMesh {
    const N = 520;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // D-105: iz, su yüzeyiyle aynı dalgaya biner; yoksa yükselen dalganın altında kalıp yanıp sönüyordu
      uniforms: Object.fromEntries(['uH', 'uOrigin', 'uSize', 'uTime', 'uWDX', 'uWDZ', 'uWK', 'uWW', 'uWA', 'uWP'].map((k) => [k, this.waterMat.uniforms[k]!])),
      vertexShader: WAKE_VERT,
      fragmentShader: WAKE_FRAG,
    });
    const mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2), mat, N);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < N; i++) {
      this.wakeData.push({ x: 0, z: 0, vx: 0, vz: 0, age: 99, s: 1, k: 0, life: 1, grow: 0, fade: 1 });
      mesh.setColorAt(i, this.col.setRGB(0, 0, 0));
    }
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  private buildRain(): { lines: THREE.LineSegments; pos: Float32Array } {
    const N = 1600;
    const pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      this.rainSeed[i * 3] = (hash2(i, 1) - 0.5) * 2;
      this.rainSeed[i * 3 + 1] = hash2(i, 2);
      this.rainSeed[i * 3 + 2] = (hash2(i, 3) - 0.5) * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#dfe8ee', transparent: true, opacity: 0.45 }));
    lines.frustumCulled = false;
    lines.visible = false;
    this.scene.add(lines);
    return { lines, pos };
  }

  // ---------------- Çalışma ----------------

  resize(w: number, h: number): void {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.rig.configure(this.o.map.size.w, this.o.map.size.h, this.o.ship.dimensions.length, { width: w, height: h }, this.rig.mode ? this.rig.target : { x: 0, y: 0 });
  }

  configureFor(m: Mission, w: number, h: number): void {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.rig.configure(this.o.map.size.w, this.o.map.size.h, this.o.ship.dimensions.length, { width: w, height: h }, m.state.pos);
  }

  /** Görsel güncelleme (sabit adımdan bağımsız). alpha: önceki ve şimdiki fizik durumu arası. */
  update(dt: number, m: Mission, alpha: number): void {
    this.time += dt;
    const s = m.state, p = m.prevState, ship = this.o.ship;
    const x = p.pos.x + (s.pos.x - p.pos.x) * alpha;
    const z = p.pos.y + (s.pos.y - p.pos.y) * alpha;
    let dh = s.headingDeg - p.headingDeg;
    if (dh > 180) dh -= 360;
    if (dh < -180) dh += 360;
    const heading = p.headingDeg + dh * alpha;
    const B = ship.dimensions.beam, L = ship.dimensions.length;
    const speedN = Math.abs(s.u) / ship.movement.maxSpeed;
    const wave = WAVE[m.weather.keyframe.waveState] ?? 1;
    // Gemi pozu: dalga (su yüzeyiyle aynı alan), dümen yatması, baş kalkışı, su alma
    const field = waveField(m.weather.keyframe.waveState, m.weather.windFromDeg);
    const wm = shipWaveMotion(field, x, z, heading, L, B, m.time, shoalFactor(this.o.world.depthAt(x, z)));
    const kk = 1 - Math.exp(-dt / (0.12 + L / 80));
    this.pose.heave += (wm.heave - this.pose.heave) * kk;
    this.pose.pitch += (wm.pitch - this.pose.pitch) * kk;
    this.pose.roll += (wm.roll - this.pose.roll) * kk;
    const sm = this.shipModel;
    sm.position.set(x, this.pose.heave - s.flood * ship.draft * 0.6, z);
    sm.rotation.y = -(heading * Math.PI) / 180;
    const listSide = s.hp.port < s.hp.starboard ? -1 : 1;
    // rotation.z pozitif = iskeleye yatma; roll pozitif = sancağa
    sm.rotation.z = -this.pose.roll + (-s.rudderDeg / 35) * 0.1 * speedN * Math.min(1, 14 / L) - listSide * s.flood * 0.12;
    sm.rotation.x = this.pose.pitch + 0.025 * speedN * Math.min(1, 14 / L) - (s.hp.bow < ship.hpByZone.bow ? 1 : 0) * s.flood * 0.06;

    // Dümen suyu
    this.wakeTimer += dt;
    if (Math.abs(s.u) > 0.3 && this.wakeTimer > 0.09) {
      this.wakeTimer = 0;
      this.emitWake(x, z, heading, Math.abs(s.u), ship);
    }

    // Trafik gemileri: konum, dalga pozu, dümen suyu
    for (const v of this.npcViews) {
      const n = v.npc, ns = n.state, np = n.prevState, nc = n.cfg;
      const nx = np.pos.x + (ns.pos.x - np.pos.x) * alpha;
      const nz = np.pos.y + (ns.pos.y - np.pos.y) * alpha;
      let ndh = ns.headingDeg - np.headingDeg;
      if (ndh > 180) ndh -= 360;
      if (ndh < -180) ndh += 360;
      const nh = np.headingDeg + ndh * alpha;
      const nL = nc.dimensions.length, nB = nc.dimensions.beam;
      const nm = shipWaveMotion(field, nx, nz, nh, nL, nB, m.time, shoalFactor(this.o.world.depthAt(nx, nz)));
      const nk = 1 - Math.exp(-dt / (0.12 + nL / 80));
      v.pose.heave += (nm.heave - v.pose.heave) * nk;
      v.pose.pitch += (nm.pitch - v.pose.pitch) * nk;
      v.pose.roll += (nm.roll - v.pose.roll) * nk;
      const nsp = Math.abs(ns.u) / nc.movement.maxSpeed;
      v.model.position.set(nx, v.pose.heave, nz);
      v.model.rotation.y = -(nh * Math.PI) / 180;
      v.model.rotation.z = -v.pose.roll + (-ns.rudderDeg / 35) * 0.1 * nsp * Math.min(1, 14 / nL);
      v.model.rotation.x = v.pose.pitch + 0.025 * nsp * Math.min(1, 14 / nL);
      v.wakeT += dt;
      if (Math.abs(ns.u) > 0.3 && v.wakeT > 0.12) {
        v.wakeT = 0;
        this.emitWake(nx, nz, nh, Math.abs(ns.u), nc);
      }
    }

    this.wakeData.forEach((d, i) => {
      d.age += dt;
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      const k = d.age < d.life ? 1 - d.age / d.life : 0;
      const sc = (d.s + d.age * d.grow) * (k > 0 ? 1 : 0.0001);
      this.m4.makeScale(sc, 1, sc).setPosition(d.x, 0.06, d.z);
      this.wake.setMatrixAt(i, this.m4);
      this.wake.setColorAt(i, this.col.setRGB(k * k * 0.32 * d.k * d.fade, 0, 0));
    });
    this.wake.instanceMatrix.needsUpdate = true;
    if (this.wake.instanceColor) this.wake.instanceColor.needsUpdate = true;

    this.marine.update(m.time, dt, x, z, heading, wave, Math.abs(s.u), this.rig.yaw, m.ship.dimensions.length, m.ship.dimensions.beam);

    // Şamandıralar, hedef
    this.buoyGroups.forEach((g) => {
      const bm = shipWaveMotion(field, g.position.x, g.position.z, 0, 2, 2, m.time, shoalFactor(this.o.world.depthAt(g.position.x, g.position.z)));
      g.position.y = bm.heave;
      g.rotation.z = -bm.roll * 0.8;
      g.rotation.x = bm.pitch * 2;
      const sc = Math.min(4, Math.max(1.3, this.rig.distance / 110));
      g.scale.setScalar(sc);
    });
    if (this.edgeBuoys) {
      const sc = Math.min(4, Math.max(1.3, this.rig.distance / 110));
      const base = new THREE.Matrix4(), out = new THREE.Matrix4();
      const scl = new THREE.Vector3(sc, sc, sc), q = new THREE.Quaternion();
      this.edgeBuoys.pts.forEach((p, i) => {
        const h = waveHeight(field, p.x, p.z, m.time);
        base.compose(new THREE.Vector3(p.x, h * 0.8, p.z), q, scl);
        for (const part of this.edgeBuoys!.parts) part.mesh.setMatrixAt(i, out.multiplyMatrices(base, part.local));
      });
      for (const part of this.edgeBuoys.parts) part.mesh.instanceMatrix.needsUpdate = true;
      // gece kendinden aydınlık (fosforlu sarı) görünsün — her şamandıraya ayrı ışık koymadan
      this.edgeBuoys.mat.emissiveIntensity = 0.5 + this.night * 2.2;
    }
    if (this.shoreWindows) this.shoreWindows.emissiveIntensity = this.night > 0.2 ? 1.1 * this.night + 0.3 : 0;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 3);
    (this.goal.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = 0.55 + 0.4 * pulse;

    // Hava: gökyüzü, sis, dalga, yağmur; gece/alacakaranlık (Faz 4)
    const w = m.weather;
    const night = this.night;
    const target = new THREE.Color(SKY[w.keyframe.type] ?? SKY.clear).lerp(NIGHT_SKY, night * 0.92);
    this.skyColor.lerp(target, Math.min(1, dt * 0.6));
    (this.scene.background as THREE.Color).copy(this.skyColor);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(this.skyColor);
    const D = this.rig.distance;
    const vis = Math.max(120, w.visibilityMeters);
    fog.near = D * 0.85 + Math.min(vis, D * 2.5) * 0.1;
    fog.far = D + Math.min(vis, D * 3.2);
    const u = this.waterMat.uniforms;
    u.uTime!.value = m.time;
    this.setWaveUniforms(field);
    // yakın dalga ızgarası kamerayı izler; hücreye oturtulur ki yüzey "kaymasın"
    const gsize = Math.max(320, this.rig.distance * 3.6);
    const cellSz = gsize / 220;
    const gc = u.uGridCenter!.value as THREE.Vector2;
    const fw = this.rig.forward;
    gc.set(Math.round((this.rig.target.x + fw.x * this.rig.distance * 0.35) / cellSz) * cellSz, Math.round((this.rig.target.y + fw.y * this.rig.distance * 0.35) / cellSz) * cellSz);
    u.uGridSize!.value = gsize;
    u.uWave!.value += (wave - u.uWave!.value) * Math.min(1, dt * 0.5);
    (u.uSky!.value as THREE.Color).copy(this.skyColor);
    this.skyDome.setWeather(w.keyframe.type, this.skyColor, Math.min(1, dt * 0.4));
    this.skyDome.update(m.time, this.camera.position);
    const wl = this.skyDome.waterLight(new THREE.Vector3(0.35, 0.42, -0.84));
    (u.uSun!.value as THREE.Vector3).copy(wl.dir);
    (u.uSunCol!.value as THREE.Vector3).copy(wl.col);
    u.uDay!.value = wl.day;
    u.uCov!.value = wl.cover;
    u.uStorm!.value = wl.storm;
    if (this.farWaterMat) {
      const fu = this.farWaterMat.uniforms;
      for (const k of ['uDay', 'uCov', 'uStorm']) fu[k]!.value = u[k]!.value;
    }
    if (m.time - this.skyCubeT > 1 || m.time < this.skyCubeT) {
      this.skyCubeT = m.time;
      this.skyCubeCam.position.set(this.camera.position.x, 2, this.camera.position.z);
      this.skyCubeCam.updateMatrixWorld();
      this.skyCubeCam.update(this.renderer, this.scene);
    }
    (u.uFogColor!.value as THREE.Color).copy(this.skyColor);
    u.uFogNear!.value = fog.near;
    u.uFogFar!.value = fog.far;
    if (this.farWaterMat) {
      const fu = this.farWaterMat.uniforms;
      for (const k of ['uTime', 'uGridSize', 'uFogNear', 'uFogFar', 'uWave', 'uLight']) fu[k]!.value = u[k]!.value;
      (fu.uGridCenter!.value as THREE.Vector2).copy(gc);
    }
    const dim = w.keyframe.type === 'storm' ? 0.45 : w.keyframe.type === 'rain' ? 0.7 : w.keyframe.type === 'fog' ? 0.75 : 1;
    // gece: güneş yerine soluk mavi ay ışığı
    this.sun.intensity += (3.0 * dim * (1 - night * 0.86) - this.sun.intensity) * Math.min(1, dt);
    this.sun.color.set(night > 0.5 ? '#9fb6ff' : night > 0.2 ? '#ffb27a' : '#ffe2b0');
    this.hemi.color.copy(this.skyColor);
    this.hemi.intensity = 0.75 * (1 - night * 0.55);
    u.uLight!.value = 1 - night * 0.74;
    // fener haleleri: gece görünür; uzaktan da seçilsin diye kamera mesafesiyle büyür; şamandıralar çakar
    const gk = Math.min(3, Math.max(1, D / 110));
    for (const sp of this.glows) {
      const flash = sp.userData.flash as number | undefined;
      const on = flash ? (this.time * flash) % 4 < (flash >= 4 ? 1.2 : 0.6) : true;
      (sp.material as THREE.SpriteMaterial).opacity = Math.min(1, night * 1.2) * (on ? 0.9 : 0.06);
      sp.scale.setScalar((sp.userData.base as number) * gk * (0.6 + 0.4 * night));
    }
    const lit = night > 0.2;
    if (lit !== this.lampsLit) {
      this.lampsLit = lit;
      for (const l of this.lamps) {
        const c = new THREE.Color(l.userData.navLamp as number);
        (l.material as THREE.MeshBasicMaterial).color.copy(lit ? c : c.multiplyScalar(0.18).lerp(new THREE.Color('#1a2228'), 0.55));
      }
    }
    for (const b of this.beams) {
      b.rotation.y = this.time * 0.9;
      (b.material as THREE.MeshBasicMaterial).opacity = 0.16 * night;
    }
    for (const wk of this.wrecks) {
      const h = waveHeight(field, wk.x, wk.z, m.time);
      wk.g.position.y = -0.15 + h * 0.6;
      wk.g.rotation.z = Math.sin(m.time * 0.7 + wk.ph) * 0.03;
    }

    // Dümen simidi (kokpit konsolunda) dümen açısıyla döner
    const wheel = sm.userData.wheel as THREE.Object3D | undefined;
    if (wheel) wheel.rotation.z = (s.rudderDeg / 35) * Math.PI * 1.25;
    // gaz kolu komuta göre öne (ileri) / arkaya (geri) yatar (D-27)
    const thr = sm.userData.throttle as THREE.Object3D | undefined;
    if (thr) thr.rotation.x += (-this.throttlePos * 0.14 - thr.rotation.x) * Math.min(1, dt * 10);

    // Kamera
    this.rig.update({ x, y: z }, heading, s.u, dt);
    if (m.lastImpactAt > this.lastImpactSeen && m.lastImpactAt <= m.time) {
      this.lastImpactSeen = m.lastImpactAt;
      this.shake = 0.5;
    }
    this.shake = Math.max(0, this.shake - dt);
    const helm = sm.userData.helm as { x: number; y: number; z: number } | undefined;
    const cockpit = this.rig.view === 'cockpit' && !!helm;
    if (cockpit !== this.cockpitOn) {
      this.cockpitOn = cockpit;
      // kokpitte yakın kırpma düzlemi küçülür, görüş açısı genişler; kendi fenerlerimizin halesi gizlenir
      this.camera.near = cockpit ? 0.12 : 1;
      this.camera.fov = cockpit ? COCKPIT_FOV : FOV_DEG;
      this.camera.updateProjectionMatrix();
      sm.traverse((o) => { if (o.userData.glow || o.userData.navLamp !== undefined) o.visible = !cockpit; });
      const shell = sm.userData.shell as THREE.Object3D | undefined;
      if (shell) shell.visible = cockpit;
      // D-47: kokpitte teknenin göz hizası üstündeki parçaları (tavan, tente, üst kat) kesilir: ekran hep açık görüş
      this.renderer.localClippingEnabled = cockpit;
      sm.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || o.userData.cockpitOnly) return;
        for (const mt of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          mt.clippingPlanes = cockpit ? [this.cockpitClip] : null;
          mt.needsUpdate = true;
        }
      });
      const cap = sm.userData.captain as THREE.Object3D | undefined;
      if (cap) cap.visible = !cockpit;
      // kokpitte ekrandaki dokunmatik dümen tek dümen olarak kalır; 3D dümen üst üste binmesin (D-76)
      const w3 = sm.userData.wheel as THREE.Object3D | undefined;
      if (w3) w3.visible = !cockpit;
    }
    if (cockpit && helm) {
      // Göz: dümen başı; geminin baş-kıç/yalpa hareketiyle birlikte sallanır
      sm.updateMatrixWorld();
      // D-37: dümen yanda olsa da bakış teknenin orta hattından (ekran açısı ortadan)
      const eye = new THREE.Vector3(helm.x, helm.y, helm.z).applyMatrix4(sm.matrixWorld);
      const look = new THREE.Vector3(helm.x, helm.y - 5.6, helm.z - 30).applyMatrix4(sm.matrixWorld); // ~10° aşağı
      const up = new THREE.Vector3(0, 1, 0).transformDirection(sm.matrixWorld);
      const cut = new THREE.Vector3(helm.x, helm.y + 0.12, helm.z).applyMatrix4(sm.matrixWorld);
      this.cockpitClip.normal.copy(up).negate();
      this.cockpitClip.constant = up.dot(cut);
      const sh = this.shake * 0.25;
      this.camera.position.set(eye.x + Math.sin(this.time * 60) * sh * 0.3, eye.y + Math.cos(this.time * 47) * sh * 0.2, eye.z);
      this.camera.up.copy(up);
      this.camera.lookAt(look);
    } else {
      const cp = this.rig.position();
      const sh = this.shake * 0.02 * D;
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(cp.x + Math.sin(this.time * 60) * sh, cp.y, cp.z + Math.cos(this.time * 47) * sh);
      this.camera.lookAt(this.rig.target.x, 0, this.rig.target.y);
    }
    // Gölge kamerası görünür alanı izler
    const span = D * 0.9;
    const sc = this.sun.shadow.camera;
    sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 1; sc.far = D * 4;
    sc.updateProjectionMatrix();
    // gölge ızgarası tekneye kilitli: kamera yumuşak izlerken ızgara tekneye göre kayarsa güvertede gölge titrer (D-105)
    const c = shadowCenter(x, z, this.rig.target.x, this.rig.target.y, (2 * span) / this.sun.shadow.mapSize.x);
    this.sun.position.set(c.x + SUN_DIR.x * D * 1.5, SUN_DIR.y * D * 1.5, c.z + SUN_DIR.z * D * 1.5);
    this.sun.target.position.set(c.x, 0, c.z);
    this.sun.target.updateMatrixWorld();

    const raining = (w.keyframe.type === 'rain' || w.keyframe.type === 'storm') && w.keyframe.intensity > 0;
    this.rain.visible = raining;
    if (raining) {
      const area = D * 0.9, top = D * 0.6;
      const N = this.rainSeed.length / 3;
      const n = Math.round(N * Math.min(1, 0.4 + w.keyframe.intensity));
      this.rain.geometry.setDrawRange(0, n * 2);
      const seed = this.rainSeed, arr = this.rainPos;
      const fall = (40 * dt) / top;
      const toRad = ((w.windFromDeg + 180) * Math.PI) / 180;
      const wx = Math.sin(toRad) * 0.8, wz = -Math.cos(toRad) * 0.8;
      for (let i = 0; i < n; i++) {
        let yy = seed[i * 3 + 1]! - fall;
        if (yy < 0) yy += 1;
        seed[i * 3 + 1] = yy;
        const bx = this.rig.target.x + seed[i * 3]! * area, by = yy * top, bz = this.rig.target.y + seed[i * 3 + 2]! * area;
        arr[i * 6] = bx; arr[i * 6 + 1] = by; arr[i * 6 + 2] = bz;
        arr[i * 6 + 3] = bx - wx; arr[i * 6 + 4] = by - 3; arr[i * 6 + 5] = bz - wz;
      }
      (this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  private setWaveUniforms(f: WaveField): void {
    for (const mat of [this.waterMat, this.farWaterMat]) {
      if (!mat) continue;
      const u = mat.uniforms;
      u.uWDX!.value = f.dirX; u.uWDZ!.value = f.dirZ; u.uWK!.value = f.k; u.uWW!.value = f.w; u.uWA!.value = f.a; u.uWP!.value = f.phi;
    }
  }

  render(): void {
    this.renderer.shadowMap.needsUpdate = true; // her karede: eski gölge ilerleyen teknede yanıp söner (D-105)
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Çizici paylaşılır (D-75), kapatılmaz. Geometri ve malzemeler biraz gecikmeli bırakılır: yeni bölüm aynı
   * gölgelendiricileri kullanacağı için programlar o arada önbellekten düşmez, yeniden derlenmez.
   */
  dispose(): void {
    this.mfdTex?.dispose();
    const { boatEnv, sun, scene, skyDome: sky, skyCube: cube } = this;
    const heights = this.waterMat.uniforms.uH!.value as THREE.Texture;
    setTimeout(() => {
      // Bölüme özel dokular ve gölge haritası çizici paylaşıldığı için kendiliğinden bırakılmaz (D-92)
      boatEnv?.dispose();
      heights.dispose();
      sun.dispose();
      sky.dispose();
      cube.dispose();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose?.();
        if (o.userData.cbMark) (o as THREE.Sprite).material.map?.dispose();
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.dispose();
        const mt = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mt)) mt.forEach((x) => x.dispose());
        else mt?.dispose?.();
      });
    }, 4000);
  }
}
