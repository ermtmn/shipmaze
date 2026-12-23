import { orderRatio } from './ships/physics';
import type { GameAudio } from './audio/audio';
import { FixedStepper } from './core/loop';
import { ALL_ORDERS, type EngineOrder, type LevelConfig, type MapConfig, type PlayerSettings, type ShipConfig } from './data/types';
import type { DevKeyboard } from './input/devKeyboard';
import { rudderFromHelm } from './input/helm';
import { Mission } from './rules/mission';
import { Hud } from './ui/hud';
import { ORDER_POS } from './ui/telegraph';
import { Scene3D } from './ui/scene3d';
import { haptic, keepScreenOn } from './services/native';
import { SAFETY_MARGIN } from './world/reachability';
import { WorldMap } from './world/map';
import { quantizeRudder, type ReplayRecorder } from './replay/replay';
import { QualityController, rememberedLevel, rememberLevel, type GraphicsMode } from './ui/quality';
import { sharedRenderer } from './ui/sharedRenderer';
import { autoDockStart, autoDockStep, type DockPose } from './rules/autodock';

export interface GameOptions {
  root: HTMLElement;
  level: LevelConfig;
  ship: ShipConfig;
  map: MapConfig;
  /** Trafik gemileri için id → gemi yapılandırması. */
  catalog?: Partial<Record<string, ShipConfig>>;
  settings: PlayerSettings;
  audio: GameAudio;
  /** Yalnızca ?dev=1 ise verilir. */
  dev: DevKeyboard | null;
  onEnd: (m: Mission) => void;
  onPause: () => void;
  onToast: (msg: string) => void;
  /** Sıralama için oyun kaydı (D-64); verilmezse kayıt tutulmaz. */
  recorder?: ReplayRecorder;
  /** Oyuncunun tekne boyası (D-95). */
  livery?: { top?: string; stripe?: string } | null;
}

/** Bir bölüm oturumu: sabit adımlı fizik + giriş + 3D sahne + HUD + ses. */
export class GameSession {
  readonly mission: Mission;
  private o: GameOptions;
  private canvas = sharedRenderer().canvas;
  private scene: Scene3D;
  private hud: Hud;
  private stepper = new FixedStepper();
  private order: EngineOrder;
  private rudderTarget = 0;
  private raf = 0;
  private last = 0;
  private paused = false;
  /** Duraklamada geçen süre ve 'yeniden çiz' bayrağı (boyut/ayar değişince). */
  private idleT = 0;
  private dirty = true;
  private ended = false;
  private endTimer = 0;
  /** D-88: başarıdan sonra hedefe kendiliğinden süzülme (yalnız görüntü). */
  private dock: DockPose | null = null;
  private mfdT = 0;
  private releaseScreen: (() => void) | null = null;
  private rescuesHandled = 0;
  private lastImpactHandled = -Infinity;
  private floodAlarmOn = false;
  private pinch: Map<number, { x: number; y: number }> = new Map();
  private pinchStart = 0;
  private zoomStart = 1;
  private twistLast = 0;
  private twistAcc = 0;

