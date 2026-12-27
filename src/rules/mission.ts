import { angleDiff, bearing, clamp, dist, headingVec } from '../core/math';
import type { EngineOrder, EventLogEntry, EventType, HullZone, LevelConfig, ShipConfig, Vec2 } from '../data/types';
import {
  cloneShipState,
  createShipState,
  effectiveDraft,
  hullPoints,
  hullPointWorld,
  stepShip,
  type HullPoint,
  type ShipState,
  orderRatio,
} from '../ships/physics';
import type { WorldMap } from '../world/map';
import { SAFETY_MARGIN } from '../world/reachability';
import { currentAt, weatherAt, type WeatherNow } from './weather';
import { shipWaveMotion, shoalFactor, waveField, WAVE_AMP, type ShipWaveMotion } from '../core/waves';
import { ColregJudge, type Kin } from './colreg';
import { insideHull, NpcShip } from './traffic';

/**
 * Bir bölümün kuralları (şartname §3, §10): fizik adımı + çarpışma + karaya oturma + su alma/batma
 * + makine/dümen arızası + hedef + süre. Tamamen deterministik (replay ve testler için).
 */

/** Bu hızın (m/s) altındaki temaslar hasar vermez (yanaşma sürtünmesi). */
export const IMPACT_DAMAGE_THRESHOLD = 0.4;
/** Çarpışma hasarı = DAMAGE_K × hız² × kütle sınıfı katsayısı. */
export const DAMAGE_K = 6;
/** Karaya oturma hasarı = GROUND_DAMAGE_K × hız². */
export const GROUND_DAMAGE_K = 4;
/** Su alma: saniyede FLOOD_K × Σ(bölge su alma katsayısı × sızıntı). */
export const FLOOD_K = 0.012;
/** Bölge hasarı bu oranı aşınca su almaya başlar. */
export const LEAK_START = 0.3;
/** Dümen sağlığı bu oranın altına inerse dümen sıkışır. */
export const RUDDER_JAM_BELOW = 0.25;
/** Kıçtan gelen darbenin dümen ve makineye aktarılan payı. */
const STERN_TO_RUDDER = 0.6;
const STERN_TO_ENGINE = 0.4;
/** Puanlama: bu kadar (m) fazladan su derinliği yoksa "riskli seyir" sayılır. */
export const RISK_CLEARANCE = 1.0;

const MASS_FACTOR: Record<ShipConfig['massClass'], number> = { light: 1, medium: 1.6, heavy: 4, very_heavy: 8 };
/** Engel türüne göre darbe şiddeti: şamandıra hafif, kaya ve iskele sert. */
const OBSTACLE_FACTOR: Record<string, number> = { buoy: 0.15, pier: 1, rock: 1.2, land: 1 };

export type MissionStatus = 'running' | 'success' | 'failed';
export type FailReason = 'grounding' | 'sinking' | 'timeout';

export interface MissionInput {
  rudderTargetDeg: number;
  order: EngineOrder;
}

/** Puanlama için biriken ölçümler. */
export interface MissionMetrics {
  /** Sığa veya engele tehlikeli yakın geçen süre (s). */
  riskSeconds: number;
  /** Dümen gerçek açısındaki toplam değişim (°). */
  rudderWork: number;
  /** Yakıt göstergesi: ∫ (makine oranı)^1.5 dt. */
  fuel: number;
  /** Varışta hız (m/s) ve yön hatası (°). */
  arrivalSpeed: number | null;
  arrivalHeadingError: number | null;
  maxFlood: number;
}

/** Sınıra bu kadar yaklaşınca uyarı (m). */
const EDGE_WARN = 40;
/** Sıkışma: bu kadar saniye boyunca … */
const STUCK_SEC = 8;
/** … bu mesafeden az yer değiştirme (m). */
const STUCK_MIN_MOVE = 2;

export class Mission {
  readonly level: LevelConfig;
  readonly ship: ShipConfig;
  readonly world: WorldMap;
  readonly sessionId: string;
  readonly hull: HullPoint[];

