import { angleDiff, dist } from '../core/math';
import type { EngineOrder, EventLogEntry, EventType, HullZone, LevelConfig, ShipConfig, Vec2 } from '../data/types';
import {
  cloneShipState,
  createShipState,
  hullPoints,
  hullPointWorld,
  stepShip,
  type HullPoint,
  type ShipState,
} from '../ships/physics';
import type { WorldMap } from '../world/map';
import { SAFETY_MARGIN } from '../world/reachability';
import { currentAt, weatherAt, type WeatherNow } from './weather';

/**
 * Bir bölümün kuralları: fizik adımı + çarpışma + karaya oturma + hedef + süre (şartname §3, §10).
 * Tamamen deterministik: aynı girdi dizisi → aynı sonuç (replay ve testler için).
 *
 * Faz 1 kapsamı: basit bölgesel hasar ve başarısızlık. Su alma, arıza, puan/yıldız Faz 2'de.
 */

/** Bu hızın (m/s) altındaki temaslar hasar vermez (yanaşma sürtünmesi). */
export const IMPACT_DAMAGE_THRESHOLD = 0.4;
/** Çarpışma hasarı = DAMAGE_K × hız². */
export const DAMAGE_K = 6;
/** Karaya oturma hasarı = GROUND_DAMAGE_K × hız². */
export const GROUND_DAMAGE_K = 4;

export type MissionStatus = 'running' | 'success' | 'failed';
export type FailReason = 'grounding' | 'critical_damage' | 'timeout';

export interface MissionInput {
  rudderTargetDeg: number;
  order: EngineOrder;
}

export class Mission {
  readonly level: LevelConfig;
  readonly ship: ShipConfig;
  readonly world: WorldMap;
  readonly sessionId: string;
  readonly hull: HullPoint[];

  state: ShipState;
  /** Bir önceki adımın durumu — çizimde enterpolasyon için. */
  prevState: ShipState;
  time = 0;
  status: MissionStatus = 'running';
  failReason: FailReason | null = null;
  events: EventLogEntry[] = [];
  weather: WeatherNow;
  current: Vec2 = { x: 0, y: 0 };
  /** Toplam kat edilen mesafe (m). */
  distanceTravelled = 0;
  collisions = 0;
  /** Son çarpışma zamanı (titreşim/efekt için). */
  lastImpactAt = -Infinity;
  private eventSeq = 0;

  constructor(level: LevelConfig, ship: ShipConfig, world: WorldMap, sessionId = 'local') {
    this.level = level;
    this.ship = ship;
    this.world = world;
    this.sessionId = sessionId;
    this.hull = hullPoints(ship);
    this.state = createShipState(ship, level.spawn, level.spawn.headingDeg);
    this.prevState = cloneShipState(this.state);
    this.weather = weatherAt(level.weatherTimeline, 0);
    this.log('level_start', { levelId: level.id, shipId: ship.id });
  }

  get distanceToGoal(): number {
    return Math.max(0, dist(this.state.pos, this.level.goal.zone) - this.level.goal.zone.radius);
  }

  private log(type: EventType, details: Record<string, unknown>): void {
    this.events.push({
      eventId: `${this.sessionId}-${++this.eventSeq}`,
      sessionId: this.sessionId,
      timestamp: Math.round(this.time * 1000) / 1000,
      type,
      entityIds: ['player'],
      position: { x: Math.round(this.state.pos.x * 10) / 10, y: Math.round(this.state.pos.y * 10) / 10 },
      details,
    });
  }

  private damage(zone: HullZone, amount: number): void {
    this.state.hp[zone] = Math.max(0, this.state.hp[zone] - amount);
  }

  private fail(reason: FailReason, details: Record<string, unknown> = {}): void {
    if (this.status !== 'running') return;
    this.status = 'failed';
    this.failReason = reason;
    this.state.u = 0;
    this.state.r = 0;
    this.log('level_failed', { reason, ...details });
  }

  /** Gövdenin herhangi bir noktası sert engelde mi? */
  private hullHit(pos: Vec2, heading: number): { point: HullPoint; kind: string } | null {
    for (const p of this.hull) {
      const w = hullPointWorld(p, pos, heading);
      const hit = this.world.hardHit(w.x, w.y);
      if (hit) return { point: p, kind: hit.kind };
    }
    return null;
  }

