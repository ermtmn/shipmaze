import { angleDiff, bearing, clamp, dist, wrap360 } from '../core/math';
import { ENGINE_ORDERS, type AheadOrder, type EngineOrder, type ShipConfig, type TrafficShip, type Vec2 } from '../data/types';
import { CALM, createShipState, stepShip, type Environment, type ShipState } from '../ships/physics';
import { assessRisk, classify, mustGiveWay, type Encounter, type Kin } from './colreg';

/**
 * Trafik gemisi (NPC): rotasında seyreder, oyuncuyla çatışma riski doğunca COLREG'e göre davranır.
 * Fizik oyuncuyla aynıdır (stepShip) — deterministik.
 */

export type NpcMode = 'waiting' | 'route' | 'avoid' | 'stopped' | 'done';

/** Sahne bilgisi: NPC karaya/sığa sürmesin diye. */
export interface Seabed {
  depthAt(x: number, y: number): number;
  isHard(x: number, y: number): boolean;
}

/** Çarpışan geminin beklediği süre (s). */
const HOLD_AFTER_HIT = 10;

export class NpcShip {
  readonly def: TrafficShip;
  readonly cfg: ShipConfig;
  state: ShipState;
  prevState: ShipState;
  mode: NpcMode = 'waiting';
  wp = 1;
  /** Şu anki COLREG rolü (oyuncuya göre, NPC açısından). */
  role: Encounter | null = null;
  private baseOrder: EngineOrder;
  private avoidHeading = 0;
  private lastRiskT = -Infinity;
  private order: EngineOrder = 'stop';

  constructor(def: TrafficShip, cfg: ShipConfig) {
    this.def = def;
    this.cfg = cfg;
    const [a, b] = def.route;
    const p0 = { x: a![0], y: a![1] };
    this.state = createShipState(cfg, p0, bearing(p0, { x: b![0], y: b![1] }));
    this.prevState = { ...this.state, pos: { ...this.state.pos }, hp: { ...this.state.hp } };
    // istenen hıza en yakın makine kademesi
    let best: EngineOrder = 'slow';
    for (const o of ENGINE_ORDERS) if (o !== 'stop' && Math.abs(cfg.movement.maxSpeed * cfg.movement.engineOrderRatios[o] - def.speed) < Math.abs(cfg.movement.maxSpeed * cfg.movement.engineOrderRatios[best] - def.speed)) best = o;
    this.baseOrder = best;
    // başlangıçta seyir hızında olsun (sahneye "park etmiş" gelmesin)
    if (def.startDelaySec === 0) {
      this.state.u = cfg.movement.maxSpeed * cfg.movement.engineOrderRatios[best];
      this.mode = 'route';
    }
  }

  get kin(): Kin {
    return { pos: this.state.pos, headingDeg: this.state.headingDeg, speed: Math.max(0, this.state.u), length: this.cfg.dimensions.length, sailing: this.cfg.sailing === true };
  }

  private target(): Vec2 {
    const p = this.def.route[this.wp]!;
    return { x: p[0], y: p[1] };
  }

  /** Çarpışmada durur; HOLD_AFTER_HIT sonra oyuncu uzaklaşmışsa yoluna devam eder (dar kanal kapalı kalmasın, D-102). */
  stop(): void {
    this.mode = 'stopped';
    this.stoppedAt = null;
  }
  private stoppedAt: number | null = null;

  /** Bir rota yönünde ileriyi yokla: güvenli mi? */
  private clearAhead(heading: number, sea: Seabed | undefined): boolean {
    if (!sea) return true;
    const L = this.cfg.dimensions.length;
    const need = this.cfg.draft + 1.0;
    const h = (heading * Math.PI) / 180;
    const stop = (this.state.u * this.state.u) / (2 * this.cfg.movement.deceleration);
    for (const d of [L * 0.8, L * 1.6, Math.max(L * 2.5, Math.min(stop, L * 6))]) {
      const x = this.state.pos.x + Math.sin(h) * d, y = this.state.pos.y - Math.cos(h) * d;
      if (sea.isHard(x, y) || sea.depthAt(x, y) < need) return false;
    }
    return true;
  }

