import type { Buoy, LevelConfig, MapArea, MapConfig, MapProp, PlayerShipId, ShipConfig, ShipId, TimeOfDay, TrafficShip, WeatherKeyframe, WeatherType, WaveState } from '../data/types';
import { checkReachability } from './reachability';
import { WorldMap } from './map';

/**
 * 99 bölümlük kariyer (ürün sahibi isteği, D-07). 1–6 elle tasarlanmış bölümlerdir; 7–99 bu üretici ile
 * deterministik olarak (bölüm numarası = tohum) kurulur. Müfredat şartname §8 seviye aralıklarını izler:
 * 7–10 temel seyir, 11–20 dar kanal + karşılıklı yaklaşma, 21–30 kesişme + akıntı, 31–40 yetişme + düşük görüş,
 * 41–50 çoklu trafik + liman yaklaşması, 51–70 gece/fener/sis, 71–90 karmaşık COLREG + zor hava, 91–99 uzman.
 * Her bölüm doğrulayıcıdan (BFS geçilebilirlik + trafik rotası) geçmezse aynı bölüm için sıradaki alt tohum denenir.
 */

export const CAREER_COUNT = 99;
export const HANDMADE_COUNT = 6;

export const careerId = (order: number): string => (order <= HANDMADE_COUNT ? `proto_${String(order).padStart(3, '0')}` : `career_${String(order).padStart(3, '0')}`);

export interface CareerMeta {
  order: number;
  id: string;
  title: { tr: string; en: string };
  shipId: ShipId;
  timeOfDay: TimeOfDay;
  /** Kariyer haritasında gösterilen konu etiketi (i18n anahtarı). */
  themeKey: string;
}

/** Deterministik RNG (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length)]!;

/** Bölüm → gemi. Gemiler, açıldıkları bölümden sonra gelir (balıkçı 3, feribot 4, yük 29, konteyner 49, tanker 69). */
/**
 * Oyuncu teknelerinin açıldığı bölüm (bu bölüm bitince açılır; ship JSON unlockRule ile aynı, D-16).
 * Sıra Filo ekranındaki sırayla aynıdır.
 */
export const BOAT_UNLOCK_ORDER: readonly [PlayerShipId, number][] = [
  ['bowrider', 0], ['rib', 2], ['center_console', 4], ['cabin_cruiser', 9], ['pilot_boat', 14],
  ['sport_cruiser', 19], ['patrol_boat', 29], ['flybridge', 39], ['trawler_yacht', 54], ['superyacht', 69],
];

/** Üretilen bölümün teknesi: açılışın hemen ardından yeni tekne; sonra açılmış teknelerden, yeniler ağırlıklı. */
export function shipForOrder(n: number): PlayerShipId {
  const r = rng(n * 7919);
  const owned = BOAT_UNLOCK_ORDER.filter(([, k]) => k < n);
  const fresh = owned.find(([, k]) => k === n - 1);
  if (fresh) return fresh[0];
  const newest = owned.slice(-3);
  return (r() < 0.6 ? pick(r, newest) : pick(r, owned))[0];
}

export function timeOfDayFor(n: number): TimeOfDay {
  if (n >= 51 && n <= 70) return n % 2 ? 'night' : 'dusk';
  if (n > 70) return n % 3 === 0 ? 'night' : n % 3 === 1 ? 'day' : 'dusk';
  return 'day';
}

type Scenario = 'basic' | 'head_on' | 'crossing' | 'overtaking' | 'multi' | 'expert';

function scenarioFor(n: number): Scenario {
  // ilk bölümlerden itibaren yolda başka gemi olsun (sıkıcı olmasın): yetişme / karşılıklı geçiş dönüşümlü
  if (n <= 10) return n % 2 ? 'overtaking' : 'head_on';
  if (n <= 20) return n % 4 === 0 ? 'basic' : 'head_on';
  if (n <= 30) return n % 3 === 0 ? 'head_on' : 'crossing';
  if (n <= 40) return n % 3 === 0 ? 'crossing' : 'overtaking';
  if (n <= 90) return n % 5 === 0 ? 'crossing' : 'multi';
  return 'expert';
}

function themeFor(n: number): string {
  if (n <= 10) return 'theme.basics';
  if (n <= 20) return 'theme.narrow';
  if (n <= 30) return 'theme.crossing';
  if (n <= 40) return 'theme.overtaking';
  if (n <= 50) return 'theme.multi';
  if (n <= 70) return 'theme.night';
  if (n <= 90) return 'theme.complex';
  return 'theme.expert';
}