  state: ShipState;
  prevState: ShipState;
  time = 0;
  status: MissionStatus = 'running';
  failReason: FailReason | null = null;
  events: EventLogEntry[] = [];
  weather: WeatherNow;
  current: Vec2 = { x: 0, y: 0 };
  distanceTravelled = 0;
  collisions = 0;
  lastImpactAt = -Infinity;
  /** Son ana kadar hasar alan bölge (efekt/ses için). */
  lastImpactZone: HullZone | null = null;
  metrics: MissionMetrics = { riskSeconds: 0, rudderWork: 0, fuel: 0, arrivalSpeed: null, arrivalHeadingError: null, maxFlood: 0 };
  /** Anlık risk (HUD ve dinamik müzik için): 0 güvenli … 1 tehlikeli. */
  risk = 0;
  /** Son adımın dalga hareketi (görsel ile aynı dalga alanı). */
  waveMotion: ShipWaveMotion = { heave: 0, pitch: 0, roll: 0 };
  /** Trafik gemileri (COLREG'e göre davranır). */
  readonly npcs: NpcShip[] = [];
  /** Oyuncunun COLREG davranışını değerlendiren hakem. */
  readonly colreg = new ColregJudge();
  /** Harita sınırına 40 m'den yakın mı (HUD uyarısı için). */
  nearEdge = false;
  /** Gövdenin harita sınırına en kısa uzaklığı (m). */
  private edgeClear = Infinity;
  /** Römorkör kurtarma sayısı ve son kurtarma anı (sıkışma güvenlik ağı, D-14). */
  rescues = 0;
  /** Kazadan sonra devam sayısı (D-31; en fazla 1). */
  revives = 0;
  lastRescueAt = -Infinity;
  /** Son güvenli konumlar (saniyede bir, en fazla 40). */
  private crumbs: { pos: Vec2; heading: number }[] = [];
  /** Sıkışma tespiti için saniyelik konum örnekleri. */
  private moveSamples: Vec2[] = [];
  private nextSampleAt = 0;
  private eventSeq = 0;
  private flooding = false;

  /**
   * @param catalog trafik gemilerinin ShipConfig'leri (id → config). Verilmezse trafik oluşturulmaz.
   */
  constructor(level: LevelConfig, ship: ShipConfig, world: WorldMap, sessionId = 'local', catalog?: Partial<Record<string, ShipConfig>>) {
    this.level = level;
    this.ship = ship;
    this.world = world;
    this.sessionId = sessionId;
    this.hull = hullPoints(ship);
    this.state = createShipState(ship, level.spawn, level.spawn.headingDeg);
    this.prevState = cloneShipState(this.state);
    this.weather = weatherAt(level.weatherTimeline, 0);
    for (const tdef of level.traffic ?? []) {
      const cfg = catalog?.[tdef.shipId];
      if (cfg) this.npcs.push(new NpcShip(tdef, cfg));
    }
    this.log('level_start', { levelId: level.id, shipId: ship.id, traffic: this.npcs.length });
  }

  get playerKin(): Kin {
    return { pos: this.state.pos, headingDeg: this.state.headingDeg, speed: Math.max(0, this.state.u), length: this.ship.dimensions.length, sailing: this.ship.sailing === true };
  }

  private seabed = { depthAt: (x: number, y: number) => this.world.depthAt(x, y), isHard: (x: number, y: number) => this.world.hardHit(x, y) !== null, isOutside: (x: number, y: number) => !this.world.isInBounds({ x, y }) };

  private judgeLog = (type: 'colreg_warning' | 'colreg_violation', details: Record<string, unknown>) => this.log(type, details);

  /** Oyuncunun bulunduğu yerden verilen yönde kıyı/sığlık/engel var mı (kaptan önerisi ve hakem için, D-93). */
  readonly courseBlocked = (headingDeg: number, range: number): boolean => {
    const f = headingVec(headingDeg), p = this.state.pos;
    const need = this.ship.draft + SAFETY_MARGIN;
    const step = Math.max(6, this.ship.dimensions.length * 0.5);
    for (let d = this.ship.dimensions.length * 0.7; d <= range; d += step) {
      const x = p.x + f.x * d, y = p.y + f.y * d;
      const hit = this.world.hardHit(x, y);
      if ((hit && hit.kind !== 'edge') || this.world.depthAt(x, y) < need) return true;
    }
    return false;
  };

