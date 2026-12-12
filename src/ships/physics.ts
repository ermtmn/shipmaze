import { clamp, DEG, headingVec, wrap360 } from '../core/math';
import { ASTERN_POWER, type AheadOrder, type EngineOrder, type HullZone, type ShipConfig, type Vec2 } from '../data/types';

/**
 * Yarı gerçekçi gemi hareketi (şartname §5). Tam hidrodinamik değil; amaç sezgisel ama
 * gemiye özgü his: atalet, hıza bağlı dümen etkisi, durma mesafesi, rüzgâr/akıntı kayması.
 *
 * Model (her sabit adımda):
 *  1. Dümen gerçek açısı hedefe rudderRateDegSec hızıyla yaklaşır.
 *  2. İleri hız (u) makine hedefine acceleration / deceleration ile yaklaşır; dümen basınca hafif hız kaybı.
 *  3. Dönüş hızı r: dr/dt = yawGain·δn·flow/L·TURN_K − yawDamping·r
 *     flow = max(|u|, pervane akışı) → dururken dümen etkisizdir, makine çalışırken az da olsa döner.
 *  4. Konum += ileri hız + akıntı·currentFactor + rüzgâr kayması·windArea.
 */

/** Dönüş katsayısı (derece). Motorlu teknede tam yol + tam dümen ≈ 20°/s, dönüş çapı ≈ 4 boy. */
export const TURN_K = 25;
/** Pervane akışının dümene etkisi (makine hedef hızının oranı). */
export const PROP_WASH = 0.45;
/** Rüzgâr kayma katsayısı: kayma hızı = rüzgâr hızı · windArea · WIND_K. */
export const WIND_K = 0.04;
/** Tam dümende hedef hız kaybı oranı. */
export const RUDDER_DRAG = 0.12;

export interface ShipState {
  pos: Vec2;
  headingDeg: number;
  /** İleri hız (m/s), negatif = geri kayma (çarpışma sekmesi). */
  u: number;
  /** Dönüş hızı (°/s), + = sancağa (saat yönü). */
  r: number;
  /** Gerçek dümen açısı (°), + = sancak. */
  rudderDeg: number;
  hp: Record<HullZone, number>;
  engineHP: number;
  rudderHP: number;
  /** Alınan su (0..1). 1 = batma. Hızı düşürür, su çekimini artırır. */
  flood: number;
  /** Dümen sıkıştı: gerçek açı artık değişmez (şartname §10, T06). */
  rudderJammed: boolean;
}

export interface ShipControls {
  /** Hedef dümen açısı (°), + sancak. Eğim girişinden gelir. */
  rudderTargetDeg: number;
  order: EngineOrder;
}

export interface Environment {
  /** Akıntı hız vektörü (m/s, dünya koordinatı). */
  current: Vec2;
  /** Rüzgârın geldiği yön (°) ve hızı (m/s). */
  windFromDeg: number;
  windSpeed: number;
  /** Dalga kaynaklı dönme ivmesi (°/s²) ve hız çarpanı (0..1) — dalgalı denizde kontrol güçleşir (§9). */
  waveYaw?: number;
  waveSpeedFactor?: number;
}

export const CALM: Environment = { current: { x: 0, y: 0 }, windFromDeg: 0, windSpeed: 0 };

export function createShipState(cfg: ShipConfig, pos: Vec2, headingDeg: number): ShipState {
  return {
    pos: { ...pos },
    headingDeg: wrap360(headingDeg),
    u: 0,
    r: 0,
    rudderDeg: 0,
    hp: { ...cfg.hpByZone },
    engineHP: cfg.systems.engineHP,
    rudderHP: cfg.systems.rudderHP,
    flood: 0,
    rudderJammed: false,
  };
}

export function cloneShipState(s: ShipState): ShipState {
  return { ...s, pos: { ...s.pos }, hp: { ...s.hp } };
}


/** Hasar oranına göre sistem verimi: sağlamken 1, ağır hasarda 0.3; tamamen arızalıysa 0. */
export function systemEfficiency(current: number, max: number): number {
  if (current <= 0) return 0;
  return 0.3 + 0.7 * clamp(current / max, 0, 1);
}

/** Su alınca artan efektif su çekimi (m). */
export function effectiveDraft(cfg: ShipConfig, s: ShipState): number {
  return cfg.draft * (1 + 0.35 * s.flood);
}

/** Kademenin işaretli oranı: ileri 0..1, geri −ASTERN_POWER..0. */
export function orderRatio(cfg: ShipConfig, order: EngineOrder): number {
  if (order.startsWith('astern_')) return -ASTERN_POWER * cfg.movement.engineOrderRatios[order.slice(7) as AheadOrder];
  return cfg.movement.engineOrderRatios[order as AheadOrder];
}

