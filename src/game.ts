import { FixedStepper } from './core/loop';
import { ENGINE_ORDERS, type EngineOrder, type LevelConfig, type MapConfig, type PlayerSettings, type ShipConfig } from './data/types';
import type { DevKeyboard } from './input/devKeyboard';
import type { TiltSensor } from './input/sensor';
import { rudderTargetFromTilt, TiltFilter } from './input/tilt';
import { Mission } from './rules/mission';
import { Camera } from './ui/camera';
import { Hud } from './ui/hud';
import { t } from './ui/i18n';
import { Renderer } from './ui/renderer';
import { WorldMap } from './world/map';

export interface GameOptions {
  root: HTMLElement;
  level: LevelConfig;
  ship: ShipConfig;
  map: MapConfig;
  settings: PlayerSettings;
  sensor: TiltSensor;
  /** Yalnızca ?dev=1 ise verilir. */
  dev: DevKeyboard | null;
  onEnd: (m: Mission) => void;
  onPause: () => void;
}

/** Bir bölüm oturumu: sabit adımlı döngü, giriş, çizim ve HUD'u birbirine bağlar. */
export class GameSession {
  readonly mission: Mission;
  private o: GameOptions;
  private canvas = document.createElement('canvas');
  private renderer: Renderer;
  private hud: Hud;
  private camera = new Camera();
  private stepper = new FixedStepper();
  private filter = new TiltFilter();
  private order: EngineOrder;
  private rudderTarget = 0;
  private raf = 0;
  private last = 0;
  private paused = false;
  private ended = false;
  private endTimer = 0;
  private wakeLock: { release: () => Promise<void> } | null = null;
  private lastVibrateAt = -Infinity;

  constructor(o: GameOptions) {
    this.o = o;
    this.mission = new Mission(o.level, o.ship, new WorldMap(o.map), crypto.randomUUID?.() ?? String(Date.now()));
    this.order = o.level.spawn.engineOrder;
    this.canvas.className = 'game-canvas';
    this.renderer = new Renderer(this.canvas);
    this.renderer.setMap(o.map);
    this.hud = new Hud({ onOrder: (ord) => (this.order = ord), onPause: () => o.onPause() });
    o.root.replaceChildren(this.canvas, this.hud.root);
    if (o.dev) {
      o.dev.tilt = 0;
      o.dev.onOrder = (d) => {
        if (typeof d === 'string') this.order = d;
        else {
          const i = ENGINE_ORDERS.indexOf(this.order) + d;
          this.order = ENGINE_ORDERS[Math.max(0, Math.min(ENGINE_ORDERS.length - 1, i))]!;
        }
      };
    }
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.onResize();
    this.hud.setup(this.mission, this.camera);
    this.requestWakeLock();
  }

  private onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.resize(w, h);
    const ins = this.hud.insets();
    this.camera.configure(this.o.map.size.w, this.o.map.size.h, this.o.ship.dimensions.length, { width: w, height: h, insetTop: ins.top, insetBottom: ins.bottom }, this.mission.state.pos);
  };

  private onVisibility = () => {
    if (document.hidden && !this.paused && !this.ended) this.o.onPause();
  };

  private async requestWakeLock() {
    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
      this.wakeLock = (await nav.wakeLock?.request('screen')) ?? null;
    } catch {
      /* desteklenmiyor veya reddedildi — oyun etkilenmez */
    }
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
  }

  resume(): void {
    if (this.ended) return;
    this.paused = false;
    this.last = performance.now();
    this.stepper.reset();
  }

  private step = (dt: number) => {
    const raw = this.o.dev ? this.o.dev.update(dt) : this.o.sensor.rawTilt;
    const filtered = this.filter.update(raw, dt);
    this.rudderTarget = rudderTargetFromTilt(filtered, this.o.settings.tilt, this.o.ship.rudder.limitDeg);
    this.mission.step({ order: this.order, rudderTargetDeg: this.rudderTarget }, dt);
    this.renderer.updateEffects(this.mission.state, this.o.ship, dt);
    this.camera.update(this.mission.state.pos, this.mission.state.headingDeg, this.mission.state.u, dt);
    const m = this.mission;
    if (m.lastImpactAt === m.time && m.time - this.lastVibrateAt > 0.5 && this.o.settings.vibration) {
      this.lastVibrateAt = m.time;
      navigator.vibrate?.(m.status === 'running' ? 120 : 300);
    }
  };

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    let alpha = 1;
    if (!this.paused) {
      if (this.mission.status === 'running') {
        alpha = this.stepper.advance(dt, this.step);
      } else if (!this.ended) {
        // sonuç ekranından önce kısa bir an sahne görünsün
        this.renderer.updateEffects(this.mission.state, this.o.ship, dt);
        this.endTimer += dt;
        if (this.endTimer > 1.1) {
          this.ended = true;
          this.o.onEnd(this.mission);
        }
      }
    }
    const m = this.mission;
    this.renderer.render(this.camera, m.level, this.o.ship, m.state, m.prevState, m.status === 'running' ? alpha : 1);
    const sensorLost = !this.o.dev && this.o.sensor.isStale() ? t('hud.sensor_lost') : null;
    this.hud.update(m, this.camera, this.rudderTarget, this.order, sensorLost);
  };

  destroy(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.o.dev) this.o.dev.onOrder = null;
    this.wakeLock?.release().catch(() => undefined);
    this.o.root.replaceChildren();
  }
}