const ADJ: [string, string][] = [
  ['Sakin', 'Calm'], ['Dar', 'Narrow'], ['Rüzgârlı', 'Windy'], ['Kayalık', 'Rocky'], ['Uzun', 'Long'], ['Eski', 'Old'],
  ['Mavi', 'Blue'], ['Gizli', 'Hidden'], ['Yeşil', 'Green'], ['Derin', 'Deep'], ['Kıvrık', 'Winding'], ['Issız', 'Lonely'],
  ['Fırtınalı', 'Stormy'], ['Dalgalı', 'Choppy'], ['Martılı', 'Gull'], ['Fenerli', 'Lighthouse'], ['Çam', 'Pine'], ['Taşlı', 'Stony'],
];
const NOUN: [string, string][] = [
  ['Boğaz', 'Strait'], ['Kanal', 'Channel'], ['Geçit', 'Passage'], ['Körfez', 'Gulf'], ['Haliç', 'Inlet'], ['Su Yolu', 'Waterway'],
  ['Koy', 'Cove'], ['Liman Yolu', 'Harbour Road'], ['Dere Ağzı', 'River Mouth'], ['Ada Arası', 'Island Sound'],
];
const NIGHT: [string, string] = ['Gece', 'Night'];
const FOG: [string, string] = ['Sisli', 'Foggy'];

export function titleFor(n: number, fog: boolean): { tr: string; en: string } {
  const r = rng(n * 104729 + 3);
  let a = pick(r, ADJ);
  const b = pick(r, NOUN);
  if (fog) a = FOG;
  else if (timeOfDayFor(n) === 'night') a = NIGHT;
  return { tr: `${a[0]} ${b[0]}`, en: `${a[1]} ${b[1]}` };
}

function fogFor(n: number): boolean {
  return (n >= 33 && n <= 40 && n % 4 === 1) || (n > 50 && n % 6 === 4);
}

/** Üretilen bölümün kısa bilgisi (kariyer haritası için ucuz; harita kurulmaz). */
export function generatedMeta(n: number): CareerMeta {
  return { order: n, id: careerId(n), title: titleFor(n, fogFor(n)), shipId: shipForOrder(n), timeOfDay: timeOfDayFor(n), themeKey: themeFor(n) };
}

/** Tam dümende yaklaşık dönüş yarıçapı (m) — kanal kıvrımları buna göre yumuşatılır. */
export function turnRadius(s: ShipConfig): number {
  const TURN_K = 25;
  const rDeg = (s.rudder.yawGain * s.movement.maxSpeed * TURN_K) / (s.dimensions.length * s.rudder.yawDamping);
  return s.movement.maxSpeed / ((rDeg * Math.PI) / 180);
}

function targetDuration(n: number): number {
  if (n <= 10) return 70 + (n - 7) * 6;
  if (n <= 20) return 90 + (n - 11) * 3;
  if (n <= 30) return 120 + (n - 21) * 5;
  if (n <= 50) return 170 + (n - 31) * 4;
  if (n <= 90) return 210 + (n % 10) * 7;
  return 290 + (n - 91) * 9;
}

/**
 * Kariyer bölümünün hedef süresi: kazasız, tam yolda (s) — D-107, ürün sahibi onaylı.
 * 7–20: 2–2,5 dk · 21–30: 2,5–3 · 31–50: 3–4 · 51–90: 4–5 · 91–99: 5–6. Günlük görev ve sonsuz deniz `targetDuration` ile kalır.
 */
export function careerFullSec(n: number): number {
  const lin = (a: number, b: number, ta: number, tb: number) => ta + ((tb - ta) * (n - a)) / (b - a);
  if (n <= 20) return lin(7, 20, 120, 150);
  if (n <= 30) return lin(21, 30, 152, 180);
  if (n <= 50) return lin(31, 50, 182, 240);
  if (n <= 90) return lin(51, 90, 242, 300);
  return lin(91, 99, 304, 360);
}

/** Uzayan kariyer bölümünde karşılaşma sırası: başlangıçtan hedefe eşit aralıklarla, senaryonun gemileri dönüşümlü. */
type Meet = 'head' | 'cross' | 'slow';
function meetsFor(n: number, scen: Scenario): Meet[] {
  if (scen === 'basic') return ['cross'];
  if (scen === 'head_on') return ['head', 'cross'];
  if (scen === 'overtaking') return n > 34 || n <= 10 ? ['slow', 'cross', 'head'] : ['slow', 'cross'];
  if (scen === 'crossing') return n > 25 ? ['cross', 'head'] : ['cross'];
  if (scen === 'multi') return ['head', ...(n > 45 ? ['slow' as const] : []), 'cross', ...(n > 75 ? ['head' as const] : [])];
  return ['head', 'slow', 'cross', 'head', 'cross'];
}

function octagon(cx: number, cy: number, r: number, rnd: () => number): [number, number][] {
  return Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    const k = r * (0.8 + rnd() * 0.35);
    return [Math.round(cx + Math.cos(a) * k), Math.round(cy + Math.sin(a) * k)] as [number, number];
  });
}

interface Built {
  level: LevelConfig;
  map: MapConfig;
}

const careerSeed = (n: number): number => n * 1_000_003;