  constructor(o: GameOptions) {
    this.o = o;
    this.mission = new Mission(o.level, o.ship, new WorldMap(o.map), crypto.randomUUID?.() ?? String(Date.now()), o.catalog);
    this.order = o.level.spawn.engineOrder;
    this.hud = new Hud({
      onOrder: (ord) => {
        this.order = ord;
        o.audio.bell();
        if (o.settings.vibration) haptic('tick');
      },
      onPause: () => o.onPause(),
      onCameraFlip: () => this.scene.rig.flip(),
      onCameraView: () => { this.scene.rig.toggleView(); this.hud.applyView(this.scene.rig); },
      onHorn: (on) => o.audio.horn(on),
    });
    this.hud.assistantMode = o.settings.assistantMode;
    o.root.replaceChildren(this.canvas, this.hud.root);
    this.scene = new Scene3D({ canvas: this.canvas, map: o.map, world: this.mission.world, level: o.level, ship: o.ship, npcs: this.mission.npcs, colorBlind: o.settings.colorBlindShapes, livery: o.livery });
    this.setGraphics(o.settings.graphics);
    this.scene.attachMfd(this.hud.mfd);
    this.scene.rig.faceHeading(this.mission.state.headingDeg);
    if (o.dev) {
      o.dev.onOrder = (d) => {
        const next = typeof d === 'string' ? d : ALL_ORDERS[Math.max(0, Math.min(ALL_ORDERS.length - 1, ALL_ORDERS.indexOf(this.order) + d))]!;
        if (next !== this.order) {
          this.order = next;
          this.hud.telegraph.setOrder(next, false);
          o.audio.bell();
        }
      };
    }
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.scene.configureFor(this.mission, window.innerWidth, window.innerHeight);
    this.hud.setup(this.mission, this.scene.rig);
    this.hud.paintShallows(this.scene.field, o.ship.draft + SAFETY_MARGIN + 0.4);
    o.audio.startLevel(o.ship.dimensions.length);
    void this.requestWakeLock();
  }