  /** Süre sınırına kalan saniye; sınır yoksa null. */
  get timeLeft(): number | null {
    const limit = this.level.timeTarget.failAfterSec;
    return limit === null ? null : Math.max(0, limit - this.time);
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

  /** Bölge hasarı; kıç darbesi dümen ve makineye de geçer. */
  private damage(zone: HullZone, amount: number): void {
    const s = this.state;
    s.hp[zone] = Math.max(0, s.hp[zone] - amount);
    this.lastImpactZone = zone;
    if (zone === 'stern') {
      const rudderBefore = s.rudderHP;
      const engineBefore = s.engineHP;
      s.rudderHP = Math.max(0, s.rudderHP - amount * STERN_TO_RUDDER);
      s.engineHP = Math.max(0, s.engineHP - amount * STERN_TO_ENGINE);
      if (!s.rudderJammed && s.rudderHP / this.ship.systems.rudderHP < RUDDER_JAM_BELOW && rudderBefore / this.ship.systems.rudderHP >= RUDDER_JAM_BELOW) {
        s.rudderJammed = true;
        this.log('system_failure', { system: 'rudder', jammedAtDeg: +s.rudderDeg.toFixed(1) });
      }
      if (s.engineHP <= 0 && engineBefore > 0) this.log('system_failure', { system: 'engine' });
    }
  }

  private fail(reason: FailReason, details: Record<string, unknown> = {}): void {
    if (this.status !== 'running') return;
    this.colreg.finish(this.judgeLog);
    this.status = 'failed';
    this.failReason = reason;
    this.state.u = 0;
    this.state.r = 0;
    this.log('level_failed', { reason, ...details });
  }

  private hullHit(pos: Vec2, heading: number): { point: HullPoint; kind: string } | null {
    for (const p of this.hull) {
      const w = hullPointWorld(p, pos, heading);
      const hit = this.world.hardHit(w.x, w.y);
      if (hit && hit.kind !== 'edge') return { point: p, kind: hit.kind }; // sınır ayrı ele alınır (edgePush)
    }
    return null;
  }

  /** Gövde noktaları haritanın dışına taşarsa gemiyi içeri kaydırır; dışa doğru hız bileşeni söner. */
  private edgePush(s: ShipState): void {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of this.hull) {
      const w = hullPointWorld(p, s.pos, s.headingDeg);
      minX = Math.min(minX, w.x); maxX = Math.max(maxX, w.x); minY = Math.min(minY, w.y); maxY = Math.max(maxY, w.y);
    }
    const W = this.world.width, H = this.world.height;
    this.edgeClear = Math.min(minX, minY, W - maxX, H - maxY);
    this.nearEdge = this.edgeClear < EDGE_WARN;
    const dx = Math.max(0, -minX) - Math.max(0, maxX - W);
    const dy = Math.max(0, -minY) - Math.max(0, maxY - H);
    if (dx === 0 && dy === 0) return;
    s.pos = { x: s.pos.x + dx, y: s.pos.y + dy };
    // Baş sınıra dönükse ilerleme yavaşça söner (duvara "yapışma" yok, boyunca kayabilir)
    const f = headingVec(s.headingDeg);
    if (f.x * -dx + f.y * -dy > 0 && s.u > 0) s.u *= 0.96;
  }

  /**
   * Makine çalışırken gemi 8 s boyunca 2 m'den az yer değiştirirse (bir engele/sınıra kenetlenme),
   * römorkör gemiyi son güvenli konumlardan birine, en az bir boy geriye çeker. Puan: çarpışma gibi sayılır.
   */
  private trackStuck(input: MissionInput, minClear: number): void {
    if (this.time < this.nextSampleAt) return;
    this.nextSampleAt = this.time + 1;
    const s = this.state;
    const safe = minClear > 1 && this.edgeClear > 12 && !this.hullHit(s.pos, s.headingDeg);
    if (safe) {
      this.crumbs.push({ pos: { ...s.pos }, heading: s.headingDeg });
      if (this.crumbs.length > 40) this.crumbs.shift();
    }
    this.moveSamples.push({ ...s.pos });
    if (this.moveSamples.length > STUCK_SEC + 1) this.moveSamples.shift();
    const engineOn = input.order !== 'stop' && s.engineHP > 0;
    if (!engineOn) { this.moveSamples = [{ ...s.pos }]; return; }
    if (this.moveSamples.length <= STUCK_SEC) return;
    const maxMove = Math.max(...this.moveSamples.map((p) => dist(p, s.pos)));
    if (maxMove >= STUCK_MIN_MOVE) return;
    this.moveToSafeCrumb();
    this.rescues++;
    this.lastRescueAt = this.time;
    this.moveSamples = [{ ...s.pos }];
    this.log('rescue', { x: Math.round(s.pos.x), y: Math.round(s.pos.y) });
  }