/**
 * Büyük tekne payı (D-103): 31. bölümden sonra 12 m'den uzun teknelerde kanal genişler; kıvrım ve kıyı sığlığı
 * aynı kalır, eklenen yer yüzülebilir sudur. Yalnız kariyer; günlük görev ve sonsuz deniz değişmez.
 */
export function bigShipRoom(n: number, length: number): number {
  if (n < 31 || length <= 12) return 1;
  return 1.3 + 0.15 * Math.min(1, (length - 12) / 16);
}

/** Tek deneme: kanal haritası + görev. */
function attempt(n: number, sub: number, ship: ShipConfig, catalog: Record<string, ShipConfig>, seed = careerSeed(n), slalom = false): Built {
  const r = rng(seed + sub * 7_777);
  const L = ship.dimensions.length, B = ship.dimensions.beam;
  const cruise = ship.movement.maxSpeed * ship.movement.engineOrderRatios.half;
  const diff = Math.min(1, Math.max(0, (n - 7) / 90));
  const R = turnRadius(ship);
  // kanal yarı genişliği: küçükte rahat, zorlaştıkça daralır; büyük gemide dönüş için pay
  // D-78: kanal daha dar başlar ve zorlukla daha çok daralır (eski: 1,55 → 1,05)
  const base = Math.max(24, B * 3.6 + L * 0.42, R * 0.2) * (slalom ? 1.55 - 0.5 * diff : 1.32 - 0.5 * diff) * (sub > 3 ? 1.15 : 1);
  const career = seed === careerSeed(n);
  const hw0 = base * (career ? bigShipRoom(n, L) : 1);
  const dur = targetDuration(n);
  const H0 = Math.round(Math.max(dur * cruise + 2 * L + 160, 10 * L + 260, 420));
  // D-107: kariyerde boy, tam yoldaki hedef süreden gelir; yolun kıvrım payı ROUTE_K. `stretch` engel ve trafiği aynı oranda artırır.
  const vFull = ship.movement.maxSpeed * ship.movement.engineOrderRatios.full;
  const H = career ? Math.max(H0, Math.round(careerFullSec(n) * vFull * ROUTE_K + 2 * L + 100)) : H0;
  const stretch = H / H0;
  // kıvrım: dalga boyu ve genlik, eğrilik yarıçapı ≥ 2,2 × dönüş yarıçapı olacak şekilde
  const lambda = Math.max(H0 / (1.4 + r() * 1.6 + diff * 1.5), 260);
  const maxA = (lambda * lambda) / (4 * Math.PI * Math.PI * Math.max(2.2 * R, 40));
  // D-78: kıvrımlar daha belirgin (dönüş yarıçapı sınırı korunur)
  const A = slalom ? Math.min(maxA, hw0 * (0.8 + diff * 1.4), lambda * 0.18) * (0.5 + r() * 0.5) : Math.min(maxA, base * (1.1 + diff * 1.6), lambda * 0.2) * (0.72 + r() * 0.28);
  const ph = r() * Math.PI * 2;
  const W = Math.round(2 * (A + hw0 * 1.35) + 200);
  const cx = (y: number) => W / 2 + A * Math.sin((2 * Math.PI * y) / lambda + ph);
  const narrowPh = r() * Math.PI * 2;
  const hw = (y: number) => hw0 * (1 + 0.22 * Math.sin((2 * Math.PI * y) / (lambda * 0.7) + narrowPh));
  const scen = scenarioFor(n);
  // Kanal trafiği (karşıdan gelen / yetişilen): kanala sığan gemiler — balıkçı, yelkenli, motorbot, feribot...
  const npcPool = (['fishing', 'sailboat', 'motorboat', 'ferry', 'cargo', 'container', 'tanker'] as const).map((id) => catalog[id]!).filter(Boolean);
  // Kesişen trafik (geçitten önümüzden geçen): ağırlıkla tanker, yük ve konteyner gemisi; bazen yelkenli/balıkçı (D-17)
  const crossPool = (['tanker', 'cargo', 'container', 'ferry', 'sailboat', 'fishing'] as const).map((id) => catalog[id]!).filter(Boolean);
  const crossShip = crossPool[Math.floor(r() * crossPool.length)];
  const waterDepth = Math.round(Math.max(6, ship.draft * 1.6 + 3, (crossShip?.draft ?? 0) + 2, ...npcPool.filter((s) => s.dimensions.length < hw0 * 1.4).map((s) => s.draft + 2)) * 10) / 10;
  const shoreSlope = Math.round((waterDepth / (base * 0.38)) * 1000) / 1000;
  const spawnY = H - 40 - L * 0.8;
  // hedefin ötesinde büyük gemiye de durma/dönme payı kalsın
  const goalY = 60 + L * 1.2;
  const areas: MapArea[] = [];
  const buoys: Buoy[] = [];

  // kesişme geçitleri (kıyıda açıklık)
  const gaps: { y: number; g: number }[] = [];
  // Her üretilen bölümde en az bir geçit: büyük gemiler önümüzden geçsin (D-17)
  const crossings = scen === 'expert' ? 2 : 1;
  const meets: { kind: Meet; y: number }[] = [];
  if (career) {
    const cyc = meetsFor(n, scen);
    const count = Math.min(Math.max(cyc.length, Math.round(cyc.length * stretch)), n <= 30 ? 3 : n <= 50 ? 4 : n <= 70 ? 5 : n <= 90 ? 6 : MAX_MEETS);
    for (let i = 0; i < count; i++) meets.push({ kind: cyc[i % cyc.length] === 'slow' && !cyc.some((_, j) => i + 1 + j < count && cyc[(i + 1 + j) % cyc.length] === 'cross') ? 'head' : cyc[i % cyc.length]!, y: spawnY - (spawnY - goalY) * (0.13 + (0.78 * (i + 0.35 + r() * 0.3)) / count) });
    for (const q of meets) if (q.kind === 'cross') gaps.push({ y: q.y, g: Math.max(hw0 * 1.7, 90, (crossShip?.dimensions.beam ?? 0) * 3.5) });
  }
  for (let i = 0; i < (career ? 0 : crossings); i++) {
    const y = goalY + (spawnY - goalY) * (crossings === 1 ? 0.45 + r() * 0.1 : 0.3 + i * 0.4);
    gaps.push({ y, g: Math.max(hw0 * 1.7, 90, (crossShip?.dimensions.beam ?? 0) * 3.5) });
  }
  const inGap = (y: number) => gaps.some((q) => Math.abs(y - q.y) < q.g / 2);

  // kıyılar: sol ve sağ, geçitlerde bölünür
  const step = 20;
  const shore = (side: -1 | 1) => {
    let cur: [number, number][] = [];
    const outX = side < 0 ? -60 : W + 60;
    const flush = (yEnd: number) => {
      if (cur.length < 2) { cur = []; return; }
      const y0 = cur[0]![1];
      areas.push({ kind: 'land', points: [[outX, y0], ...cur, [outX, yEnd]] });
      cur = [];
    };
    for (let y = -60; y <= H + 60; y += step) {
      if (inGap(y)) { if (cur.length) flush(cur[cur.length - 1]![1]); continue; }
      cur.push([Math.round(cx(y) + side * hw(y)), y]);
    }
    if (cur.length) flush(cur[cur.length - 1]![1]);
  };
  shore(-1);
  shore(1);

  // engeller: kayalar ve sığlıklar kanal kenarına yakın, karşı tarafta geniş yol bırakır
  // slalom (günlük görev, D-42): daha çok engel, kanalın ortasına yakın, iki yana sırayla → zikzak gerekir
  // D-78: kariyerde de engeller kanalın içine uzanır (kenarda değil): baştan 0,62, sonda 0,44 → zikzak gerekir
  const nObs = Math.round(stretch * (slalom ? Math.min(16, 9 + Math.floor(diff * 6 + r() * 2)) : Math.min(12, 5 + Math.floor(diff * 7 + r() * 2))));
  const reach = slalom ? 0.42 - (sub > 3 ? 0.08 : 0) - (sub > 7 ? 0.08 : 0) : 0.62 - 0.12 * diff + (sub > 3 ? 0.08 : 0) + (sub > 7 ? 0.08 : 0);
  const span = spawnY - goalY - 2 * L - 80;
  for (let i = 0; i < nObs; i++) {
    const y = goalY + L + 40 + (span * (i + 0.5)) / nObs + (r() - 0.5) * 30;
    if (inGap(y) || gaps.some((q) => Math.abs(y - q.y) < q.g)) continue;
    // gemiyle burun buruna gelinen yerde bir de kaya olmasın (D-107)
    if (meets.some((q) => q.kind !== 'cross' && Math.abs(y - q.y) < 45)) continue;
    const side = i % 2 ? 1 : -1;
    const k = hw(y);
    const ox = cx(y) + side * k * reach;
    const rad = Math.max(5, k * (slalom ? 0.18 : 0.14 + 0.02 * diff));
    if (r() < 0.6) {
      areas.push({ kind: 'rock', points: octagon(ox, y, rad, r) });
      // kardinal şamandıra: tehlikenin kanal tarafında, güvenli suyu gösterir (her kayaya değil, kanal tıkanmasın)
      if (i % 2 === 0) buoys.push({ x: Math.round(cx(y) + side * k * 0.6), y: Math.round(y - rad - 6), type: side < 0 ? 'east' : 'west' });
    } else {
      areas.push({ kind: 'shoal', depth: Math.max(0.6, Math.round(ship.draft * 0.5 * 10) / 10), points: octagon(cx(y) + side * k * (reach + 0.06), y, rad, r) });
    }
  }
  // yolda kalmış tekneler ve deniz feneri (D-12): ilk üretilen bölümden itibaren, zorlukla artar.
  // Engeller arasındaki boşluklara yerleşir; tekne kanal boyunca yatar (şeritleri kesmez).
  const props: MapProp[] = [];
  const nWreck = Math.round(stretch * Math.min(5, 1 + Math.floor(diff * 3.5 + r() * 1.2)));
  for (let i = 0; i < nWreck; i++) {
    const y = goalY + L + 60 + (span * (i + 1)) / (nWreck + 1) + (r() - 0.5) * 24;
    if (inGap(y) || gaps.some((q) => Math.abs(y - q.y) < q.g)) continue;
    if (meets.some((q) => q.kind !== 'cross' && Math.abs(y - q.y) < 45)) continue;
    const side = (i + n) % 2 ? 1 : -1;
    const k = hw(y);
    const big = k > 44;
    const along = (Math.atan2(cx(y - 10) - cx(y + 10), -20) * 180) / Math.PI;
    props.push({ type: 'wreck', x: Math.round(cx(y) + side * k * 0.5), y: Math.round(y), headingDeg: Math.round((along + (r() < 0.5 ? 0 : 180) + (r() - 0.5) * 30 + 720) % 360) % 360, shipId: big ? 'fishing' : 'motorboat' });
    // ayrık tehlike şamandırası: teknenin kanal tarafında, biraz ilerisinde
    if (n >= 15 && r() < 0.5) buoys.push({ x: Math.round(cx(y) + side * k * 0.36), y: Math.round(y - (big ? 14 : 9)), type: 'isolated_danger' });
  }
  // fener: liman/koy girişinde kıyıya yakın kaya adacık üstünde
  {
    const y = goalY + L * 0.6 + 50;
    if (!inGap(y)) props.push({ type: 'lighthouse', x: Math.round(cx(y) + ((n % 2) ? 1 : -1) * hw(y) * 0.8), y: Math.round(y) });
  }

  // kanal ağzı şamandıraları (kuzeye seyirde iskele kırmızı solda, sancak yeşil sağda)
  const nPairs = Math.max(1, Math.round(stretch));
  for (const y of [goalY + L + 30, ...Array.from({ length: nPairs }, (_, i) => spawnY - ((spawnY - goalY) * (i + 1)) / (nPairs + 1) + (r() - 0.5) * 60)]) {
    if (inGap(y)) continue;
    const k = hw(y);
    buoys.push({ x: Math.round(cx(y) - k * 0.72), y: Math.round(y), type: 'port' });
    buoys.push({ x: Math.round(cx(y) + k * 0.72), y: Math.round(y), type: 'starboard' });
  }

  // trafik
  const traffic: TrafficShip[] = [];
  const fits = (s: ShipConfig) => s.draft + 0.9 <= waterDepth * 0.95 && s.dimensions.length <= hw0 * 1.3;
  const npcShip = (bias: number) => {
    const ok = npcPool.filter(fits);
    return ok[Math.floor(((r() + bias) % 1) * ok.length)] ?? catalog.fishing!;
  };
  const lane = (y: number, s: -1 | 1) => cx(y) + s * hw(y) * 0.22;
  const routeAlong = (from: number, to: number, s: -1 | 1): [number, number][] => {
    const pts: [number, number][] = [];
    const k = Math.max(4, Math.ceil(Math.abs(to - from) / (lambda / 10)));
    for (let i = 0; i <= k; i++) {
      const y = from + ((to - from) * i) / k;
      pts.push([Math.round(lane(y, s)), Math.round(y)]);
    }
    return pts;
  };
  const playerEta = (y: number) => 18 + (spawnY - y) / Math.max(1, cruise);
  const addHeadOn = (i: number) => {
    const s = npcShip(i * 0.37);
    const v = Math.min(s.movement.maxSpeed * 0.55, 6);
    const meetY = goalY + (spawnY - goalY) * (0.35 + r() * 0.3);
    const startY = goalY - 10 + s.dimensions.length * 0.3;
    const delay = Math.max(0, playerEta(meetY) - (meetY - startY) / v);
    traffic.push({ id: `head_on_${i}`, shipId: s.id, route: routeAlong(Math.max(30, startY), H - 30, -1), speed: Math.round(v * 10) / 10, loop: false, startDelaySec: Math.round(delay) });
  };
  const addOvertake = (i: number) => {
    const s = npcShip(0.6 + i * 0.21);
    const v = Math.min(s.movement.maxSpeed * 0.3, cruise * 0.45);
    const startY = spawnY - (spawnY - goalY) * (0.2 + 0.1 * i);
    traffic.push({ id: `slow_${i}`, shipId: s.id, route: routeAlong(startY, goalY + 20, 1), speed: Math.max(1, Math.round(v * 10) / 10), loop: false, startDelaySec: 0 });
  };
  const addCrossing = (i: number) => {
    const q = gaps[i];
    if (!q) return;
    const s = i === 0 && crossShip ? crossShip : npcShip(0.15 + i * 0.5);
    const v = Math.min(s.movement.maxSpeed * 0.55, 6);
    const fromEast = (n + i) % 2 === 0;
    const xs = fromEast ? [W - 20, cx(q.y), 20] : [20, cx(q.y), W - 20];
    const delay = Math.max(0, playerEta(q.y) - Math.abs(xs[0]! - xs[1]!) / v);
    traffic.push({ id: `cross_${i}`, shipId: s.id, route: xs.map((x) => [Math.round(x), Math.round(q.y)] as [number, number]), speed: Math.round(v * 10) / 10, loop: false, startDelaySec: Math.round(delay), through: true });
  };
  // D-107: kariyerde gemi, oyuncu belli bir yere gelince yola çıkar (saate göre değil); yavaş giden de tam yol giden de
  // aynı yerde karşılaşır. Oyuncu hızı yarım yol ile tam yolun ortası alınır.
  const vp = (cruise + vFull) / 2;
  meets.forEach((q, i) => {
    const near = (sec: number) => Math.round(q.y + vp * Math.min(sec, (spawnY - q.y) / vp));
    if (q.kind === 'cross') {
      const s = i < 4 && crossShip ? crossShip : npcShip(0.15 + i * 0.31);
      const v = Math.min(s.movement.maxSpeed * 0.55, 6);
      const xs = (n + i) % 2 === 0 ? [W - 20, cx(q.y), 20] : [20, cx(q.y), W - 20];
      traffic.push({ id: `cross_${i}`, shipId: s.id, route: xs.map((x) => [Math.round(x), Math.round(q.y)] as [number, number]), speed: Math.round(v * 10) / 10, loop: false, startDelaySec: 0, triggerY: near(Math.abs(xs[0]! - xs[1]!) / v), through: true });
    } else if (q.kind === 'head') {
      const s = npcShip(i * 0.37);
      const v = Math.min(s.movement.maxSpeed * 0.55, 6);
      const sec = Math.min(45, (spawnY - q.y) / vp);
      const from = Math.max(30, goalY - 10 + s.dimensions.length * 0.3, q.y - v * sec);
      traffic.push({ id: `head_on_${i}`, shipId: s.id, route: routeAlong(from, H - 30, -1), speed: Math.round(v * 10) / 10, loop: false, startDelaySec: 0, triggerY: near((q.y - from) / v) });
    } else {
      const s = npcShip(0.6 + i * 0.21);
      const v = Math.max(1, Math.round(Math.min(s.movement.maxSpeed * 0.3, cruise * 0.45) * 10) / 10);
      const from = Math.min(spawnY - 40 - L, q.y + v * 20);
      // sıradaki geçitten yana çıkar: ne bütün kanal boyunca önde kalır ne de hedefin önünde park eder
      const exit = meets.slice(i + 1).find((m) => m.kind === 'cross')?.y;
      const route = routeAlong(from, exit ?? goalY + 20, 1);
      if (exit !== undefined) route.push([W - 20, Math.round(exit)]);
      traffic.push({ id: `slow_${i}`, shipId: s.id, route, speed: v, loop: false, startDelaySec: 0, triggerY: near(20), ...(exit !== undefined ? { through: true } : {}) });
    }
  });
  if (career) { /* trafik yukarıda kuruldu */ }
  else if (scen === 'head_on' || scen === 'basic') { if (scen === 'head_on') addHeadOn(0); addCrossing(0); }
  else if (scen === 'overtaking') { addOvertake(0); addCrossing(0); if (n > 34 || n <= 10) addHeadOn(1); }
  else if (scen === 'crossing') { addCrossing(0); if (n > 25) addHeadOn(1); }
  else if (scen === 'multi') { addHeadOn(0); addCrossing(0); if (n > 45) addOvertake(1); if (n > 75) addHeadOn(2); }
  else if (scen === 'expert') { addHeadOn(0); addCrossing(0); addCrossing(1); addOvertake(1); addHeadOn(2); }

  // hava ve akıntı
  const fog = fogFor(n);
  const tod = timeOfDayFor(n);
  const windDir = Math.round(r() * 359);
  const wave: WaveState = n <= 20 ? 'slight' : n <= 50 ? pick(r, ['slight', 'moderate'] as const) : n <= 70 ? 'moderate' : pick(r, ['moderate', 'rough', 'moderate'] as const);
  const wType: WeatherType = fog ? 'fog' : n > 70 && wave === 'rough' ? 'strong_wind' : n > 40 && r() < 0.2 ? 'rain' : 'clear';
  const weather: WeatherKeyframe[] = [{
    atSec: 0, type: wType, intensity: fog ? 0.8 : 0.3 + diff * 0.4, direction: windDir,
    windSpeed: Math.round((3 + diff * 9 + r() * 3) * (L > 60 ? 0.7 : 1)), transitionDuration: 0,
    visibilityMeters: fog ? Math.round(Math.max(320, 420 + L)) : 10000, waveState: wave,
  }];
  const harborLvl = n % 5 === 0 && n > 10;
  const currents = n > 20 ? [{ direction: Math.round(pick(r, [0, 180, 90, 270]) + (r() - 0.5) * 40 + 360) % 360, speed: Math.round(Math.min(0.15 + diff * 0.6, harborLvl ? 0.3 : 0.7) * 100) / 100 }] : [];

  // süre: kanal boyunca rota uzunluğu
  let route = 0;
  // başlangıç yönü kanal boyunca (D-101): kuzeye dönük başlayan büyük tekne ilk dönemeçte 10 sn'de karaya oturuyordu
  const lead = Math.min(90, 40 + L * 1.5);
  const startHeading = Math.round((Math.atan2(cx(spawnY - lead) - cx(spawnY), lead) * 180) / Math.PI + 360) % 360;
  for (let y = goalY; y < spawnY; y += 10) route += Math.hypot(cx(y + 10) - cx(y), 10);
  const accel = cruise / ship.movement.acceleration;
  const harbor = n % 5 === 0 && n > 10;
  // büyük gemi virajlarda ve yanaşmada yavaş: hedef süre boyla uzar; liman girişinde yavaşlama payı
  const par = Math.round((route / cruise + accel * 0.6 + 10) * (1 + Math.max(0, L - 40) / 250) + (harbor ? (cruise / ship.movement.deceleration) * 0.8 * (1 + L / 150) : 0));
  const level: LevelConfig = {
    id: careerId(n),
    order: n,
    title: titleFor(n, fog),
    mapId: `map_career_${String(n).padStart(3, '0')}`,
    shipIds: [ship.id],
    spawn: { x: Math.round(cx(spawnY)), y: Math.round(spawnY), headingDeg: startHeading, engineOrder: 'stop' },
    goal: { type: 'reach_zone', zone: { x: Math.round(cx(goalY)), y: Math.round(goalY), radius: Math.round(Math.max(24, B * 2.2, L * 0.6)) } },
    weatherTimeline: weather,
    currents,
    trafficScenario: traffic.length ? scen : null,
    ...(traffic.length ? { traffic } : {}),
    ...(tod !== 'day' ? { timeOfDay: tod } : {}),
    timeTarget: { parSec: par, goldSec: Math.round(par * 0.78), failAfterSec: Math.min(MAX_LEVEL_SEC, Math.round(par * 3.2 + 60)) },
    scoringProfile: { includesColreg: traffic.length > 0 },
    tutorialHints: hintsFor(n, fog, tod, harbor),
  };
  const map: MapConfig = { id: level.mapId, name: { tr: level.title.tr, en: level.title.en }, size: { w: W, h: Math.round(H) }, waterDepth, shoreSlope, areas, buoys, props };
  return { level, map };
}

