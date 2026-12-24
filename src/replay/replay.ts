import { ALL_ORDERS, type EngineOrder, type LevelConfig, type MapConfig, type ShipConfig } from '../data/types';
import { Mission } from '../rules/mission';
import { scoreMission, type ScoreResult } from '../rules/scoring';
import { WorldMap } from '../world/map';

/**
 * Oyun kaydı ve yeniden oynatma (D-64, şartname: skor doğrulama). Fizik sabit 1/60 s adımla ve rastgelelik
 * içermeden çalıştığı için bir seyrin tamamı, her adımdaki makine emri ve dümen açısıyla tekrar üretilebilir.
 * İstemci skor yerine bu kaydı gönderir; sunucu aynı kodla oynatıp skoru kendisi hesaplar.
 */
export const REPLAY_VERSION = 1;
/** Kayıt boyutu ve süre sınırı: 20 dk'lık seyir, 6000 değişiklik. */
export const MAX_REPLAY_STEPS = 20 * 60 * 60;
export const MAX_REPLAY_SEGMENTS = 20000; // D-107: uzayan bölümlerde sürekli dümen hareketi sığsın

export type LevelRef = { kind: 'career'; order: number } | { kind: 'daily'; date: string };

export interface ReplayLog {
  v: number;
  ref: LevelRef;
  shipId: string;
  gameVersion: string;
  /** Toplam fizik adımı. */
  steps: number;
  /** Değişiklik noktaları: [adım, makine emri sırası (ALL_ORDERS), dümen ×10 (tam sayı)]. */
  seg: [number, number, number][];
  /** Ödüllü reklamla devam edilen adımlar. */
  revives: number[];
}

/** Dümen hedefi kayda 0,1° çözünürlükle girer; istemci de simülasyona aynı yuvarlanmış değeri verir. */
export const quantizeRudder = (deg: number): number => Math.round(deg * 10) / 10;

export class ReplayRecorder {
  private seg: [number, number, number][] = [];
  private revives: number[] = [];
  private step = 0;
  private lastO = -1;
  private lastR = NaN;

  constructor(private ref: LevelRef, private shipId: string, private gameVersion: string) {}

  /** Her fizik adımından hemen önce, simülasyona verilen girdiyle. */
  record(order: EngineOrder, rudderDeg: number): void {
    const o = ALL_ORDERS.indexOf(order);
    const r = Math.round(rudderDeg * 10);
    if (o !== this.lastO || r !== this.lastR) {
      if (this.seg.length < MAX_REPLAY_SEGMENTS) this.seg.push([this.step, o, r]);
      this.lastO = o;
      this.lastR = r;
    }
    this.step++;
  }

  markRevive(): void {
    this.revives.push(this.step);
  }

  get overflow(): boolean {
    return this.seg.length >= MAX_REPLAY_SEGMENTS || this.step > MAX_REPLAY_STEPS;
  }

  log(): ReplayLog {
    return { v: REPLAY_VERSION, ref: this.ref, shipId: this.shipId, gameVersion: this.gameVersion, steps: this.step, seg: this.seg.map((s) => [...s] as [number, number, number]), revives: [...this.revives] };
  }
}

/** Kaydın biçimini doğrular (sunucuya güvenilmeyen girdi gelir). Hata yoksa null. */
export function checkReplayShape(x: unknown): string | null {
  if (typeof x !== 'object' || x === null) return 'not_object';
  const l = x as Partial<ReplayLog>;
  if (l.v !== REPLAY_VERSION) return 'version';
  if (!l.ref || (l.ref.kind !== 'career' && l.ref.kind !== 'daily')) return 'ref';
  if (l.ref.kind === 'career' && !(Number.isInteger(l.ref.order) && l.ref.order >= 1 && l.ref.order <= 999)) return 'ref_order';
  if (l.ref.kind === 'daily' && !/^\d{4}-\d{2}-\d{2}$/.test(l.ref.date)) return 'ref_date';
  if (typeof l.shipId !== 'string' || typeof l.gameVersion !== 'string') return 'meta';
  if (!Number.isInteger(l.steps) || l.steps! < 1 || l.steps! > MAX_REPLAY_STEPS) return 'steps';
  if (!Array.isArray(l.seg) || l.seg.length < 1 || l.seg.length > MAX_REPLAY_SEGMENTS) return 'seg';
  let prev = -1;
  for (const s of l.seg) {
    if (!Array.isArray(s) || s.length !== 3 || !s.every((n) => Number.isInteger(n))) return 'seg_item';
    if (s[0] <= prev || s[0] >= l.steps!) return 'seg_order';
    if (s[1] < 0 || s[1] >= ALL_ORDERS.length || Math.abs(s[2]) > 900) return 'seg_range';
    prev = s[0];
  }
  if (l.seg[0]![0] !== 0) return 'seg_start';
  if (!Array.isArray(l.revives) || l.revives.length > 1 || !l.revives.every((n) => Number.isInteger(n) && n >= 0 && n <= l.steps!)) return 'revives';
  return null;
}

/** Kaydı aynı görev koduyla baştan oynatır ve biten görevi döndürür. */
export function runReplay(log: ReplayLog, lm: { level: LevelConfig; map: MapConfig }, ship: ShipConfig, catalog: Partial<Record<string, ShipConfig>>): Mission {
  const m = new Mission(lm.level, ship, new WorldMap(lm.map), 'replay', catalog);
  let k = 0;
  let order: EngineOrder = 'stop';
  let rudder = 0;
  let rv = 0;
  for (let step = 0; step < log.steps; step++) {
    while (rv < log.revives.length && log.revives[rv] === step) {
      m.revive();
      rv++;
    }
    if (m.status !== 'running') break;
    while (k < log.seg.length && log.seg[k]![0] === step) {
      order = ALL_ORDERS[log.seg[k]![1]]!;
      rudder = log.seg[k]![2] / 10;
      k++;
    }
    m.step({ order, rudderTargetDeg: rudder }, 1 / 60);
  }
  return m;
}

export interface Verdict {
  ok: boolean;
  reason?: string;
  score?: ScoreResult;
  timeSec?: number;
}

/**
 * Sunucu kararı: görev başarıyla bitmeli; sunucunun hesapladığı puan istemcinin bildirdiğinden en çok `tolerance`
 * farklı olabilir (farklı JS motorlarında son basamak kayan nokta farkları). Kabul edilirse sunucu puanı esastır.
 */
export function judgeReplay(m: Mission, claimedTotal: number, tolerance = 2): Verdict {
  if (m.status !== 'success') return { ok: false, reason: `not_success:${m.status}` };
  const score = scoreMission(m);
  if (Math.abs(score.total - claimedTotal) > tolerance) return { ok: false, reason: 'score_mismatch', score };
  return { ok: true, score, timeSec: Math.round(m.time * 10) / 10 };
}