  step(dt: number, t: number, env: Environment, player: Kin, sea?: Seabed): void {
    this.prevState = { ...this.state, pos: { ...this.state.pos }, hp: { ...this.state.hp } };
    if (this.mode === 'waiting') {
      if (t < this.def.startDelaySec) return;
      this.mode = 'route';
    }
    if (this.mode === 'stopped') {
      this.stoppedAt ??= t;
      const clear = (this.cfg.dimensions.length + player.length) / 2 + 12;
      if (t - this.stoppedAt > HOLD_AFTER_HIT && dist(this.state.pos, player.pos) > clear) {
        this.mode = 'route';
        this.role = null;
        this.lastRiskT = -Infinity;
      }
    }
    if (this.mode === 'done' || this.mode === 'stopped') {
      // Varışta demirli: akıntı/rüzgâr sürüklemez (tutunmuş kabul edilir)
      const held = this.mode === 'done' && Math.abs(this.state.u) < 0.3;
      stepShip(this.state, this.cfg, { order: 'stop', rudderTargetDeg: 0 }, held ? CALM : env, dt);
      if (held) { this.state.u = 0; this.state.r = 0; }
      // durana kadar kayarken bile karaya sürmesin: önü kapalıysa hızı sıfırla
      if (this.state.u > 0.05 && !this.clearAhead(this.state.headingDeg, sea)) this.state.u *= 0.9;
      return;
    }
    const s = this.state;
    const L = this.cfg.dimensions.length;
    // rota noktası
    if (dist(s.pos, this.target()) < Math.max(30, 2 * L)) {
      if (this.wp < this.def.route.length - 1) this.wp++;
      else if (this.def.loop) this.wp = 0;
      else this.mode = 'done';
    }
    let desired = bearing(s.pos, this.target());
    this.order = this.baseOrder;
    // son rota noktasına durma mesafesinden önce yavaşla
    if (!this.def.loop && this.wp === this.def.route.length - 1) {
      const stopD = (s.u * s.u) / (2 * this.cfg.movement.deceleration);
      if (dist(s.pos, this.target()) < stopD * 1.2 + L) this.order = 'stop';
    }
    // önü kapalıysa (rotaya dönerken ada/kıyı) en küçük açık sapmayı bul
    if (!this.clearAhead(desired, sea)) {
      for (const off of [20, -20, 40, -40, 65, -65]) {
        if (this.clearAhead(wrap360(desired + off), sea)) { desired = wrap360(desired + off); break; }
      }
    }

    // COLREG: oyuncuyla risk
    const me = this.kin;
    const r = assessRisk(me, player);
    if (r.risk) {
      this.lastRiskT = t;
      const role = classify(me, player);
      if (this.mode !== 'avoid') {
        this.role = role;
        const giveWay = mustGiveWay(role);
        // Kural 17(b): rotasını koruyan gemi, çatışma yakınsa kendisi de manevra yapar
        const imminent = r.dcpa < r.safe * 0.45 && r.tcpa < 35;
        if (giveWay || imminent) {
          this.mode = 'avoid';
          // sancağa dön; o taraf sığ/kara ise rotada kal ve hız kes (Kural 8: hız azaltma da manevradır)
          const offsets = role === 'overtaking' ? [30, 18] : [40, 25, 15];
          this.avoidHeading = NaN;
          for (const off of offsets) {
            const cand = wrap360(desired + off);
            if (this.clearAhead(cand, sea)) { this.avoidHeading = cand; break; }
          }
        }
      }
    }
    if (this.mode === 'avoid') {
      const turning = Number.isFinite(this.avoidHeading) && this.clearAhead(this.avoidHeading, sea);
      if (turning) desired = this.avoidHeading;
      // dönemiyorsa rotada yavaşla; yalnızca çatışma çok yakınsa dur (dar kanalı tıkamamak için)
      if (!turning) this.order = r.risk && r.dcpa < r.safe * 0.25 && r.tcpa < 20 ? 'stop' : 'dead_slow';
      else if (r.risk && r.dcpa < r.safe * 0.5) this.order = ENGINE_ORDERS[Math.max(1, ENGINE_ORDERS.indexOf(this.baseOrder as AheadOrder) - 1)]!;
      // risk geçtikten 6 s sonra rotaya dön
      if (t - this.lastRiskT > 6) {
        this.mode = 'route';
        this.role = null;
      }
    } else if (!r.risk && t - this.lastRiskT > 6) this.role = null;

    // her durumda: rota üzerinde de önü kapalıysa yavaşla (karaya asla sürme)
    if (!this.clearAhead(s.headingDeg, sea) && !this.clearAhead(desired, sea)) this.order = 'stop';
    const err = angleDiff(s.headingDeg, desired);
    const rudder = clamp(err * 1.4 - s.r * (0.6 + L / 60), -this.cfg.rudder.limitDeg, this.cfg.rudder.limitDeg);
    stepShip(s, this.cfg, { order: this.order, rudderTargetDeg: rudder }, env, dt);
  }
}

/** Yönlü dikdörtgen (gemi gövdesi) içinde mi? */
export function insideHull(p: Vec2, s: ShipState, L: number, B: number): boolean {
  const h = (s.headingDeg * Math.PI) / 180;
  const fx = Math.sin(h), fy = -Math.cos(h);
  const dx = p.x - s.pos.x, dy = p.y - s.pos.y;
  const along = dx * fx + dy * fy;
  const across = dx * -fy + dy * fx;
  // baş tarafı daralır (sivri pruva)
  const halfB = (B / 2) * (along > L * 0.25 ? Math.max(0.15, 1 - (along - L * 0.25) / (L * 0.25)) : 1);
  return Math.abs(along) <= L / 2 && Math.abs(across) <= halfB;
}
