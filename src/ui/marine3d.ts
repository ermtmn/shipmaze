import * as THREE from 'three';
import { hash2 } from '../core/noise';
import type { WorldMap } from '../world/map';

/**
 * Deniz canlıları (yalnızca görsel; fiziğe ve puana etkisi yok).
 * Ara sıra oyuncunun yakınındaki derin suda yunus sürüsü ya da balina belirir.
 * Zamanlama bölüm süresine bağlı ve deterministik (hash), kare hızından bağımsız.
 */

type Kind = 'dolphins' | 'whale';

interface Sighting {
  kind: Kind;
  t0: number;
  dur: number;
  x: number;
  z: number;
  dir: number; // yüzme yönü (radyan, dünya: x=sin, z=-cos)
  members: { off: number; side: number; phase: number; period: number }[];
}

const DOLPHIN_LEN = 2.4;
const WHALE_LEN = 14;

function dolphinModel(): THREE.Group {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: '#6f8291', roughness: 0.35, metalness: 0.05 });
  const belly = new THREE.MeshStandardMaterial({ color: '#c9d2d8', roughness: 0.4 });
  // gövde: ön-arka uzatılmış (z ekseni = boy, -z = baş)
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12), skin);
  body.scale.set(0.62, 0.6, DOLPHIN_LEN);
  const bel = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), belly);
  bel.scale.set(0.6, 0.58, DOLPHIN_LEN * 0.9);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.45, 10), skin);
  beak.rotation.x = -Math.PI / 2;
  beak.position.set(0, -0.04, -DOLPHIN_LEN * 0.55);
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 4), skin);
  fin.scale.set(0.25, 1, 1.6);
  fin.rotation.x = 0.5;
  fin.position.set(0, 0.42, 0.1);
  const fluke = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.28), skin);
  fluke.position.set(0, 0, DOLPHIN_LEN * 0.52);
  g.add(body, bel, beak, fin, fluke);
  for (const m of g.children) m.castShadow = true;
  return g;
}

function whaleModel(): { group: THREE.Group; fluke: THREE.Group } {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: '#475764', roughness: 0.45 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 14), skin);
  body.scale.set(3.2, 2.6, WHALE_LEN);
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.8, 4), skin);
  fin.scale.set(0.4, 1, 1.5);
  fin.rotation.x = 0.6;
  fin.position.set(0, 1.25, 3.2);
  // kuyruk yüzgeci ayrı grup: dalışta suyun üstüne kalkar
  const fluke = new THREE.Group();
  const stock = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.7, 3, 10), skin);
  stock.rotation.x = Math.PI / 2;
  stock.position.z = 1.4;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(1.6, 0.6, 2.6, 1.6);
  shape.quadraticCurveTo(1.6, 1.4, 0.2, 0.9);
  shape.lineTo(-0.2, 0.9);
  shape.quadraticCurveTo(-1.6, 1.4, -2.6, 1.6);
  shape.quadraticCurveTo(-1.6, 0.6, 0, 0);
  const flk = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false }), skin);
  flk.rotation.x = Math.PI / 2;
  flk.position.set(0, 0, 2.8);
  fluke.add(stock, flk);
  fluke.position.z = WHALE_LEN * 0.42;
  g.add(body, fin, fluke);
  for (const m of [body, fin, stock, flk]) m.castShadow = true;
  return { group: g, fluke };
}

export class MarineLife {
  private root = new THREE.Group();
  private dolphins: THREE.Group[] = [];
  private whale: { group: THREE.Group; fluke: THREE.Group };
  private spout: THREE.Points;
  private spoutPos: Float32Array;
  private splash: THREE.InstancedMesh;
  private splashData: { x: number; z: number; age: number; s: number }[] = [];
  private splashHead = 0;
  private cur: Sighting | null = null;
  private nextAt: number;
  private yawRad = 0;
  private n = 0;
  private m4 = new THREE.Matrix4();
  private col = new THREE.Color();

