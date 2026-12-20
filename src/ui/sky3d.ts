import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import type { TimeOfDay } from '../data/types';

/**
 * Gökyüzü (D-86): Catch & Capital'ın ortamından (src/ui/g3d.js, G3.Env) uyarlandı — aynı ürün sahibinin oyunu.
 * Fiziksel gökyüzü (Three Sky), gürültüyle üretilen ve yavaşça kayan bulut kubbesi, yıldızlar, gerçek takvime göre
 * evresi çizilen ay ve güneş parlaması. ShipMaze'in ışık, sis ve su gölgelendiricisi ayrı kalır; burada yalnızca
 * gökyüzü çizilir. Ufuk ve ufkun altı sis rengine karışır ki harita kenarında dikiş görünmesin.
 */

const NOISE_GLSL =
  'float g3h(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}' +
  'float g3n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);return mix(mix(mix(g3h(i),g3h(i+vec3(1,0,0)),f.x),mix(g3h(i+vec3(0,1,0)),g3h(i+vec3(1,1,0)),f.x),f.y),mix(mix(g3h(i+vec3(0,0,1)),g3h(i+vec3(1,0,1)),f.x),mix(g3h(i+vec3(0,1,1)),g3h(i+vec3(1,1,1)),f.x),f.y),f.z);}';

/** Havanın bulut örtüsü (0 açık … 1 kapalı). */
export const CLOUD_COVER: Record<string, number> = { clear: 0.28, strong_wind: 0.42, rough_sea: 0.55, fog: 0.62, rain: 0.78, storm: 1 };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const TAU = Math.PI * 2;

/** Günün saati: C&C'deki ışık formülü (gündüz / alacakaranlık / gece katsayıları). */
export function lightAt(hour: number): { el: number; day: number; dusk: number; night: number } {
  const el = Math.sin(((hour - 6) / 12) * Math.PI);
  const day = clamp(el * 1.8 + 0.15, 0, 1);
  const dusk = clamp(1 - Math.abs(el) * 3.4, 0, 1) * (hour > 4 && hour < 21 ? 1 : 0);
  const night = clamp(1 - day * 1.6 - dusk * 0.6, 0, 1);
  return { el, day, dusk, night };
}

/** Bölümün saati: gündüz öğleden sonra, alacakaranlık gün batımı, gece gece yarısına yakın. */
export const HOUR: Record<TimeOfDay, number> = { day: 13, dusk: 18, night: 23 };

/** Ay evresi (0 yeni ay, 0,5 dolunay): 6 Ocak 2000 yeni ayından beri geçen gün / 29,53. */
export function moonPhase(now: number): number {
  const ph = (now / 864e5 - 10962.76) / 29.530588;
  return ((ph % 1) + 1) % 1;
}

export class SkyDome {
  readonly group = new THREE.Group();
  private sky: Sky;
  private cloudMat: THREE.ShaderMaterial;
  private stars: THREE.Points;
  private moon: THREE.Sprite;
  private sunGlow: THREE.Sprite;
  private moonTx: THREE.CanvasTexture;
  private glowTx: THREE.CanvasTexture;
  private sunDir = new THREE.Vector3();
  private moonDir = new THREE.Vector3();
  private L: ReturnType<typeof lightAt>;
  private cover = CLOUD_COVER.clear!;
  moonIllum = 0.5;
  private tod: TimeOfDay;
  /** Gökyüzü nesneleri bu katmanda da çizilir: deniz yansıması için küp kamerası yalnız onu görür (D-87). */
  static readonly LAYER = 2;