  step(input: MissionInput, dt: number): void {
    if (this.status !== 'running') return;
    this.prevState = cloneShipState(this.state);
    const s = this.state;

    this.weather = weatherAt(this.level.weatherTimeline, this.time);
    this.current = currentAt(this.level.currents, s.pos);
    const before = { pos: { ...s.pos }, heading: s.headingDeg, u: s.u };

    stepShip(s, this.ship, input, { current: this.current, windFromDeg: this.weather.windFromDeg, windSpeed: this.weather.windSpeed }, dt);
    this.time += dt;

    // --- Sert çarpışma (iskele, kaya, şamandıra, harita sınırı) ---
    const hit = this.hullHit(s.pos, s.headingDeg);
    if (hit) {
      const impact = Math.abs(before.u);
      // Önce yalnızca konumu geri al: dönüş serbestse gemi duvardan sıyrılabilir
      s.pos = { ...before.pos };
      if (this.hullHit(s.pos, s.headingDeg)) {
        s.headingDeg = before.heading;
        s.r = 0;
      }
      s.u = -0.25 * before.u; // küçük geri sekme
      if (impact > IMPACT_DAMAGE_THRESHOLD && hit.kind !== 'edge') {
        const amount = DAMAGE_K * impact * impact;
        this.damage(hit.point.zone, amount);
        this.collisions++;
        this.lastImpactAt = this.time;
        this.log('collision', { with: hit.kind, zone: hit.point.zone, speed: +impact.toFixed(2), damage: +amount.toFixed(1) });
      }
    }

    this.distanceTravelled += dist(before.pos, s.pos);

    // --- Karaya oturma: derinlik < draft + güvenlik payı (şartname §10, T05) ---
    const need = this.ship.draft + SAFETY_MARGIN;
    for (const p of this.hull) {
      const w = hullPointWorld(p, s.pos, s.headingDeg);
      const depth = this.world.depthAt(w.x, w.y);
      if (depth < need) {
        const speed = Math.abs(s.u);
        const amount = GROUND_DAMAGE_K * speed * speed;
        this.damage(p.zone, amount);
        this.lastImpactAt = this.time;
        this.log('grounding', { zone: p.zone, depth: +depth.toFixed(2), draft: this.ship.draft, speed: +speed.toFixed(2), damage: +amount.toFixed(1) });
        this.fail('grounding', { zone: p.zone });
        return;
      }
    }

    // --- Kritik hasar ---
    const zones = Object.keys(s.hp) as HullZone[];
    const broken = zones.find((z) => s.hp[z] <= 0);
    if (broken) {
      this.fail('critical_damage', { zone: broken });
      return;
    }

    // --- Hedef ---
    const g = this.level.goal;
    if (dist(s.pos, g.zone) <= g.zone.radius) {
      const slowEnough = g.maxSpeedOnArrival === undefined || Math.abs(s.u) <= g.maxSpeedOnArrival;
      const headingOk = g.type !== 'dock' || Math.abs(angleDiff(g.headingDeg, s.headingDeg)) <= g.headingToleranceDeg;
      if (slowEnough && headingOk) {
        this.status = 'success';
        this.log('goal_reached', { time: +this.time.toFixed(2) });
        this.log('level_complete', { time: +this.time.toFixed(2), collisions: this.collisions });
        return;
      }
    }

    // --- Süre ---
    const limit = this.level.timeTarget.failAfterSec;
    if (limit !== null && this.time >= limit) this.fail('timeout');
  }

  /** Hedefte ama koşullar sağlanmadıysa oyuncuya ne eksik olduğunu söyler. */
  goalHint(): 'too_fast' | 'wrong_heading' | null {
    const g = this.level.goal;
    if (this.status !== 'running' || dist(this.state.pos, g.zone) > g.zone.radius) return null;
    if (g.maxSpeedOnArrival !== undefined && Math.abs(this.state.u) > g.maxSpeedOnArrival) return 'too_fast';
    if (g.type === 'dock' && Math.abs(angleDiff(g.headingDeg, this.state.headingDeg)) > g.headingToleranceDeg) return 'wrong_heading';
    return null;
  }
}