/** Konunun ilk geldiği bölümde kısa ipucu (müfredat). */
function hintsFor(n: number, fog: boolean, tod: TimeOfDay, harbor: boolean): { atSec: number; textKey: string }[] {
  const h: { atSec: number; textKey: string }[] = [];
  const first: Record<number, string> = { 7: 'hint.cardinal', 11: 'hint.colreg_head_on', 21: 'hint.colreg_crossing', 31: 'hint.overtaking', 41: 'hint.multi_traffic', 51: 'hint.night_lights', 71: 'hint.rough_weather', 91: 'hint.expert' };
  if (first[n]) h.push({ atSec: 0, textKey: first[n]! });
  if (fog) h.push({ atSec: h.length ? 8 : 0, textKey: 'hint.restricted_visibility' });
  else if (tod === 'night' && n !== 51) h.push({ atSec: 0, textKey: 'hint.night_short' });
  if (harbor) h.push({ atSec: 14, textKey: 'hint.harbor_speed' });
  return h;
}

const MIN_ROOM = 4;
/** Kıvrımlı yolun, harita boyuna oranı için düzeltme (tam yol süresi ölçülerek ayarlandı). */
const ROUTE_K = 0.95;
/** Bir bölümde en çok karşılaşma (çizim yükü ve okunurluk). */
const MAX_MEETS = 7;
/** Süre sınırı kayıt sınırının (20 dk) altında kalır; biten her seyir sıralamaya gönderilebilir. */
const MAX_LEVEL_SEC = 1190;