  /**
   * @param timeOfDay bölümün saati
   * @param sunLight ShipMaze'in gölge ışığının yönü (gündüz güneşin doğu-batı tarafı buna uyar)
   * @param radius kubbe yarıçapı (kameranın uzak düzleminden küçük)
   */
  constructor(timeOfDay: TimeOfDay, sunLight: THREE.Vector3, radius = 5200, now = Date.now()) {
    this.tod = timeOfDay;
    this.L = lightAt(HOUR[timeOfDay]);
    const L = this.L;
    // güneş: gündüz gölge ışığının yönünde; alacakaranlıkta ileride (kuzeybatı) ufkun hemen altında, gece ufkun altında
    // gündüz güneş yüksekte ve kameranın arkasında: öndeki gök derin mavi kalır (karşıdan vuran güneş tüm göğü ağartıyordu)
    if (timeOfDay === 'day') this.sunDir.set(sunLight.x, 0.8, Math.abs(sunLight.z) * 0.6).normalize();
    else if (timeOfDay === 'dusk') this.sunDir.set(-0.22, 0.03, -0.97).normalize();
    else this.sunDir.set(-0.52, -0.6, -0.85).normalize();
    // ay: gece önde, yüksekçe
    this.moonDir.set(0.32, 0.4, -0.86).normalize();

    // 1) fiziksel gökyüzü; ShipMaze tam pozlamayla çizdiği için çıkış kısılır (C&C 0,42 pozlama kullanır),
    //    alçak kamerada ufka yakın gök soluk kaldığından renk doygunluğu artırılır
    this.sky = new Sky();
    this.sky.scale.setScalar(radius);
    const su = this.sky.material.uniforms as Record<string, THREE.IUniform>;
    su.mieCoefficient!.value = 0.004;
    su.mieDirectionalG!.value = 0.82;
    su.turbidity!.value = 2.2;
    su.rayleigh!.value = 2.2 + L.dusk * 1.2;
    (su.sunPosition!.value as THREE.Vector3).copy(this.sunDir).multiplyScalar(1000);
    const gain = { value: 0.36 * (1 - L.night * 0.85) + L.dusk * 0.08 };
    this.sky.material.onBeforeCompile = (sh) => {
      sh.uniforms.uGain = gain;
      sh.fragmentShader = 'uniform float uGain;\n' + sh.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb *= uGain; gl_FragColor.rgb = max(mix(vec3(dot(gl_FragColor.rgb, vec3(0.299,0.587,0.114))), gl_FragColor.rgb, 1.9), 0.0);\n#include <tonemapping_fragment>');
    };
    this.sky.material.depthWrite = false;
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.group.add(this.sky);

    // 2) bulut kubbesi + ufuk pusu (sis rengi)
    this.cloudMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      fog: false,
      uniforms: {
        uT: { value: 0 }, uSun: { value: this.sunDir.clone() }, uCov: { value: this.cover }, uDay: { value: L.day }, uDusk: { value: L.dusk },
        uMoonL: { value: 0 }, uFog: { value: new THREE.Color('#b7ccd4') }, uHaze: { value: 0.1 },
      },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z = gl_Position.w*0.99999; }',
      fragmentShader:
        NOISE_GLSL +
        'varying vec3 vD; uniform float uT,uCov,uDay,uDusk,uMoonL,uHaze; uniform vec3 uSun; uniform vec3 uFog;' +
        'float fb(vec2 p){ return g3n(vec3(p,0.0))*0.5+g3n(vec3(p*2.1,1.3))*0.26+g3n(vec3(p*4.3,2.7))*0.13+g3n(vec3(p*8.7,4.1))*0.07+g3n(vec3(p*17.3,6.2))*0.04; }' +
        'void main(){ float h = 1.0 - smoothstep(-0.02, uHaze, vD.y);' +
        ' if(vD.y<=0.0){ gl_FragColor = vec4(uFog,1.0); return; }' +
        ' vec2 p = vD.xz/(vD.y+0.12)*1.5 + vec2(uT*0.006,uT*0.0025); float n = fb(p);' +
        ' float c = smoothstep(0.6-uCov*0.42, 0.93-uCov*0.22, n)*smoothstep(0.0,0.16,vD.y);' +
        ' vec2 sd = normalize(uSun.xz+vec2(1e-4))*0.08; float sh = clamp((n - fb(p+sd))*5.0 + 0.55, 0.12, 1.0); float sunA = max(dot(vD,uSun),0.0);' +
        ' vec3 lit = mix(vec3(0.55,0.6,0.68), vec3(1.0,0.99,0.96), sh);' +
        ' vec3 cc = mix(vec3(0.07,0.08,0.11) + vec3(0.1,0.12,0.16)*uMoonL*sh, lit, uDay);' +
        ' cc = mix(cc, vec3(1.0,0.6,0.4)*(0.45+0.55*sh), uDusk*0.65); cc = mix(cc, cc*0.5, uCov*0.65);' +
        ' cc += vec3(1.0,0.95,0.85)*pow(sunA,10.0)*(1.0-smoothstep(0.35,1.0,c))*1.4*max(uDay,uDusk);' +
        ' cc = cc*(0.05+uDay*0.95+uDusk*0.5);' +
        ' float a = c*(0.3+0.6*max(max(uDay,uDusk),0.35*uMoonL));' +
        ' vec3 col = mix(cc, uFog, h); float al = max(a, h);' +
        ' gl_FragColor = vec4(col, al); }',
    });
    const clouds = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.9, 32, 16), this.cloudMat);
    clouds.renderOrder = -9;
    clouds.frustumCulled = false;
    this.group.add(clouds);

    // 3) yıldızlar (deterministik)
    let s = 77;
    const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    const sp: number[] = [];
    const R = radius * 0.85;
    for (let i = 0; i < 1600; i++) {
      const th = rnd() * TAU, y = 0.05 + rnd() * 0.95, rr = Math.sqrt(1 - y * y);
      sp.push(Math.cos(th) * rr * R, y * R, Math.sin(th) * rr * R);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false }));
    this.stars.renderOrder = -8;
    this.stars.frustumCulled = false;
    this.group.add(this.stars);

    // 4) ay (evreye göre çizilir) ve güneş parlaması
    const moonCv = document.createElement('canvas');
    moonCv.width = moonCv.height = 128;
    this.moonTx = new THREE.CanvasTexture(moonCv);
    this.moonTx.colorSpace = THREE.SRGBColorSpace;
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.moonTx, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false }));
    this.moon.scale.setScalar(radius * 0.045);
    this.moon.renderOrder = -7;
    this.group.add(this.moon);
    this.drawMoon(moonCv, moonPhase(now));
    const gc = document.createElement('canvas');
    gc.width = gc.height = 128;
    const gx = gc.getContext('2d')!;
    const gr = gx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,250,235,1)');
    gr.addColorStop(0.08, 'rgba(255,240,210,0.9)');
    gr.addColorStop(0.3, 'rgba(255,215,160,0.25)');
    gr.addColorStop(1, 'rgba(255,200,140,0)');
    gx.fillStyle = gr;
    gx.fillRect(0, 0, 128, 128);
    this.glowTx = new THREE.CanvasTexture(gc);
    this.glowTx.colorSpace = THREE.SRGBColorSpace;
    this.sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTx, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending }));
    this.sunGlow.scale.setScalar(radius * (0.2 + L.dusk * 0.12));
    this.sunGlow.renderOrder = -7;
    this.group.add(this.sunGlow);
    const R2 = radius * 0.8;
    this.moon.position.copy(this.moonDir).multiplyScalar(R2);
    this.sunGlow.position.copy(this.sunDir).multiplyScalar(R2);
    this.setWeather('clear', new THREE.Color('#b7ccd4'), 1);
    this.group.traverse((o) => o.layers.enable(SkyDome.LAYER));
  }

  /**
   * Denizdeki parlamanın ışığı (D-87): gündüz gölge ışığı yönü (önde, güneş yolu), alacakaranlıkta batan güneş,
   * gece ay. Renk ve güç C&C'deki gibi saate ve aya göre.
   */
  waterLight(dayLight: THREE.Vector3): { dir: THREE.Vector3; col: THREE.Vector3; day: number; cover: number; storm: number } {
    const L = this.L;
    const storm = clamp((this.cover - 0.3) / 0.7, 0, 1);
    const night = this.tod === 'night';
    const dir = night ? this.moonDir.clone() : this.tod === 'dusk' ? new THREE.Vector3(this.sunDir.x, Math.max(0.06, this.sunDir.y), this.sunDir.z).normalize() : dayLight.clone().normalize();
    const sc = night ? 0.12 + 0.4 * this.moonIllum : (0.4 + 0.9 * L.day + 0.5 * L.dusk) * (1 - storm * 0.7);
    const col = night ? new THREE.Vector3(0.55 * sc, 0.65 * sc, 0.9 * sc) : new THREE.Vector3(sc, (0.95 - L.dusk * 0.35) * sc, (0.88 - L.dusk * 0.5) * sc);
    return { dir, col, day: L.day + L.dusk * 0.4, cover: this.cover, storm };
  }

  private drawMoon(cv: HTMLCanvasElement, ph: number): void {
    const x = cv.getContext('2d')!, R0 = 50, k = Math.cos(ph * TAU);
    this.moonIllum = (1 - k) / 2;
    x.clearRect(0, 0, 128, 128);
    const hg = x.createRadialGradient(64, 64, R0 * 0.9, 64, 64, 64);
    hg.addColorStop(0, `rgba(220,228,255,${0.25 * this.moonIllum})`);
    hg.addColorStop(1, 'rgba(220,228,255,0)');
    x.fillStyle = hg;
    x.fillRect(0, 0, 128, 128);
    x.save();
    x.beginPath();
    x.arc(64, 64, R0, 0, TAU);
    x.fillStyle = 'rgba(40,46,60,0.35)';
    x.fill();
    x.clip();
    x.fillStyle = '#F4F1E6';
    x.beginPath();
    const wax = ph < 0.5;
    x.arc(64, 64, R0, -Math.PI / 2, Math.PI / 2, !wax);
    x.ellipse(64, 64, Math.abs(k) * R0, R0, 0, Math.PI / 2, -Math.PI / 2, (k > 0) === wax);
    x.fill();
    x.globalAlpha = 0.18;
    x.fillStyle = '#9A9A90';
    for (const [a, b, r] of [[52, 50, 9], [74, 70, 12], [60, 80, 6], [80, 46, 7]] as const) {
      x.beginPath();
      x.arc(a, b, r, 0, TAU);
      x.fill();
    }
    x.restore();
    this.moonTx.needsUpdate = true;
  }

  /**
   * Hava ve sis rengi: bulut örtüsü havaya doğru yavaşça değişir; ufuk pusu sis rengini alır.
   * @param k 0…1 yumuşatma (kare başına dt ile)
   */
  setWeather(type: string, fogColor: THREE.Color, k: number): void {
    const L = this.L;
    const target = CLOUD_COVER[type] ?? CLOUD_COVER.clear!;
    this.cover += (target - this.cover) * k;
    const storm = clamp((this.cover - 0.3) / 0.7, 0, 1);
    const u = this.cloudMat.uniforms;
    u.uCov!.value = this.cover;
    (u.uFog!.value as THREE.Color).copy(fogColor);
    u.uHaze!.value = 0.08 + storm * 0.1 + (type === 'fog' ? 0.25 : 0);
    u.uMoonL!.value = L.night * this.moonIllum;
    const su = this.sky.material.uniforms as Record<string, THREE.IUniform>;
    su.turbidity!.value = 2.2 + storm * 9;
    (this.stars.material as THREE.PointsMaterial).opacity = clamp((L.night - 0.3) / 0.7, 0, 1) * (1 - storm);
    this.moon.material.opacity = clamp((L.night - 0.3) / 0.7, 0, 1) * Math.max(0, 1 - storm * 1.4);
    this.sunGlow.material.opacity = Math.min(1, L.day * 0.85 + L.dusk * 0.4) * (1 - storm) * (this.sunDir.y > -0.06 ? 1 : 0);
  }

  /** Kubbe kamerayı izler (yalnız yatayda); bulutlar zamanla kayar. */
  update(t: number, cam: THREE.Vector3): void {
    this.cloudMat.uniforms.uT!.value = t;
    this.group.position.set(cam.x, 0, cam.z);
  }

  dispose(): void {
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.cloudMat.dispose();
    this.stars.geometry.dispose();
    (this.stars.material as THREE.Material).dispose();
    this.moon.material.dispose();
    this.sunGlow.material.dispose();
    this.moonTx.dispose();
    this.glowTx.dispose();
    for (const c of this.group.children) if (c instanceof THREE.Mesh && c !== this.sky) c.geometry.dispose();
  }
}
