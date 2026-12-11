import { angleDiff, clamp, DEG, wrap360 } from '../core/math';
import type { CurrentField, Vec2, WeatherKeyframe } from '../data/types';

export interface WeatherNow {
  keyframe: WeatherKeyframe;
  windFromDeg: number;
  windSpeed: number;
  visibilityMeters: number;
}

/** Zaman çizelgesinden anlık hava; geçişlerde rüzgâr ve görüş yumuşakça değişir (şartname §9). */
export function weatherAt(timeline: readonly WeatherKeyframe[], t: number): WeatherNow {
  let idx = 0;
  for (let i = 0; i < timeline.length; i++) if (timeline[i]!.atSec <= t) idx = i;
  const cur = timeline[idx]!;
  const prev = timeline[idx - 1];
  if (!prev || cur.transitionDuration <= 0) {
    return { keyframe: cur, windFromDeg: cur.direction, windSpeed: cur.windSpeed, visibilityMeters: cur.visibilityMeters };
  }
  const k = clamp((t - cur.atSec) / cur.transitionDuration, 0, 1);
  return {
    keyframe: cur,
    windFromDeg: wrap360(prev.direction + angleDiff(prev.direction, cur.direction) * k),
    windSpeed: prev.windSpeed + (cur.windSpeed - prev.windSpeed) * k,
    visibilityMeters: prev.visibilityMeters + (cur.visibilityMeters - prev.visibilityMeters) * k,
  };
}

/** Bir noktadaki akıntı vektörü (m/s). Alanı olmayan akıntı tüm haritaya uygulanır. */
export function currentAt(fields: readonly CurrentField[], p: Vec2): Vec2 {
  let x = 0;
  let y = 0;
  for (const f of fields) {
    const a = f.area;
    if (a && (p.x < a.x || p.y < a.y || p.x > a.x + a.w || p.y > a.y + a.h)) continue;
    x += Math.sin(f.direction * DEG) * f.speed;
    y += -Math.cos(f.direction * DEG) * f.speed;
  }
  return { x, y };
}
