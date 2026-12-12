import { DEG } from './math';
import type { WaveState } from '../data/types';

/**
 * Deterministik dalga alanı (şartname §9: dalga durumu kontrol güçlüğü + görsel etki; tam hidrodinamik değil).
 * Aynı fonksiyon hem su yüzeyini (GLSL, scene3d) hem geminin yalpa/baş vurma/dalgalanma hareketini
 * hem de fizikteki dalga etkisini besler — gemi gördüğün dalgaya göre sallanır.
 * Dört yönlü sinüs bileşeni; derin su dispersiyonu ω = √(g·k).
 */

export const WAVE_COMPONENTS = 4;
/** Dalga durumuna göre ana genlik (m). Dalga yüksekliği ≈ 2 × genlik. */
export const WAVE_AMP: Record<WaveState, number> = { calm: 0.06, slight: 0.22, moderate: 0.5, rough: 0.95, very_rough: 1.6 };
const LAMBDA: Record<WaveState, number> = { calm: 14, slight: 22, moderate: 34, rough: 48, very_rough: 64 };
const SHARE = [0.5, 0.28, 0.14, 0.08];
const SPREAD = [0, 28, -40, 62];
const LEN_K = [1, 0.62, 0.38, 0.21];
const PHASE = [0, 1.7, 4.1, 2.6];

export interface WaveField {
  /** Bileşen başına yön birim vektörü (x, z), dalga sayısı k, açısal frekans ω, genlik a, faz φ. */
  dirX: number[];
  dirZ: number[];
  k: number[];
  w: number[];
  a: number[];
  phi: number[];
  amp: number;
}

/** Rüzgârın estiği yöne (geldiği yön + 180°) doğru ilerleyen dalgalar. */
export function waveField(state: WaveState, windFromDeg: number, ampScale = 1): WaveField {
  const amp = WAVE_AMP[state] * ampScale;
  const lam = LAMBDA[state];
  const f: WaveField = { dirX: [], dirZ: [], k: [], w: [], a: [], phi: [], amp };
  for (let i = 0; i < WAVE_COMPONENTS; i++) {
    const to = (windFromDeg + 180 + SPREAD[i]!) * DEG;
    f.dirX.push(Math.sin(to));
    f.dirZ.push(-Math.cos(to));
    const k = (2 * Math.PI) / (lam * LEN_K[i]!);
    f.k.push(k);
    f.w.push(Math.sqrt(9.81 * k));
    f.a.push(amp * SHARE[i]!);
    f.phi.push(PHASE[i]!);
  }
  return f;
}

/** Yüzey yüksekliği (m). x: doğu, z: güney (harita y). */
export function waveHeight(f: WaveField, x: number, z: number, t: number): number {
  let h = 0;
  for (let i = 0; i < WAVE_COMPONENTS; i++) h += f.a[i]! * Math.sin(f.k[i]! * (f.dirX[i]! * x + f.dirZ[i]! * z) - f.w[i]! * t + f.phi[i]!);
  return h;
}

/** Sığ suda dalga söner (kıyıya vurmadan önce görsel güvenlik + fiziksel sönüm). */
export function shoalFactor(depth: number): number {
  const k = Math.min(1, Math.max(0, depth / 5));
  return k * k * (3 - 2 * k);
}

export interface ShipWaveMotion {
  heave: number;
  /** + = baş yukarı (radyan) */
  pitch: number;
  /** + = sancağa yatma (radyan) */
  roll: number;
}

/**
 * Gemi boyunca ve eni boyunca dört noktadan örnekleyerek yalpa ve baş vurma.
 * Uzun gemi kısa dalgaları "köprüler": hareket doğal olarak küçülür.
 */
export function shipWaveMotion(f: WaveField, x: number, z: number, headingDeg: number, L: number, B: number, t: number, depthFactor = 1): ShipWaveMotion {
  const fx = Math.sin(headingDeg * DEG), fz = -Math.cos(headingDeg * DEG);
  const rx = -fz, rz = fx; // sancak yönü
  const h = (dx: number, dz: number) => waveHeight(f, x + dx, z + dz, t) * depthFactor;
  const bow = h(fx * L * 0.45, fz * L * 0.45), stern = h(-fx * L * 0.45, -fz * L * 0.45);
  const stbd = h(rx * B * 0.5, rz * B * 0.5), port = h(-rx * B * 0.5, -rz * B * 0.5);
  return {
    heave: (bow + stern + stbd + port) / 4,
    pitch: Math.atan2(bow - stern, L * 0.9),
    // geniş gövde kısa dalgaları filtreler: büyük gemi yavaş ve az yalpalar
    roll: Math.atan2(port - stbd, B) * 1.6 * Math.min(1, Math.max(0.3, 5 / B)),
  };
}
