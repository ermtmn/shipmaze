import { clamp } from '../core/math';
import type { HullZone } from '../data/types';
import type { Mission } from './mission';

/**
 * Açıklanabilir puanlama (şartname §12):
 *   Güvenli seyir 25 · COLREG uyumu 25 · Hasar durumu 20 · Manevra kalitesi 15 · Süre 10 · Yakıt 5 = 100
 * COLREG içermeyen görevde 25 puan diğer ölçütlere ağırlıklarıyla orantılı dağıtılır.
 * Yıldız: 50+ → 1, 75+ → 2, 90+ ve kritik ihlal yok → 3 (eşikler test edilerek ayarlanacak — A-20).
 */

export type ScoreKey = 'safety' | 'colreg' | 'damage' | 'maneuver' | 'time' | 'fuel';
export const WEIGHTS: Record<ScoreKey, number> = { safety: 25, colreg: 25, damage: 20, maneuver: 15, time: 10, fuel: 5 };

export interface ScoreLine {
  key: ScoreKey;
  /** Bu bölümdeki azami puan (normalizasyon sonrası). */
  max: number;
  points: number;
  /** 0..1 başarı oranı */
  ratio: number;
  /** Oyuncuya gösterilecek kısa gerekçe (i18n anahtarı + değerler). */
  reason: { key: string; values: Record<string, number | string> };
}

export interface ScoreResult {
  total: number;
  stars: 0 | 1 | 2 | 3;
  lines: ScoreLine[];
  criticalViolation: boolean;
}

export const STAR_THRESHOLDS = [50, 75, 90] as const;

/** Saf hesap — Mission'ın biten durumundan; testlerde de doğrudan kullanılır. */
export function scoreMission(m: Mission): ScoreResult {
  const lv = m.level;
  const ok = m.status === 'success';
  const t = m.time;
  const { parSec, goldSec } = lv.timeTarget;

  // Güvenli seyir: çarpışma başına −30 %, riskli seyir süresi oranı kadar düşüş
  const riskShare = t > 0 ? m.metrics.riskSeconds / t : 0;
  const safety = clamp(1 - (m.collisions + m.rescues) * 0.3 - riskShare * 1.5, 0, 1);

  // Hasar: ortalama gövde sağlığı × (1 − su), sistem arızası −30 %
  const zones = Object.keys(m.ship.hpByZone) as HullZone[];
  const hull = zones.reduce((a, z) => a + m.state.hp[z] / m.ship.hpByZone[z], 0) / zones.length;
  const sysFail = (m.state.rudderJammed ? 0.3 : 0) + (m.state.engineHP <= 0 ? 0.3 : 0);
  // D-31: kazadan sonra devam edildiyse hasar ölçütü sıfır (onarım bedava puan getirmez)
  const damage = m.revives > 0 ? 0 : clamp(hull * (1 - m.state.flood) - sysFail, 0, 1);

  // Manevra: dümen hareketi / kat edilen mesafe (gereksiz zikzak) + varış kalitesi
  const work = m.distanceTravelled > 1 ? m.metrics.rudderWork / m.distanceTravelled : 0;
  const smooth = clamp(1.15 - work / 2.5, 0, 1);
  let arrival = 1;
  const g = lv.goal;
  if (ok && g.type === 'dock' && m.metrics.arrivalSpeed !== null && m.metrics.arrivalHeadingError !== null) {
    arrival = clamp(1 - 0.5 * (m.metrics.arrivalSpeed / g.maxSpeedOnArrival) - 0.5 * (m.metrics.arrivalHeadingError / g.headingToleranceDeg) + 0.4, 0, 1);
  }
  const maneuver = ok ? 0.6 * smooth + 0.4 * arrival : 0.5 * smooth;

  // Süre
  let time = 0;
  if (ok) {
    if (t <= goldSec) time = 1;
    else if (t <= parSec) time = 1 - 0.4 * ((t - goldSec) / Math.max(1, parSec - goldSec));
    else time = 0.6 * clamp(1 - (t - parSec) / parSec, 0, 1);
  }

  // Yakıt: referans = hedef sürenin tamamını yarım yolla geçmek
  const ref = parSec * Math.pow(0.6, 1.5);
  const fuel = ok ? clamp(1.5 - m.metrics.fuel / ref, 0, 1) : 0;

  const colregRatio = m.colreg.ratio();
  const ratios: Record<ScoreKey, number> = { safety, colreg: ok ? colregRatio : colregRatio * 0.5, damage, maneuver, time, fuel };
  const keys: ScoreKey[] = lv.scoringProfile.includesColreg ? ['safety', 'colreg', 'damage', 'maneuver', 'time', 'fuel'] : ['safety', 'damage', 'maneuver', 'time', 'fuel'];
  const sumW = keys.reduce((a, k) => a + WEIGHTS[k], 0);
  const lines: ScoreLine[] = keys.map((key) => {
    const max = (WEIGHTS[key] * 100) / sumW;
    const ratio = ratios[key];
    const values: Record<ScoreKey, Record<string, number | string>> = {
      safety: { collisions: m.collisions, risk: Math.round(m.metrics.riskSeconds) },
      colreg: { n: m.colreg.records.length, ok: m.colreg.records.filter((r) => r.outcome === 'compliant').length, bad: m.colreg.records.filter((r) => r.outcome === 'violation').length },
      damage: { hull: Math.round(hull * 100), flood: Math.round(m.state.flood * 100) },
      maneuver: { work: +work.toFixed(2) },
      time: { t: +t.toFixed(1), par: parSec, gold: goldSec },
      fuel: { used: +(m.metrics.fuel / ref * 100).toFixed(0) },
    };
    return { key, max: +max.toFixed(2), points: +(max * ratio).toFixed(2), ratio, reason: { key: `score.${key}`, values: values[key] } };
  });

  const total = ok ? Math.round(lines.reduce((a, l) => a + l.points, 0)) : 0;
  const criticalViolation = m.collisions > 0 || m.rescues > 0 || m.revives > 0 || m.state.flood > 0 || m.state.rudderJammed || m.state.engineHP <= 0 || m.colreg.records.some((r) => r.outcome === 'violation');
  let stars: 0 | 1 | 2 | 3 = 0;
  if (ok) {
    if (total >= STAR_THRESHOLDS[2] && !criticalViolation) stars = 3;
    else if (total >= STAR_THRESHOLDS[1]) stars = 2;
    else if (total >= STAR_THRESHOLDS[0]) stars = 1;
  }
  return { total, stars, lines, criticalViolation };
}