/**
 * Doğrulamadan geçen alt tohumlar (D-107), yalnız 0'dan farklı olanlar. Telefonda ve sunucuda arama yapılmasın diye
 * hazır yazılır (uzun haritada arama 5-9 sn sürüyordu). Üretici değişince `tests/career.test.ts` doğru tabloyu söyler.
 */
const SUB_SEED: Readonly<Record<number, number>> = { 17: 1, 40: 1, 42: 1, 43: 1, 68: 2, 73: 2, 74: 4, 75: 1, 77: 4, 87: 5, 88: 3, 89: 6, 90: 5, 92: 1, 93: 2, 95: 4, 99: 9 };

/** Kariyer bölümü: hazır alt tohumla, aramasız. */
export function buildCareer(n: number, catalog: Record<string, ShipConfig>): Built {
  return attempt(n, SUB_SEED[n] ?? 0, catalog[shipForOrder(n)]!, catalog);
}

export const careerSubSeed = (n: number): number => SUB_SEED[n] ?? 0;

/** Bölümü kurar ve doğrular; geçmezse sıradaki alt tohum denenir (en çok 12 deneme). */
export function buildGenerated(n: number, catalog: Record<string, ShipConfig>): Built & { attempts: number; errors: string[] } {
  const ship = catalog[shipForOrder(n)]!;
  let last: Built | null = null;
  let lastErr: string[] = [];
  for (let sub = 0; sub < 12; sub++) {
    const b = attempt(n, sub, ship, catalog);
    const errs = validateBuilt(b, catalog);
    // yalnız teorik olarak geçilen iğne deliği kalmasın: rotanın iki yanında en az MIN_ROOM m pay (D-103)
    if (!errs.length && !checkReachability(b.level, new WorldMap(b.map), ship, MIN_ROOM).reachable) errs.push('dar boğaz');
    if (!errs.length) return { ...b, attempts: sub + 1, errors: [] };
    last = b;
    lastErr = errs;
  }
  return { ...last!, attempts: 12, errors: lastErr };
}

