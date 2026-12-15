import type { LevelConfig, MapConfig, ShipConfig } from './types';
import { buildCustom } from '../world/levelgen';

/** FNV-1a 32 bit — günlük tohum için (istemci ve sunucu aynı). */
export const hash32 = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Sürümün ana.ara kısmı: günlük görev aynı ara sürümde herkes için aynıdır. */
export const dailyVersionKey = (version: string): string => version.split('.').slice(0, 2).join('.');

/** Günlük görev: tarih + sürüm (ana.ara) ile sabit tohum → herkes için aynı gemi, hava, başlangıç. */
export function dailyMission(date: string, version: string, ships: ShipConfig[]): { level: LevelConfig; map: MapConfig } {
  const seed = hash32(`${date}|${dailyVersionKey(version)}`);
  const players = ships.filter((s) => s.role === 'player').sort((a, b) => a.id.localeCompare(b.id));
  const ship = players[seed % players.length]!;
  const catalog = Object.fromEntries(ships.map((s) => [s.id, s]));
  const b = buildCustom({ id: `daily_${date.replaceAll('-', '')}`, title: { tr: `Günlük Görev · ${date}`, en: `Daily Mission · ${date}` }, seed, difficulty: 35 + (seed % 55), shipId: ship.id, slalom: true }, catalog);
  return { level: b.level, map: b.map };
}
