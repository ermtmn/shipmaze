import * as THREE from 'three';
import { fbm, hash2, vnoise } from '../core/noise';
import { headingVec } from '../core/math';
import type { Buoy, LevelConfig, MapConfig, ShipConfig } from '../data/types';
import type { Mission } from '../rules/mission';
import type { WorldMap } from '../world/map';
import { buildHeightField, heightAt, type HeightField } from '../world/terrain';
import { CameraRig, FOV_DEG } from './camera3d';
import { buildShipModel } from './ships3d';

/**
 * 3D sahne (karar D-01: gerçekçi, eğik kamera, kuzey yukarı). Harita verisinden üretilir;
 * su rengi fiziksel derinlik modelinden gelir. Oyun kuralları bu dosyaya bağlı değildir.
 */

const WATER_FRAG = /* glsl */ `
uniform sampler2D uH; uniform vec2 uOrigin; uniform vec2 uSize; uniform float uTime; uniform vec3 uSun;
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky; uniform vec3 uSand; uniform float uWave;
uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
varying vec3 vW;
float hh(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.-2.*f);
  float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5453), b=fract(sin(dot(i+vec2(1,0),vec2(127.1,311.7)))*43758.5453),
        c=fract(sin(dot(i+vec2(0,1),vec2(127.1,311.7)))*43758.5453), d=fract(sin(dot(i+vec2(1,1),vec2(127.1,311.7)))*43758.5453);
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float fbm2(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*hh(p); p=p*2.03+vec2(1.7,9.2); a*=.5;} return s/.9375; }
void main(){
  vec2 w = vW.xz;
  float h = texture2D(uH, (w - uOrigin) / uSize).r + (hh(w*0.35)-.5)*0.25;
  if (h > 0.5) discard;
  float depth = max(0., -h);
  vec2 q = w*0.11; float t = uTime; float e = 0.35;
  float n0 = fbm2(q + vec2(t*.05, t*.02)) + .6*fbm2(q*2.3 - vec2(t*.04, -t*.06));
  float nx = fbm2(q+vec2(e,0.) + vec2(t*.05, t*.02)) + .6*fbm2((q+vec2(e,0.))*2.3 - vec2(t*.04, -t*.06));
  float nz = fbm2(q+vec2(0.,e) + vec2(t*.05, t*.02)) + .6*fbm2((q+vec2(0.,e))*2.3 - vec2(t*.04, -t*.06));
  float amp = mix(1.6, 0.6, exp(-depth*.25)) * uWave;
  vec3 N = normalize(vec3(-(nx-n0)/e*amp*.12, 1., -(nz-n0)/e*amp*.12));
  vec3 V = normalize(cameraPosition - vW);
  vec3 L = normalize(uSun);
  float k = 1. - exp(-depth*0.23);
  vec3 col = mix(uShallow, uDeep, k);
  col *= 0.82 + 0.36*fbm2(w*0.012 + vec2(3.1, t*0.004));
  float see = exp(-depth*0.85);
  float c1 = fbm2(w*0.32 + vec2(t*.35, t*.2)), c2 = fbm2(w*0.32*1.27 - vec2(t*.28, -t*.31));
  float caust = pow(1. - abs(c1 - c2), 10.);
  vec3 bed = uSand * (0.75 + 0.5*hh(w*0.6)) + caust*0.55;
  col = mix(col, bed, see*0.78);
  float fres = 0.03 + 0.97*pow(1. - max(dot(N, V), 0.), 5.);
  col = mix(col, uSky, fres*0.38);
  float spec = pow(max(dot(reflect(-L, N), V), 0.), 160.);
  col += vec3(1.,.95,.85) * min(spec * 1.2, 0.5);
  col *= 0.88 + 0.2*n0;
  float foam = smoothstep(0.6, 0.0, depth) * (0.5 + 0.5*fbm2(w*0.35 + vec2(t*.4)));
  float band = sin(depth*5.5 - t*2.1 + fbm2(w*0.08)*5.);
  foam += smoothstep(0.86, 1.0, band) * smoothstep(1.3, 0.2, depth) * (0.3 + 0.7*fbm2(w*0.2 - t*.2));
  foam += smoothstep(0.78, 0.95, fbm2(w*0.05 + vec2(t*0.03, 0.))) * 0.25 * max(0., uWave - 1.);
  col = mix(col, vec3(0.95, 0.98, 1.0), clamp(foam, 0., 1.)*0.85);
  float d = length(cameraPosition - vW);
  col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, d));
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SKY: Record<string, string> = { clear: '#b7ccd4', rain: '#8d99a1', fog: '#c3c9cc', strong_wind: '#a9bcc6', rough_sea: '#9fb2bc', storm: '#5d6a72' };
const WAVE: Record<string, number> = { calm: 0.7, slight: 1, moderate: 1.4, rough: 1.9, very_rough: 2.4 };

export interface Scene3DOptions {
  canvas: HTMLCanvasElement;
  map: MapConfig;
  world: WorldMap;
  level: LevelConfig;
  ship: ShipConfig;
}

export class Scene3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly rig = new CameraRig();
  private o: Scene3DOptions;
  private field: HeightField;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private waterMat: THREE.ShaderMaterial;
  private shipModel: THREE.Group;
  private buoyGroups: THREE.Group[] = [];
  private goal: THREE.Group;
  private wake: THREE.InstancedMesh;
  private wakeData: { x: number; z: number; vx: number; vz: number; age: number; s: number; k: number }[] = [];
  private wakeHead = 0;
  private wakeTimer = 0;
  private rain: THREE.LineSegments;
  private rainPos: Float32Array;
  private rainSeed = new Float32Array(1600 * 3);
  private skyColor = new THREE.Color(SKY.clear);
  private time = 0;
  private shake = 0;
  private lastImpactSeen = -Infinity;
  private m4 = new THREE.Matrix4();
  private col = new THREE.Color();

  constructor(o: Scene3DOptions) {
    this.o = o;
    this.renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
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
    this.buildTrees();
    for (const b of o.map.buoys) this.buildBuoy(b);
    this.goal = this.buildGoal();
    this.shipModel = buildShipModel(o.ship);
    this.scene.add(this.shipModel);
    this.wake = this.buildWake();
    const r = this.buildRain();
    this.rain = r.lines;
    this.rainPos = r.pos;
  }

  // ---------------- Kurulum ----------------

  private buildTerrain(): void {
    const f = this.field;
    const w = (f.cols - 1) * f.cell, h = (f.rows - 1) * f.cell;
    const geo = new THREE.PlaneGeometry(w, h, f.cols - 1, f.rows - 1);
    geo.rotateX(-Math.PI / 2);
    geo.translate(f.originX + w / 2, 0, f.originZ + h / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const sand = new THREE.Color('#dccb9b'), g1 = new THREE.Color('#5a7a42'), g2 = new THREE.Color('#41612f'), forest = new THREE.Color('#28451f'), rock = new THREE.Color('#7d776b'), bed = new THREE.Color('#d4bf8f'), tmp = new THREE.Color();
    const ss = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
    const inRock = (x: number, z: number) => this.o.world.areas.some((a) => a.kind === 'rock' && x >= a.bounds.minX - 1 && x <= a.bounds.maxX + 1 && z >= a.bounds.minY - 1 && z <= a.bounds.maxY + 1);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      // PlaneGeometry köşe sırası ızgara ile aynı (satır = z)
      const hgt = f.heights[i]!;
      pos.setY(i, Math.max(hgt, -8));
      const gx = heightAt(f, x + f.cell, z) - heightAt(f, x - f.cell, z), gz = heightAt(f, x, z + f.cell) - heightAt(f, x, z - f.cell);
      const slope = Math.hypot(gx, gz) / (2 * f.cell);
      const n = fbm(x * 0.03, z * 0.03, 3), n2 = vnoise(x * 0.3, z * 0.3);
      tmp.copy(g1).lerp(g2, n).lerp(forest, ss(0.5, 0.62, n) * 0.75);
      tmp.lerp(rock, Math.max(ss(0.6, 1.0, slope), ss(14, 18, hgt), inRock(x, z) ? 1 : 0));
      tmp.lerp(sand, 1 - ss(0.6, 1.7, hgt));
      if (hgt < 0) tmp.copy(bed);
      tmp.multiplyScalar(0.9 + n2 * 0.2);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    mesh.receiveShadow = mesh.castShadow = true;
    this.scene.add(mesh);
  }

  private buildWater(): THREE.ShaderMaterial {
    const f = this.field;
    const half = new Uint16Array(f.heights.length);
    for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(f.heights[i]!);
    const tex = new THREE.DataTexture(half, f.cols, f.rows, THREE.RedFormat, THREE.HalfFloatType);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    const matl = new THREE.ShaderMaterial({
      uniforms: {
        // texel merkezleri ızgara köşelerine denk gelsin: uv = (w − (origin − cell/2)) / (n·cell)
        uH: { value: tex }, uOrigin: { value: new THREE.Vector2(f.originX - f.cell / 2, f.originZ - f.cell / 2) }, uSize: { value: new THREE.Vector2(f.cols * f.cell, f.rows * f.cell) },
        uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0.35, 0.42, -0.84) }, uDeep: { value: new THREE.Color('#0b3048') }, uShallow: { value: new THREE.Color('#2aa7a6') },
        uSky: { value: this.skyColor.clone() }, uSand: { value: new THREE.Color('#d4bf8f') }, uWave: { value: 1 },
        uFogColor: { value: this.skyColor.clone() }, uFogNear: { value: 300 }, uFogFar: { value: 1200 },
      },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: WATER_FRAG,
    });
    const big = Math.max(this.o.map.size.w, this.o.map.size.h) * 6;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(big, big).rotateX(-Math.PI / 2).translate(this.o.map.size.w / 2, 0, this.o.map.size.h / 2), matl);
    this.scene.add(water);
    return matl;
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
    for (const a of this.o.map.areas.filter((x) => x.kind === 'rock')) {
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
      }
    }
  }

  private buildTrees(): void {
    const f = this.field;
    const pts: [number, number, number, number][] = [];
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const W = this.o.map.size.w, H = this.o.map.size.h;
    const limit = Math.min(1600, Math.round((W * H) / 300));
    for (let k = 0; k < limit * 12 && pts.length < limit; k++) {
      const x = f.originX + rnd() * (f.cols - 1) * f.cell, z = f.originZ + rnd() * (f.rows - 1) * f.cell;
      const h = heightAt(f, x, z);
      if (h < 2.2 || h > 18) continue;
      const gx = heightAt(f, x + 2, z) - heightAt(f, x - 2, z), gz = heightAt(f, x, z + 2) - heightAt(f, x, z - 2);
      if (Math.hypot(gx, gz) / 4 > 0.7 || fbm(x * 0.03, z * 0.03, 3) < 0.48) continue;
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
    g.position.set(b.x, 0, b.y);
    g.traverse((o) => { o.castShadow = true; });
    this.scene.add(g);
    this.buoyGroups.push(g);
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

  private buildWake(): THREE.InstancedMesh {
    const N = 240;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: 'varying float vA; varying vec2 vUv; varying vec2 vW; void main(){ vA = instanceColor.r; vUv = uv; vec4 w = modelMatrix * instanceMatrix * vec4(position,1.); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying float vA; varying vec2 vUv; varying vec2 vW; float h(vec2 p){ return fract(sin(dot(floor(p),vec2(127.1,311.7)))*43758.5453); } void main(){ float r = length(vUv-.5)*2.; float n = h(vW*2.3)*.5 + h(vW*5.1)*.5; gl_FragColor = vec4(vec3(.97,.99,1.), vA * (1.-smoothstep(.35, 1., r)) * (.55 + .45*n)); }',
    });
    const mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2), mat, N);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < N; i++) {
      this.wakeData.push({ x: 0, z: 0, vx: 0, vz: 0, age: 99, s: 1, k: 0 });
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
    // Gemi pozu: yatma, baş kalkışı, dalga, su alma
    const sm = this.shipModel;
    sm.position.set(x, Math.sin(this.time * 1.7) * 0.05 * wave * Math.min(1, 8 / L * 2) - s.flood * ship.draft * 0.6, z);
    sm.rotation.y = -(heading * Math.PI) / 180;
    const listSide = s.hp.port < s.hp.starboard ? -1 : 1;
    sm.rotation.z = (-s.rudderDeg / 35) * 0.1 * speedN * Math.min(1, 14 / L) + listSide * s.flood * 0.12 + Math.sin(this.time * 1.1) * 0.012 * wave;
    sm.rotation.x = 0.025 * speedN * Math.min(1, 14 / L) + Math.sin(this.time * 1.3) * 0.01 * wave + (s.hp.bow < ship.hpByZone.bow ? 1 : 0) * s.flood * 0.06;

    // Dümen suyu
    this.wakeTimer += dt;
    const f = headingVec(heading);
    const rt = { x: -f.y, y: f.x };
    if (Math.abs(s.u) > 0.3 && this.wakeTimer > 0.09) {
      this.wakeTimer = 0;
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
      }
    }
    const life = 3.2 * Math.max(1, Math.sqrt(L / 8));
    this.wakeData.forEach((d, i) => {
      d.age += dt;
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      const k = d.age < life ? 1 - d.age / life : 0;
      const sc = (d.s + d.age * 0.25 * B * Math.min(1, Math.sqrt(8 / L) * 1.4)) * (k > 0 ? 1 : 0.0001);
      this.m4.makeScale(sc, 1, sc).setPosition(d.x, 0.06, d.z);
      this.wake.setMatrixAt(i, this.m4);
      this.wake.setColorAt(i, this.col.setRGB(k * k * 0.32 * d.k * Math.min(1, Math.sqrt(14 / L)), 0, 0));
    });
    this.wake.instanceMatrix.needsUpdate = true;
    if (this.wake.instanceColor) this.wake.instanceColor.needsUpdate = true;

    // Şamandıralar, hedef
    this.buoyGroups.forEach((g, i) => {
      g.position.y = Math.sin(this.time * 1.4 + i) * 0.15 * wave;
      g.rotation.z = Math.sin(this.time * 1.1 + i * 2) * 0.08 * wave;
      const sc = Math.min(4, Math.max(1.3, this.rig.distance / 110));
      g.scale.setScalar(sc);
    });
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 3);
    (this.goal.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = 0.55 + 0.4 * pulse;

    // Hava: gökyüzü, sis, dalga, yağmur
    const w = m.weather;
    const target = new THREE.Color(SKY[w.keyframe.type] ?? SKY.clear);
    this.skyColor.lerp(target, Math.min(1, dt * 0.6));
    (this.scene.background as THREE.Color).copy(this.skyColor);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(this.skyColor);
    const D = this.rig.distance;
    const vis = Math.max(120, w.visibilityMeters);
    fog.near = D * 0.85 + Math.min(vis, D * 2.5) * 0.1;
    fog.far = D + Math.min(vis, D * 3.2);
    const u = this.waterMat.uniforms;
    u.uTime!.value = this.time;
    u.uWave!.value += (wave - u.uWave!.value) * Math.min(1, dt * 0.5);
    (u.uSky!.value as THREE.Color).copy(this.skyColor);
    (u.uFogColor!.value as THREE.Color).copy(this.skyColor);
    u.uFogNear!.value = fog.near;
    u.uFogFar!.value = fog.far;
    const dim = w.keyframe.type === 'storm' ? 0.45 : w.keyframe.type === 'rain' ? 0.7 : w.keyframe.type === 'fog' ? 0.75 : 1;
    this.sun.intensity += (3.0 * dim - this.sun.intensity) * Math.min(1, dt);
    this.hemi.color.copy(this.skyColor);

    // Kamera
    this.rig.update({ x, y: z }, heading, s.u, dt);
    if (m.lastImpactAt > this.lastImpactSeen && m.lastImpactAt <= m.time) {
      this.lastImpactSeen = m.lastImpactAt;
      this.shake = 0.5;
    }
    this.shake = Math.max(0, this.shake - dt);
    const cp = this.rig.position();
    const sh = this.shake * 0.02 * D;
    this.camera.position.set(cp.x + Math.sin(this.time * 60) * sh, cp.y, cp.z + Math.cos(this.time * 47) * sh);
    this.camera.lookAt(this.rig.target.x, 0, this.rig.target.y);
    // Gölge kamerası görünür alanı izler
    const span = D * 0.9;
    const sc = this.sun.shadow.camera;
    sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 1; sc.far = D * 4;
    sc.updateProjectionMatrix();
    this.sun.position.set(this.rig.target.x + 0.35 * D * 1.5, 0.42 * D * 1.5, this.rig.target.y - 0.84 * D * 1.5);
    this.sun.target.position.set(this.rig.target.x, 0, this.rig.target.y);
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

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose?.();
      const mt = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mt)) mt.forEach((x) => x.dispose());
      else mt?.dispose?.();
    });
  }
}
