import * as THREE from 'three';
import { setBoatEnvironment, skyEnvironment } from './pbr';
import type { ShipConfig } from '../data/types';
import { buildShipModel } from './ships3d';

/** Gemi Hangarı önizlemesi: seçili gemi sakin suda yavaşça döner. Tek WebGL bağlamı, ekrandan çıkınca dispose. */
let hangarShared: { canvas: HTMLCanvasElement; renderer: THREE.WebGLRenderer } | null = null;

export class HangarPreview {
  private env: THREE.Texture;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.5, 2000);
  private model: THREE.Group | null = null;
  private raf = 0;
  private last = 0;
  private angle = 0.6;
  private size = 0;
  private dragX: number | null = null;
  private locked = false;

  readonly canvas: HTMLCanvasElement;

  /**
   * Filo önizlemesi tek tuval ve tek WebGL bağlamıyla (D-75): her sayfa açılışında yeni bağlam kurmak
   * gölgelendirici derlemesiyle gecikme yapıyordu. Yer tutucu tuval, paylaşılan tuvalle değiştirilir.
   */
  constructor(placeholder: HTMLCanvasElement) {
    if (!hangarShared) {
      const c = document.createElement('canvas');
      hangarShared = { canvas: c, renderer: new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true }) };
    }
    const canvas = hangarShared.canvas;
    canvas.className = placeholder.className;
    const label = placeholder.getAttribute('aria-label');
    if (label) canvas.setAttribute('aria-label', label);
    placeholder.replaceWith(canvas);
    this.canvas = canvas;
    this.renderer = hangarShared.renderer;
    // D-68: tablette arayüz büyütüldüğü için tuval de o oranda yüksek çözünürlükle çizilir
    const ui = Number(getComputedStyle(document.documentElement).getPropertyValue('--ui')) || 1;
    this.renderer.setPixelRatio(Math.min((window.devicePixelRatio || 1) * ui, 3));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.add(new THREE.HemisphereLight('#cfe8ff', '#1d3a44', 1.1));
    const sun = new THREE.DirectionalLight('#ffe2b0', 2.6);
    sun.position.set(30, 50, 20);
    this.scene.add(sun);
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#155a72', roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.92 }),
    );
    water.name = 'water';
    this.scene.add(water);
    // tekne malzemelerine gökyüzü yansıması (D-26)
    this.env = skyEnvironment(this.renderer, new THREE.Color('#9fc8e6'), new THREE.Vector3(0.5, 0.7, 0.4));
    setBoatEnvironment(this.env, 1);
    // parmakla döndür
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    this.raf = requestAnimationFrame(this.loop);
  }

  show(ship: ShipConfig, locked: boolean, livery?: { top?: string; stripe?: string } | null): void {
    if (this.model) this.scene.remove(this.model);
    this.model = buildShipModel(ship, livery);
    this.locked = locked;
    // gündüz önizlemesi: seyir fenerleri sönük (D-36)
    this.model.traverse((o) => {
      if (o.userData.glow) o.visible = false;
      if (o.userData.navLamp !== undefined) ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(new THREE.Color(o.userData.navLamp as number).multiplyScalar(0.18).lerp(new THREE.Color('#1a2228'), 0.55));
    });
    this.scene.add(this.model);
    const L = ship.dimensions.length;
    this.size = L;
    const water = this.scene.getObjectByName('water')!;
    water.scale.setScalar(L * 0.9);
    this.placeCamera();
  }

  /** Dar/uzun görünümde tekne kesilmesin: kamera en-boy oranına göre uzaklaşır (D-44). */
  private placeCamera(): void {
    const L = this.size || 8;
    const k = Math.max(1, 0.8 / Math.max(0.3, this.camera.aspect));
    this.camera.position.set(0, L * 0.55 * k, L * 1.75 * k);
    this.camera.lookAt(0, L * 0.05, 0);
  }

  private loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
    this.last = now;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (w && h && (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio()) || this.canvas.height !== Math.round(h * this.renderer.getPixelRatio()))) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.placeCamera();
    }
    if (this.dragX === null) this.angle += dt * 0.35;
    if (this.model) {
      const t = now / 1000;
      this.model.rotation.set(Math.sin(t * 0.9) * 0.012 * (this.locked ? 0 : 1), this.angle, Math.sin(t * 1.3) * 0.035);
      this.model.position.y = Math.sin(t * 1.1) * 0.03 * this.size * 0.1;
    }
    this.renderer.render(this.scene, this.camera);
  };

  private onDown = (e: PointerEvent) => { this.dragX = e.clientX; this.canvas.setPointerCapture(e.pointerId); };
  private onMove = (e: PointerEvent) => {
    if (this.dragX === null) return;
    this.angle += (e.clientX - this.dragX) * 0.012;
    this.dragX = e.clientX;
  };
  private onUp = () => { this.dragX = null; };

  /** Bağlam kapatılmaz (paylaşılan); yalnız döngü ve dinleyiciler durur, sahne bırakılır. */
  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onUp);
    const { scene, env } = this;
    setTimeout(() => {
      env.dispose();
      scene.traverse((o) => { (o as THREE.Mesh).geometry?.dispose?.(); });
    }, 4000);
  }
}