export function engineTargetSpeed(cfg: ShipConfig, order: EngineOrder, engineEff = 1): number {
  return cfg.movement.maxSpeed * orderRatio(cfg, order) * engineEff;
}

/** Bir sabit adım. `s` yerinde güncellenir (60 Hz'te çöp üretmemek için). */
export function stepShip(s: ShipState, cfg: ShipConfig, c: ShipControls, env: Environment, dt: number): void {
  const engineEff = systemEfficiency(s.engineHP, cfg.systems.engineHP) * (1 - 0.5 * s.flood);
  const rudderEff = Math.max(0.3, systemEfficiency(s.rudderHP, cfg.systems.rudderHP));
  const limit = cfg.rudder.limitDeg * rudderEff;

  // 1. Dümen
  const target = clamp(c.rudderTargetDeg, -limit, limit);
  const maxMove = cfg.rudder.rateDegSec * rudderEff * dt;
  if (!s.rudderJammed) s.rudderDeg += clamp(target - s.rudderDeg, -maxMove, maxMove);
  const rudderN = s.rudderDeg / cfg.rudder.limitDeg; // -1..1

  // 2. İleri hız
  const engineSpeed = engineTargetSpeed(cfg, c.order, engineEff);
  const targetU = engineSpeed * (1 - RUDDER_DRAG * Math.abs(rudderN)) * (env.waveSpeedFactor ?? 1);
  // Makine değişimin yönünde itiyorsa ivme; ters yöndeki ilerlemeyi frenlerken (ör. ileri giderken TORNİSTAN) ivme + sürtünme;
  // makine itmiyorsa yalnızca sürtünmeyle yavaşlama.
  const diff = targetU - s.u;
  const pushing = targetU !== 0 && Math.sign(diff) === Math.sign(targetU);
  const braking = pushing && s.u !== 0 && Math.sign(s.u) !== Math.sign(targetU);
  const rate = pushing ? cfg.movement.acceleration * Math.max(engineEff, 0.05) + (braking ? cfg.movement.deceleration : 0) : cfg.movement.deceleration;
  s.u += Math.sign(diff) * Math.min(Math.abs(diff), rate * dt);

  // 3. Dönüş — geri yolda dümen ters ve zayıf etki eder (su kıçtan gelir); geri çalışan pervane dümene su vermez
  const wash = PROP_WASH * Math.max(0, engineSpeed);
  const flow = s.u >= 0 ? Math.max(s.u, wash) : wash - 0.45 * Math.abs(s.u);
  // (dümen sıkışsa bile gerçek açısıyla gemiyi döndürmeye devam eder)
  const yawAccel = (cfg.rudder.yawGain * rudderN * flow * TURN_K) / cfg.dimensions.length - cfg.rudder.yawDamping * s.r;
  s.r += (yawAccel + (env.waveYaw ?? 0)) * dt;
  s.headingDeg = wrap360(s.headingDeg + s.r * dt);

  // 4. Konum
  const f = headingVec(s.headingDeg);
  const windTo = (env.windFromDeg + 180) * DEG;
  const drift = env.windSpeed * cfg.resistance.windArea * WIND_K;
  s.pos.x += (f.x * s.u + env.current.x * cfg.resistance.currentFactor + Math.sin(windTo) * drift) * dt;
  s.pos.y += (f.y * s.u + env.current.y * cfg.resistance.currentFactor - Math.cos(windTo) * drift) * dt;
}

/** Gövde örnek noktaları (gemi ekseninde): çarpışma ve derinlik kontrolü için. */
export interface HullPoint {
  /** İleri (+) / geri (−) ofset, m */
  fwd: number;
  /** Sancak (+) / iskele (−) ofset, m */
  side: number;
  zone: HullZone;
}

export function hullPoints(cfg: ShipConfig): HullPoint[] {
  const L = cfg.dimensions.length / 2;
  const B = cfg.dimensions.beam / 2;
  return [
    { fwd: L, side: 0, zone: 'bow' },
    { fwd: L * 0.7, side: -B * 0.75, zone: 'bow' },
    { fwd: L * 0.7, side: B * 0.75, zone: 'bow' },
    { fwd: L * 0.2, side: -B, zone: 'port' },
    { fwd: L * 0.2, side: B, zone: 'starboard' },
    { fwd: -L * 0.5, side: -B, zone: 'port' },
    { fwd: -L * 0.5, side: B, zone: 'starboard' },
    { fwd: -L, side: -B * 0.8, zone: 'stern' },
    { fwd: -L, side: B * 0.8, zone: 'stern' },
  ];
}

export function hullPointWorld(p: HullPoint, pos: Vec2, headingDeg: number): Vec2 {
  const f = headingVec(headingDeg);
  // sancak yönü = ileri yönün saat yönünde 90° dönmüşü
  return { x: pos.x + f.x * p.fwd - f.y * p.side, y: pos.y + f.y * p.fwd + f.x * p.side };
}