  /** Gemiyi son güvenli konumlardan birine, en az bir boy (≥ 25 m) geriye alır ve durdurur. */
  private moveToSafeCrumb(): void {
    const s = this.state;
    const back = Math.max(25, this.ship.dimensions.length);
    let target: { pos: Vec2; heading: number } | undefined;
    for (let i = this.crumbs.length - 1; i >= 0; i--) if (dist(this.crumbs[i]!.pos, s.pos) >= back) { target = this.crumbs[i]; break; }
    target ??= this.crumbs[0] ?? { pos: { ...this.level.spawn }, heading: this.level.spawn.headingDeg };
    s.pos = { ...target.pos };
    s.headingDeg = target.heading;
    s.u = 0; s.r = 0; s.rudderDeg = 0;
    this.prevState = cloneShipState(s);
  }

  /** Kazadan sonra devam (D-31, D-110; ücretsiz): yalnız kaza (karaya oturma) ya da batmadan sonra ve görev başına bir kez. */
  canRevive(): boolean {
    return this.status === 'failed' && (this.failReason === 'grounding' || this.failReason === 'sinking') && this.revives === 0;
  }

  /**
   * Hasar onarılır, su boşaltılır, gemi son güvenli konuma alınıp durdurulur ve görev kaldığı yerden sürer.
   * Süre işlemeye devam eder. Puan: hasar ölçütü 0, üç yıldız alınamaz; liderlik tablosuna girmez (revives > 0).
   */
  revive(): boolean {
    if (!this.canRevive()) return false;
    const s = this.state;
    s.hp = { ...this.ship.hpByZone };
    s.engineHP = this.ship.systems.engineHP;
    s.rudderHP = this.ship.systems.rudderHP;
    s.flood = 0;
    s.rudderJammed = false;
    this.flooding = false;
    this.moveToSafeCrumb();
    this.revives++;
    this.status = 'running';
    this.failReason = null;
    this.moveSamples = [{ ...s.pos }];
    this.log('revive', { x: Math.round(s.pos.x), y: Math.round(s.pos.y) });
    return true;
  }

  /** Bölgelerin sızıntı oranı: hasar %30'u geçince başlar, bölge tamamen kırıksa 1.5. */
  leakRate(): number {
    let inflow = 0;
    for (const z of Object.keys(this.state.hp) as HullZone[]) {
      const max = this.ship.hpByZone[z];
      const dmg = 1 - this.state.hp[z] / max;
      const leak = this.state.hp[z] <= 0 ? 1.5 : clamp((dmg - LEAK_START) / (1 - LEAK_START), 0, 1);
      inflow += leak * this.ship.floodRateByZone[z];
    }
    return inflow * FLOOD_K;
  }