/**
 * Sonsuz Deniz ve Günlük Görev (şartname §7): aynı üretici, serbest tohum ve zorluk (7–99 ölçeğinde).
 * Kariyer ipuçları verilmez; sis/gece/liman ipuçları kalır. Doğrulamadan geçmezse alt tohum denenir.
 */
export function buildCustom(p: { id: string; title: { tr: string; en: string }; seed: number; difficulty: number; shipId: ShipId; slalom?: boolean }, catalog: Record<string, ShipConfig>): Built & { errors: string[] } {
  const n = Math.max(7, Math.min(99, Math.round(p.difficulty)));
  const ship = catalog[p.shipId]!;
  let last: Built | null = null;
  let errs: string[] = [];
  for (let sub = 0; sub < 12; sub++) {
    const b = attempt(n, sub, ship, catalog, (p.seed >>> 0) % 2_000_000_000, p.slalom ?? false);
    b.level = { ...b.level, id: p.id, title: p.title, mapId: `map_${p.id}`, tutorialHints: b.level.tutorialHints.filter((h) => !/^hint\.(cardinal|colreg_|overtaking|multi|night_lights|rough|expert)/.test(h.textKey)) };
    b.map = { ...b.map, id: b.level.mapId, name: p.title };
    errs = validateBuilt(b, catalog);
    // slalom: engellerden geçemeyen trafik gemisi çıkarılır (rota yeniden çizilmez)
    if (p.slalom && errs.length && errs.every((e) => /^trafik /.test(e))) {
      const bad = new Set(errs.map((e) => e.split(' ')[1]));
      b.level = { ...b.level, traffic: (b.level.traffic ?? []).filter((tr) => !bad.has(tr.id)) };
      errs = validateBuilt(b, catalog);
    }
    if (!errs.length) return { ...b, errors: [] };
    last = b;
  }
  return { ...last!, errors: errs };
}