  constructor(
    scene: THREE.Scene,
    private world: WorldMap,
    private seed: number,
  ) {
    for (let i = 0; i < 6; i++) {
      const d = dolphinModel();
      d.scale.setScalar(1.35); // uzak kamerada seçilebilsin
      d.visible = false;
      this.dolphins.push(d);
      this.root.add(d);
    }
    this.whale = whaleModel();
    this.whale.group.visible = false;
    this.root.add(this.whale.group);
    const N = 160;
    this.spoutPos = new Float32Array(N * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.spoutPos, 3));
    this.spout = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 0.5, transparent: true, opacity: 0, depthWrite: false }));
    this.spout.frustumCulled = false;
    this.root.add(this.spout);
    // yumuşak köpük halkası (kenarları sönümlü)
    const smat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: 'varying float vA; varying vec2 vUv; void main(){ vA = instanceColor.r; vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position,1.); }',
      fragmentShader: 'varying float vA; varying vec2 vUv; void main(){ float r = length(vUv-.5)*2.; float ring = smoothstep(.35,.75,r)*(1.-smoothstep(.8,1.,r)); gl_FragColor = vec4(vec3(.96,.99,1.), vA*(.35*(1.-r)+ring)*.8); }',
    });
    this.splash = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), smat, 40);
    this.splash.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 40; i++) {
      this.splashData.push({ x: 0, z: 0, age: 99, s: 1 });
      this.splash.setColorAt(i, this.col.setRGB(0, 0, 0));
    }
    this.splash.frustumCulled = false;
    this.root.add(this.splash);
    scene.add(this.root);
    this.nextAt = 25 + hash2(seed, 0) * 30;
  }

  private rnd(k: number): number {
    return hash2(this.seed + this.n * 17.3, k);
  }

  /**
   * Ekranda görünecek bir nokta arar. Dikey ekranda yatay alan dar; bu yüzden kameranın baktığı yönde
   * (ekranın üst yarısı) ve yanlara ±17 m içine yerleştirilir.
   */
  private pickSpot(px: number, pz: number, minDepth: number, lead: number, minSide: number): { x: number; z: number } | null {
    const fx = Math.sin(this.yawRad), fz = -Math.cos(this.yawRad), rx = -fz, rz = fx;
    for (let i = 0; i < 24; i++) {
      // teknenin rotasının tam üstüne değil, yanına (en az minSide metre): içinden geçmesin
      const sgn = this.rnd(10 + i) < 0.5 ? -1 : 1;
      const side = sgn * (minSide + this.rnd(20 + i) * Math.max(0, 17 - minSide)), fwd = lead + 25 + this.rnd(30 + i) * 35;
      const x = px + rx * side + fx * fwd;
      const z = pz + rz * side + fz * fwd;
      if (!this.world.isInBounds({ x, y: z })) continue;
      let ok = this.world.depthAt(x, z) >= minDepth && !this.world.hardHit(x, z);
      // çevresi de derin olmalı (kıyıya burnunu sokmasın)
      for (const [dx, dz] of [[20, 0], [-20, 0], [0, 25], [0, -25]] as const) ok &&= this.world.depthAt(x + dx, z + dz) >= minDepth * 0.7;
      if (ok) return { x, z };
    }
    return null;
  }

  private start(t: number, px: number, pz: number, heading: number, speed: number): void {
    this.n++;
    const whale = this.rnd(1) < 0.3;
    // tekne ekranın yukarısına gidiyorsa karşılaşma ortası, teknenin o ana kadar gideceği yerin biraz önünde olsun
    const hr = (heading * Math.PI) / 180;
    const along = Math.cos(hr - this.yawRad);
    const lead = Math.max(0, along * speed) * (whale ? 6 : 4);
    const spot = this.pickSpot(px, pz, whale ? 8 : 4, lead, whale ? 16 : 8);
    if (!spot) {
      this.nextAt = t + 15;
      return;
    }
    // ekranda kalsın: ekranın dikey ekseninde (teknenin yönüne yakın olanı), ±25° sapma
    const dir = this.yawRad + (along >= 0 ? 0 : Math.PI) + (this.rnd(2) - 0.5) * 0.9;
    const count = whale ? 1 : 3 + Math.floor(this.rnd(3) * 4);
    const members = Array.from({ length: count }, (_, i) => ({
      off: (this.rnd(40 + i) - 0.5) * 10,
      side: (this.rnd(50 + i) - 0.5) * 9,
      phase: this.rnd(60 + i) * 3,
      period: 2.6 + this.rnd(70 + i) * 1.4,
    }));
    this.cur = { kind: whale ? 'whale' : 'dolphins', t0: t, dur: whale ? 26 : 18, x: spot.x, z: spot.z, dir, members };
  }

  private addSplash(x: number, z: number, s: number): void {
    const d = this.splashData[(this.splashHead = (this.splashHead + 1) % this.splashData.length)]!;
    d.x = x;
    d.z = z;
    d.age = 0;
    d.s = s;
  }

  /** Oyuncu teknesi (gövde ekseni boyunca kapsül) — hayvanlar bunun içine girmez. */
  private ship = { x: 0, z: 0, fx: 0, fz: -1, half: 4, beam: 2.5 };

  /** Nokta, gövde kapsülüne `r` metreden yakınsa kapsülün dışına itilir (yunuslar teknenin yanında yüzer gibi). */
  private pushOut(x: number, z: number, r: number): { x: number; z: number } {
    const s = this.ship;
    const t = Math.max(-s.half, Math.min(s.half, (x - s.x) * s.fx + (z - s.z) * s.fz));
    const cx = s.x + s.fx * t, cz = s.z + s.fz * t;
    let vx = x - cx, vz = z - cz;
    const d = Math.hypot(vx, vz), R = s.beam / 2 + r;
    if (d >= R) return { x, z };
    if (d < 1e-3) { vx = -s.fz; vz = s.fx; } else { vx /= d; vz /= d; }
    return { x: cx + vx * R, z: cz + vz * R };
  }

  update(t: number, dt: number, px: number, pz: number, heading: number, waveAmp: number, speed = 0, viewYawDeg = 0, shipLen = 8, shipBeam = 2.5): void {
    this.yawRad = (viewYawDeg * Math.PI) / 180;
    const hr = (heading * Math.PI) / 180;
    this.ship = { x: px, z: pz, fx: Math.sin(hr), fz: -Math.cos(hr), half: shipLen / 2, beam: shipBeam };
    if (!this.cur && t >= this.nextAt) this.start(t, px, pz, heading, speed);
    for (const d of this.dolphins) d.visible = false;
    this.whale.group.visible = false;
    (this.spout.material as THREE.PointsMaterial).opacity = 0;
    const c = this.cur;
    if (c) {
      const lt = t - c.t0;
      const fx = Math.sin(c.dir), fz = -Math.cos(c.dir);
      if (c.kind === 'dolphins') this.updateDolphins(c, lt, fx, fz);
      else this.updateWhale(c, lt, dt, fx, fz, waveAmp);
      if (lt > c.dur) {
        this.cur = null;
        this.nextAt = t + 45 + this.rnd(90) * 60;
      }
    }
    this.splashData.forEach((d, i) => {
      d.age += dt;
      const k = d.age < 1.4 ? 1 - d.age / 1.4 : 0;
      const sc = (d.s * (0.5 + d.age * 1.6)) * (k > 0 ? 1 : 0.0001);
      this.m4.makeScale(sc, 1, sc).setPosition(d.x, 0.1, d.z);
      this.splash.setMatrixAt(i, this.m4);
      this.splash.setColorAt(i, this.col.setRGB(k, k, k));
    });
    this.splash.instanceMatrix.needsUpdate = true;
    if (this.splash.instanceColor) this.splash.instanceColor.needsUpdate = true;
  }

  private updateDolphins(c: Sighting, lt: number, fx: number, fz: number): void {
    const speed = 6.5;
    c.members.forEach((mb, i) => {
      const d = this.dolphins[i];
      if (!d) return;
      const along = (lt - c.dur / 2) * speed + mb.off;
      const { x: bx, z: bz } = this.pushOut(c.x + fx * along + -fz * mb.side, c.z + fz * along + fx * mb.side, 2.5);
      // sıçrama döngüsü: her periyodun %45'i havada (parabol), kalanı su altında
      const ph = ((lt + mb.phase) % mb.period) / mb.period;
      const air = 0.45;
      if (ph > air) return;
      const s = ph / air; // 0..1
      const h = 4 * s * (1 - s) * 1.6 - 0.35; // tepe ~1.25 m
      const slope = (1 - 2 * s) * 1.25; // eğim ile baş yukarı/aşağı
      d.visible = h > -0.6 && lt < c.dur - 0.5;
      d.position.set(bx, h, bz);
      d.rotation.set(0, 0, 0);
      d.rotation.y = -c.dir;
      d.rotateX(slope);
      if (s < 0.06 && Math.floor((lt + mb.phase) / mb.period) !== Math.floor((lt + mb.phase - 0.05) / mb.period)) this.addSplash(bx, bz, 0.9);
      if (Math.abs(s - 0.94) < 0.03) this.addSplash(bx, bz, 0.7);
    });
  }

  private updateWhale(c: Sighting, lt: number, dt: number, fx: number, fz: number, waveAmp: number): void {
    const w = this.whale;
    const speed = 1.8;
    const along = (lt - c.dur / 2) * speed;
    const { x, z } = this.pushOut(c.x + fx * along, c.z + fz * along, WHALE_LEN * 0.55 + 4);
    // 0–4 s yükselir, 4–17 s yüzeyde (iki püskürtme), 17–23 s dalış + kuyruk, sonra kaybolur
    let y: number, pitch = 0, flukeUp = 0;
    if (lt < 4) y = -2.4 + (lt / 4) * 1.6;
    else if (lt < 17) y = -0.8 + Math.sin(lt * 0.9) * 0.08 * (1 + waveAmp);
    else if (lt < 23) {
      const k = (lt - 17) / 6;
      y = -0.8 - k * 4;
      pitch = Math.min(0.75, k * 1.6);
      flukeUp = Math.sin(Math.min(1, k * 1.4) * Math.PI);
    } else return;
    w.group.visible = true;
    w.group.position.set(x, y, z);
    w.group.rotation.set(0, 0, 0);
    w.group.rotation.y = -c.dir;
    w.group.rotateX(-pitch);
    w.fluke.rotation.x = flukeUp * 1.1;
    if (lt > 17.4 && lt < 17.6) this.addSplash(x, z, 3);
    if (lt > 21.6 && lt < 21.8) this.addSplash(x - fx * WHALE_LEN * 0.5, z - fz * WHALE_LEN * 0.5, 2.6);
    // püskürtme: 6 s ve 12 s'de 2,5 sn süren buhar sütunu
    const sp = [6, 12].map((s0) => lt - s0).find((v) => v >= 0 && v < 2.5);
    if (sp !== undefined) {
      const mat = this.spout.material as THREE.PointsMaterial;
      mat.opacity = 0.85 * (1 - sp / 2.5);
      const hx = x - fx * WHALE_LEN * 0.32, hz = z - fz * WHALE_LEN * 0.32;
      const N = this.spoutPos.length / 3;
      for (let i = 0; i < N; i++) {
        const a = hash2(i, 3) * Math.PI * 2, r = hash2(i, 4) * (0.3 + sp * 0.9);
        const hgt = hash2(i, 5) * (2 + Math.min(sp, 1) * 4.5);
        this.spoutPos[i * 3] = hx + Math.cos(a) * r * (0.4 + hgt * 0.18);
        this.spoutPos[i * 3 + 1] = 0.4 + hgt;
        this.spoutPos[i * 3 + 2] = hz + Math.sin(a) * r * (0.4 + hgt * 0.18);
      }
      (this.spout.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    void dt;
  }

  /** Test/önizleme: hemen bir gözlem başlatır. */
  forceSighting(t: number, px: number, pz: number, heading: number, kind: Kind, speed = 0): void {
    this.nextAt = t;
    this.n = kind === 'whale' ? 1 : 0;
    // rnd(1) < 0.3 whale seçimine bağlı; istenen türü bulana kadar n ilerlet
    for (let i = 0; i < 64; i++) {
      this.n++;
      if ((hash2(this.seed + this.n * 17.3, 1) < 0.3) === (kind === 'whale')) break;
    }
    this.n--;
    this.cur = null;
    this.start(t, px, pz, heading, speed);
  }

  get active(): Kind | null {
    return this.cur?.kind ?? null;
  }
}