  step(input: MissionInput, dt: number): void {
    if (this.status !== 'running') return;
    this.prevState = cloneShipState(this.state);
    const s = this.state;

    this.weather = weatherAt(this.level.weatherTimeline, this.time);
    this.current = currentAt(this.level.currents, s.pos);
    const before = { pos: { ...s.pos }, heading: s.headingDeg, u: s.u, rudder: s.rudderDeg };

    // Dalga: aynı alan sahnede de çizilir. Küçük gemi çok, büyük gemi az etkilenir.
    const field = waveField(this.weather.keyframe.waveState, this.weather.windFromDeg);
    const L = this.ship.dimensions.length;
    this.waveMotion = shipWaveMotion(field, s.pos.x, s.pos.y, s.headingDeg, L, this.ship.dimensions.beam, this.time, shoalFactor(this.world.depthAt(s.pos.x, s.pos.y)));
    const sea = Math.min(1, field.amp / WAVE_AMP.very_rough);
    const sizeK = Math.min(1, Math.pow(8 / L, 0.5));
    const waveYaw = this.waveMotion.roll * 30 * sizeK * (0.3 + Math.min(1, Math.abs(s.u) / this.ship.movement.maxSpeed));
    const waveSpeedFactor = 1 - 0.14 * sea * sizeK;
    // Trafik gemileri önce hareket eder (oyuncunun bir önceki durumunu görür) — deterministik sıra
    const pk = this.playerKin;
    for (const n of this.npcs) {
      const cur = currentAt(this.level.currents, n.state.pos);
      n.step(dt, this.time, { current: cur, windFromDeg: this.weather.windFromDeg, windSpeed: this.weather.windSpeed }, pk, this.seabed);
    }
    stepShip(s, this.ship, input, { current: this.current, windFromDeg: this.weather.windFromDeg, windSpeed: this.weather.windSpeed, waveYaw, waveSpeedFactor }, dt);
    this.time += dt;
    this.metrics.rudderWork += Math.abs(s.rudderDeg - before.rudder);
    this.metrics.fuel += Math.pow(s.engineHP > 0 ? Math.abs(orderRatio(this.ship, input.order)) : 0, 1.5) * dt;

    // --- Harita sınırı: görünmez duvar değil, gemiyi içeri iten yumuşak sınır (D-14) ---
    this.edgePush(s);

    // --- Sert çarpışma ---
    const hit = this.hullHit(s.pos, s.headingDeg);
    if (hit) {
      const impact = Math.abs(before.u);
      s.pos = { ...before.pos };
      if (this.hullHit(s.pos, s.headingDeg)) {
        s.headingDeg = before.heading;
        s.r = 0;
      }
      s.u = -0.25 * before.u;
      if (impact > IMPACT_DAMAGE_THRESHOLD && hit.kind !== 'edge') {
        const amount = DAMAGE_K * impact * impact * MASS_FACTOR[this.ship.massClass] * (OBSTACLE_FACTOR[hit.kind] ?? 1);
        this.damage(hit.point.zone, amount);
        this.collisions++;
        this.lastImpactAt = this.time;
        this.log('collision', { with: hit.kind, zone: hit.point.zone, speed: +impact.toFixed(2), damage: +amount.toFixed(1) });
      }
    }
    // --- Gemi–gemi çarpışması ---
    for (const n of this.npcs) {
      if (n.mode === 'waiting') continue;
      const nL = n.cfg.dimensions.length, nB = n.cfg.dimensions.beam;
      if (dist(s.pos, n.state.pos) > (nL + this.ship.dimensions.length) / 2 + 5) continue;
      let hitZone: HullZone | null = null;
      for (const p of this.hull) {
        if (insideHull(hullPointWorld(p, s.pos, s.headingDeg), n.state, nL, nB)) { hitZone = p.zone; break; }
      }
      if (!hitZone) {
        const pL = this.ship.dimensions.length, pB = this.ship.dimensions.beam;
        for (const fwd of [nL / 2, nL / 4, 0, -nL / 4, -nL / 2]) for (const side of [-nB / 2, 0, nB / 2]) {
          const w = hullPointWorld({ fwd, side, zone: 'bow' }, n.state.pos, n.state.headingDeg);
          if (insideHull(w, s, pL, pB)) { hitZone = angleDiff(s.headingDeg, bearing(s.pos, w)) > 0 ? 'starboard' : 'port'; break; }
        }
      }
      if (!hitZone) continue;
      const vp = headingVec(s.headingDeg), vn = headingVec(n.state.headingDeg);
      const rel = Math.hypot(vp.x * before.u - vn.x * n.state.u, vp.y * before.u - vn.y * n.state.u);
      s.pos = { ...before.pos };
      s.u = -0.2 * before.u;
      n.state.u = 0;
      n.stop();
      this.colreg.markCollision(n.def.id);
      if (rel > IMPACT_DAMAGE_THRESHOLD) {
        const amount = DAMAGE_K * rel * rel * Math.max(MASS_FACTOR[this.ship.massClass], MASS_FACTOR[n.cfg.massClass] * 0.8);
        this.damage(hitZone, amount);
        this.collisions++;
        this.lastImpactAt = this.time;
        this.log('collision', { with: 'ship', npcId: n.def.id, zone: hitZone, speed: +rel.toFixed(2), damage: +amount.toFixed(1) });
      }
    }
    this.colreg.update(this.time, this.playerKin, this.npcs.filter((n) => n.mode !== 'waiting').map((n) => ({ id: n.def.id, kin: n.kin })), this.judgeLog, this.weather.visibilityMeters, this.courseBlocked);

    this.distanceTravelled += dist(before.pos, s.pos);

    // --- Su alma / batma ---
    const inflow = this.leakRate();
    if (inflow > 0) {
      if (!this.flooding) {
        this.flooding = true;
        this.log('damage', { flooding: true, inflowPerSec: +inflow.toFixed(4) });
      }
      s.flood = Math.min(1, s.flood + inflow * dt);
      this.metrics.maxFlood = Math.max(this.metrics.maxFlood, s.flood);
      if (s.flood >= 1) {
        this.fail('sinking');
        return;
      }
    }

    // --- Karaya oturma: derinlik < efektif draft + güvenlik payı (§10, T05) ---
    const need = effectiveDraft(this.ship, s) + SAFETY_MARGIN;
    let minClear = Infinity;
    for (const p of this.hull) {
      const w = hullPointWorld(p, s.pos, s.headingDeg);
      const depth = this.world.depthAt(w.x, w.y);
      minClear = Math.min(minClear, depth - need);
      if (depth < need) {
        const speed = Math.abs(s.u);
        const amount = GROUND_DAMAGE_K * speed * speed * MASS_FACTOR[this.ship.massClass];
        this.damage(p.zone, amount);
        this.lastImpactAt = this.time;
        this.log('grounding', { zone: p.zone, depth: +depth.toFixed(2), draft: +effectiveDraft(this.ship, s).toFixed(2), speed: +speed.toFixed(2), damage: +amount.toFixed(1) });
        this.fail('grounding', { zone: p.zone });
        return;
      }
    }
    // Risk: sığa yakınlık veya baş önünde engel
    const probe = hullPointWorld({ fwd: this.ship.dimensions.length / 2 + Math.max(2.5, Math.abs(s.u) * 1.5), side: 0, zone: 'bow' }, s.pos, s.headingDeg);
    const ahead = this.world.hardHit(probe.x, probe.y);
    const nearShallow = minClear < RISK_CLEARANCE;
    this.risk = clamp(Math.max(nearShallow ? 1 - minClear / RISK_CLEARANCE : 0, ahead && ahead.kind !== 'edge' ? 1 : 0, s.flood * 1.5), 0, 1);
    if (nearShallow || (ahead && ahead.kind !== 'edge' && Math.abs(s.u) > IMPACT_DAMAGE_THRESHOLD)) this.metrics.riskSeconds += dt;

    // --- Sıkışma güvenlik ağı (D-14) ---
    this.trackStuck(input, minClear);

    // --- Hedef ---
    const g = this.level.goal;
    if (dist(s.pos, g.zone) <= g.zone.radius) {
      // D-11: yanaşmada (dock) daireye ok yönünde girmek yeterli; hız şartı yok (varış hızı yalnızca puanı etkiler)
      const slowEnough = g.type === 'dock' || g.maxSpeedOnArrival === undefined || Math.abs(s.u) <= g.maxSpeedOnArrival;
      const headingErr = g.type === 'dock' ? Math.abs(angleDiff(g.headingDeg, s.headingDeg)) : 0;
      const headingOk = g.type !== 'dock' || headingErr <= g.headingToleranceDeg;
      if (slowEnough && headingOk) {
        this.colreg.finish(this.judgeLog);
        this.status = 'success';
        this.metrics.arrivalSpeed = Math.abs(s.u);
        this.metrics.arrivalHeadingError = headingErr;
        this.log('goal_reached', { time: +this.time.toFixed(2) });
        this.log('level_complete', { time: +this.time.toFixed(2), collisions: this.collisions });
        return;
      }
    }

    // --- Süre ---
    const limit = this.level.timeTarget.failAfterSec;
    if (limit !== null && this.time >= limit) this.fail('timeout');
  }

  goalHint(): 'too_fast' | 'wrong_heading' | null {
    const g = this.level.goal;
    if (this.status !== 'running' || dist(this.state.pos, g.zone) > g.zone.radius) return null;
    if (g.type !== 'dock' && g.maxSpeedOnArrival !== undefined && Math.abs(this.state.u) > g.maxSpeedOnArrival) return 'too_fast';
    if (g.type === 'dock' && Math.abs(angleDiff(g.headingDeg, this.state.headingDeg)) > g.headingToleranceDeg) return 'wrong_heading';
    return null;
  }
}