  // İki parmakla yakınlaştırma: yalnızca sahne üzerinde, HUD, dümen ve telgrafı etkilemez (§6).
  private onPointerDown = (e: PointerEvent) => {
    this.pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pinch.size === 2) {
      const [a, b] = [...this.pinch.values()];
      this.pinchStart = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      this.zoomStart = this.scene.rig.zoom;
      this.twistLast = Math.atan2(b!.y - a!.y, b!.x - a!.x);
      this.twistAcc = 0;
    }
  };
  private onPointerMove = (e: PointerEvent) => {
    if (!this.pinch.has(e.pointerId)) return;
    this.pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pinch.size === 2 && this.pinchStart > 0) {
      const [a, b] = [...this.pinch.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      this.scene.rig.setZoom(this.zoomStart * (this.pinchStart / Math.max(10, d)));
      // iki parmakla çevirme (D-06): 6° ölü bölgeden sonra kamera döner; parmaklar saat yönünde → sahne saat yönünde
      const ang = Math.atan2(b!.y - a!.y, b!.x - a!.x);
      let da = ((ang - this.twistLast) * 180) / Math.PI;
      if (da > 180) da -= 360;
      if (da < -180) da += 360;
      this.twistLast = ang;
      this.twistAcc += da;
      if (Math.abs(this.twistAcc) > 6) this.scene.rig.rotateBy(-da);
    }
  };
  private onPointerUp = (e: PointerEvent) => {
    this.pinch.delete(e.pointerId);
    if (this.pinch.size < 2) this.pinchStart = 0;
  };

  private onResize = () => {
    const zoom = this.scene.rig.zoom;
    this.scene.configureFor(this.mission, window.innerWidth, window.innerHeight);
    this.scene.rig.setZoom(zoom);
    this.dirty = true;
  };

  private onVisibility = () => {
    if (document.hidden && !this.paused && !this.ended) this.o.onPause();
  };

  private async requestWakeLock() {
    // web: Screen Wake Lock; uygulama: KeepAwake eklentisi (D-05)
    this.releaseScreen?.();
    this.releaseScreen = await keepScreenOn();
  }

  start(): void {
    this.paused = false;
    this.last = performance.now();
    this.stepper.reset();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.frame);
  }

  pause(): void {
    this.paused = true;
    this.hud.horn.release();
  }

  /**
   * Ödüllü reklamdan sonra devam (D-31): görev onarılıp son güvenli konumdan sürer. Makine durur, dümen ortalanır.
   * Yalnız görev izin verirse (kaza/batma, görev başına bir kez) true döner.
   */
  revive(): boolean {
    if (!this.mission.revive()) return false;
    this.o.recorder?.markRevive();
    this.ended = false;
    this.endTimer = 0;
    this.dock = null;
    this.o.audio.setEngineOff(false);
    this.floodAlarmOn = false;
    this.o.audio.alarm(0);
    this.setOrder('stop');
    this.hud.helm.set(0);
    this.paused = false;
    this.last = performance.now();
    this.stepper.reset();
    return true;
  }

  resume(): void {
    if (this.ended) return;
    this.paused = false;
    this.last = performance.now();
    this.stepper.reset();
    this.quality.rest();
  }

  private step = (dt: number) => {
    if (this.o.dev) this.hud.helm.rotateBy(this.o.dev.helmDelta(dt));
    // 0,1° çözünürlük: sunucudaki yeniden oynatma birebir aynı girdiyi kullanır (D-64)
    this.rudderTarget = quantizeRudder(rudderFromHelm(this.hud.helm.angle, this.o.ship.rudder.limitDeg));
    if (this.mission.status === 'running') this.o.recorder?.record(this.order, this.rudderTarget);
    this.mission.step({ order: this.order, rudderTargetDeg: this.rudderTarget }, dt);
    const m = this.mission;
    if (m.lastImpactAt > this.lastImpactHandled && m.lastImpactAt <= m.time) {
      this.lastImpactHandled = m.lastImpactAt;
      this.o.audio.impact(Math.min(1, Math.abs(m.prevState.u) / 5));
      if (this.o.settings.vibration) haptic(m.status === 'running' ? 'impact' : 'heavy');
    }
    // Römorkör kurtarması: makineyi STOP'a al ki gemi aynı yere yeniden dayanmasın (D-14)
    if (m.rescues > this.rescuesHandled) {
      this.rescuesHandled = m.rescues;
      this.setOrder('stop');
      if (this.o.settings.vibration) haptic('impact');
    }
  };

  /** Test ve ekran görüntüsü için: simülasyonu elle ilerlet (gerçek zamanlı döngüyü durdurur). */
  advance(seconds: number): void {
    cancelAnimationFrame(this.raf);
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n && this.mission.status === 'running'; i++) {
      this.step(1 / 60);
      this.scene.update(1 / 60, this.mission, 1);
    }
    this.hud.update(1 / 60, this.mission, this.rudderTarget, this.order, null, this.scene.rig.yaw);
    this.hud.drawMfd(this.mission);
    this.scene.refreshMfd();
    this.scene.render();
  }

  /** Test/önizleme için: hemen yunus ya da balina gözlemi başlat. */
  forceMarine(kind: 'dolphins' | 'whale'): void {
    const st = this.mission.state;
    this.scene.marine.forceSighting(this.mission.time, st.pos.x, st.pos.y, st.headingDeg, kind, Math.abs(st.u));
  }

  private quality = new QualityController('auto', rememberedLevel());

  /** Ayarlardan görüntü kalitesi (D-94); otomatikte oturumda ulaşılan seviyeden başlar. */
  setGraphics(mode: GraphicsMode): void {
    this.quality = new QualityController(mode, rememberedLevel());
    this.applyQuality();
  }

  private applyQuality(): void {
    if (this.quality.mode === 'auto') rememberLevel(this.quality.level);
    this.scene.setQuality(this.quality.level);
    this.dirty = true;
  }

  /** Erişilebilirlik: renk körü işaretleri (D-70). */
  setColorBlind(on: boolean): void {
    this.scene.setColorBlind(on);
    this.dirty = true;
  }

  /** Ayarlardan asistan kipi değişince (oyun duraklatılmışken). */
  setAssistantMode(m: PlayerSettings['assistantMode']): void {
    this.hud.assistantMode = m;
  }

  /** Test için: dümen tekerleğini çevir (°, + saat yönü). */
  setHelm(deg: number): void {
    this.hud.helm.set(deg);
  }

  /** Test için: makine kademesini telgraf üzerinden ayarla. */
  setOrder(o: EngineOrder): void {
    this.order = o;
    this.hud.telegraph.setOrder(o, false);
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const rawDt = Math.max(0, (now - this.last) / 1000);
    const dt = Math.min(0.25, rawDt);
    this.last = now;
    const m = this.mission;
    let alpha = 1;
    if (!this.paused) {
      if (m.status === 'running') alpha = this.stepper.advance(dt, this.step);
      else if (!this.ended) {
        this.endTimer += dt;
        // D-88: başarıda tekne hedefin ortasına yavaşça süzülür, gaz kolu yavaşa sonra stopa gelir
        if (m.status === 'success') {
          if (!this.dock) {
            this.dock = autoDockStart(m.state.pos, m.state.headingDeg, m.state.u);
            this.setOrder('slow');
          }
          if (!this.dock.done) {
            this.dock = autoDockStep(this.dock, m.level.goal, dt);
            if (this.dock.done) this.setOrder('stop');
          }
        }
        const wait = m.status === 'success' && this.dock ? (this.dock.done ? Math.max(1.2, this.dock.t + 0.7) : Infinity) : 1.2;
        if (this.endTimer > wait) {
          this.o.audio.setEngineOff(true);
          this.ended = true;
          if (m.status === 'success') this.o.audio.success();
          this.o.audio.alarm(0);
          this.o.onEnd(m);
        }
      }
      this.scene.throttlePos = ORDER_POS[this.order];
      this.scene.update(dt, this.dock ? this.dockView(m, this.dock) : m, m.status === 'running' ? alpha : 1);
    }
    // kokpitte konsol ekranı saniyede 6 kez yenilenir
    if (this.scene.rig.view === 'cockpit' && (this.mfdT -= dt) <= 0) {
      this.mfdT = 1 / 6;
      this.hud.drawMfd(m);
      this.scene.refreshMfd();
    }
    // Duraklatmada ve sonuç ekranında görüntü değişmez: ekran kartını boşuna çalıştırma, saniyede bir tazele (ısınma/pil, D-92)
    const idle = this.paused || this.ended;
    if (!idle && this.quality.frame(rawDt)) this.applyQuality();
    this.idleT = idle ? this.idleT + dt : 0;
    if (!idle || this.idleT > 1 || this.dirty) {
      this.scene.render();
      if (this.idleT > 1) this.idleT = 0;
      this.dirty = false;
    }
    this.hud.update(dt, m, this.rudderTarget, this.order, null, this.scene.rig.yaw);
    // ses
    if (m.state.flood > 0 && !this.floodAlarmOn) this.floodAlarmOn = true;
    this.o.audio.alarm(this.floodAlarmOn && m.status === 'running' ? m.time + 1 : 0);
    const rpm = m.status === 'running' ? (m.state.engineHP > 0 ? Math.abs(orderRatio(m.ship, this.order)) : 0) : this.dock && !this.dock.done ? 0.12 : 0;
    const spd = this.dock ? this.dock.u : m.status === 'running' ? Math.abs(m.state.u) : 0;
    if (m.status === 'failed' && !this.ended) this.o.audio.setEngineOff(true);
    const k = m.weather.keyframe;
    this.o.audio.update(this.paused ? 0 : rpm, spd / m.ship.movement.maxSpeed, m.risk, k.type === 'rain' || k.type === 'storm' ? k.intensity : 0, { calm: 0.5, slight: 1, moderate: 1.5, rough: 2, very_rough: 2.5 }[k.waveState], m.time);
  };

  /** Yanaşma görüntüsü: görev durumu aynı kalır, yalnızca teknenin konumu / başı süzülme pozundan gelir. */
  private dockView(m: Mission, d: DockPose): Mission {
    const view = Object.create(m) as Mission;
    const st = { ...m.state, pos: d.pos, headingDeg: d.headingDeg, u: d.u, v: 0, r: 0 };
    Object.defineProperty(view, 'state', { value: st });
    Object.defineProperty(view, 'prevState', { value: st });
    return view;
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.hud.horn.release();
    this.hud.destroy();
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.o.dev) this.o.dev.onOrder = null;
    this.o.audio.stopLevel();
    this.releaseScreen?.();
    this.releaseScreen = null;
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.scene.dispose();
    this.o.root.replaceChildren();
  }
}