/** Üretilen bölüm için doğrulama: başlangıç/hedef derinliği, BFS geçilebilirlik, trafik rotaları. */
export function validateBuilt(b: Built, catalog: Record<string, ShipConfig>): string[] {
  const errs: string[] = [];
  const world = new WorldMap(b.map);
  const ship = catalog[b.level.shipIds[0]!]!;
  const reach = checkReachability(b.level, world, ship, Math.max(3, ship.dimensions.beam * 0.5));
  if (!reach.spawnOk) errs.push('başlangıç güvenli değil');
  else if (!reach.goalOk) errs.push('hedefte güvenli su yok');
  else if (!reach.reachable) errs.push('güvenli rota yok');
  for (const tr of b.level.traffic ?? []) {
    const s = catalog[tr.shipId]!;
    const need = s.draft + 0.8;
    const pts = tr.route;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i]!, [bx, by] = pts[i + 1]!;
      const k = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 8));
      let bad = false;
      for (let j = 0; j <= k; j++) {
        const x = ax + ((bx - ax) * j) / k, y = ay + ((by - ay) * j) / k;
        if (!world.isInBounds({ x, y }) || world.hardHit(x, y) || world.depthAt(x, y) < need) { bad = true; break; }
      }
      if (bad) { errs.push(`trafik ${tr.id} geçilemez`); break; }
    }
  }
  return errs;
}
