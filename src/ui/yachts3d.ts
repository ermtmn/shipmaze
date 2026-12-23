/**
 * Oyuncu tekneleri — Catch & Capital (Azaleasan) modelleme tarzında (D-26).
 *
 * Gövde, C&C'deki gibi boya sınırlarına (su hattı, su hattı çizgisi, şerit, küpeşte bandı) denk gelen kesit
 * satırlarıyla örülür: her dörtgen tek bir boya bölgesinde kalır, sınırlar düz ve keskin çıkar. Kayıcı (planing)
 * gövde: V karina, kırık (chine) ve sprey çıtası, ayna kıç, yükselen baş. Güverte kaymaz jelkot, kokpit tabanı tik
 * ya da kaymaz; iç borda kaplaması, küpeşte kapağı, paslanmaz küpeşte ve baş korkuluğu. Üst yapılar yandan profilden
 * çekilen prizmalar; camlar koyu, gökyüzünü yansıtan malzeme. Konsol, saatler, ekranlar, gaz kolu ve dönen dümen.
 *
 * Koordinat: x sancak(+)/iskele, y yukarı, z: −baş, +kıç. u: 0 kıç … 1 baş.
 * Her tekne userData.helm (kokpit göz noktası), userData.wheel, userData.shell, userData.captain taşır.
 */
import * as THREE from 'three';
import { Geo, hex3, type RGB } from './pbr';
import { captainFigure, cockpitShell, navLights } from './ships3d';
import { upgradeCaptain } from './captainModel';

const C = {
  white: hex3('#F6F4EE'),
  off: hex3('#E8E5DC'),
  liner: hex3('#EFECE4'),
  nonskid: hex3('#E2DFD6'),
  grey: hex3('#8D969C'),
  dark: hex3('#252B30'),
  black: hex3('#121518'),
  steel: hex3('#D3D9DD'),
  teak: hex3('#B9844E'),
  cream: hex3('#EADCC0'),
  navy: hex3('#14304F'),
};
const GLOW = (h: string): RGB => hex3(h);

interface Paint { bottom: RGB; boot: RGB; top: RGB; stripe?: RGB; band?: RGB }
interface Cockpit { u0: number; u1: number; depth: number; sole?: 'deck' | 'nonskid'; soleCol?: RGB }
interface HullOpts {
  L: number; B: number;
  free: number; // kıçta borda yüksekliği (su hattından küpeşteye)
  bowRise: number; // başa doğru ek yükseklik
  draft: number;
  dead: number; // kıçta karina açısı (°)
  transom?: number; // ayna genişliği (en oranı)
  paint: Paint;
  stripeAt?: [number, number]; // küpeşteden aşağı şerit aralığı (m)
  cockpits: Cockpit[];
  rub?: 'steel' | 'rubber' | 'fender';
  bowRail?: boolean;
  full?: number; // 0 kayıcı … 1 dolgun deplasman gövdesi
}
export interface HullInfo {
  L: number; B: number;
  hb: (u: number) => number;
  top: (u: number) => number;
  z: (u: number) => number;
  soleY: number[];
}

const KC = 0.45; // kesit parametresinde kırık (chine) noktası

/** Oyuncunun seçtiği boya (D-95): yalnız kendi teknesi kurulurken dolu; trafik tekneleri etkilenmez. */
let LIVERY: { top: RGB; stripe?: RGB } | null = null;
export function withLivery<T>(l: { top?: string; stripe?: string } | null | undefined, build: () => T): T {
  LIVERY = l?.top ? { top: hex3(l.top), stripe: l.stripe ? hex3(l.stripe) : undefined } : null;
  try {
    return build();
  } finally {
    LIVERY = null;
  }
}

/** Ortak kayıcı gövde: Geo'ya yazar, gövde bilgisini döndürür. */
function hull(g: Geo, o: HullOpts): HullInfo {
  if (LIVERY) o = { ...o, paint: { ...o.paint, top: LIVERY.top, stripe: LIVERY.stripe ?? o.paint.stripe }, stripeAt: o.stripeAt ?? [0.32, 0.2] };
  const { L, B } = o;
  const tr = o.transom ?? 0.92, full = o.full ?? 0;
  const z = (u: number) => (0.5 - u) * L;
  const hb = (u: number) => {
    const aft = 0.45 + full * 0.1;
    if (u <= aft) return (B / 2) * (tr + (1 - tr) * Math.sin(((u / aft) * Math.PI) / 2));
    const s = (u - aft) / (1 - aft);
    return (B / 2) * Math.sqrt(Math.max(0, 1 - Math.pow(s, 2.1 - full * 0.5)));
  };
  const top = (u: number) => o.free + o.bowRise * u * u;
  const keel = (u: number) => {
    const f = 0.6 + full * 0.15;
    if (u < f) return -o.draft;
    const s = (u - f) / (1 - f);
    return -o.draft * (1 - Math.pow(s, 1.6)) + Math.pow(s, 2) * top(1) * 0.55;
  };
  const section = (u: number) => {
    const w = hb(u), t = top(u), kl = keel(u);
    const cx = w * 0.84;
    const dr = (o.dead + (58 - o.dead) * Math.pow(Math.max(0, (u - 0.45) / 0.55), 1.4)) * (Math.PI / 180);
    const cy = Math.min(Math.max(kl, kl + cx * Math.tan(dr)), t - 0.12);
    const pt = (k: number): [number, number] => {
      if (k <= KC) {
        const s = k / KC;
        return [cx * s, kl + (cy - kl) * (0.82 * s + 0.18 * s * s) * (1 - full * 0.3) + (cy - kl) * full * 0.3 * Math.sin((s * Math.PI) / 2)];
      }
      const s = (k - KC - 0.001) / (1 - KC - 0.001);
      const rail = Math.min(0.035, w * 0.03);
      return [cx + rail + (w - cx - rail) * Math.pow(Math.max(0, s), 0.6), cy + (t - cy) * Math.max(0, s)];
    };
    return { w, t, pt };
  };
  const WL = 0.02, BOOT = 0.08;
  const s0 = o.stripeAt?.[0] ?? 0, s1 = o.stripeAt?.[1] ?? 0;
  const kForY = (pt: (k: number) => [number, number], y: number) => {
    let a = 0, b = 1;
    if (y <= pt(0)[1]) return 0;
    if (y >= pt(1)[1]) return 1;
    for (let i = 0; i < 30; i++) {
      const m = (a + b) / 2;
      if (pt(m)[1] < y) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };
  const N = 32;
  const BASE = [0, 0.12, 0.24, 0.34, 0.41, KC, KC + 0.001, 0.52, 0.62, 0.72, 0.82, 0.9, 0.96, 1];
  const secs: { x: number; y: number }[][] = [];
  const tops: number[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const { t, pt } = section(u);
    const targets = [WL, WL + BOOT, t - s0, t - s1, t - 0.06].map((y) => kForY(pt, y));
    const ks = [...BASE, ...targets].sort((a, b) => a - b);
    for (let j = 1; j < ks.length; j++) ks[j] = Math.max(ks[j]!, ks[j - 1]! + 1e-5);
    secs.push(ks.map((k) => { const [x, y] = pt(Math.min(1, k)); return { x, y }; }));
    tops.push(t);
  }
  const P = o.paint;
  const colorAt = (y: number, t: number): RGB => {
    if (y < WL) return P.bottom;
    if (y < WL + BOOT) return P.boot;
    if (P.band && y > t - 0.06) return P.band;
    if (P.stripe && o.stripeAt && y > t - s0 && y < t - s1) return P.stripe;
    return P.top;
  };
  g.mat = 'hull';
  for (let i = 0; i < N; i++) {
    const za = z(i / N), zb = z((i + 1) / N), A = secs[i]!, Bs = secs[i + 1]!;
    for (let j = 0; j < A.length - 1; j++) {
      const ym = (A[j]!.y + A[j + 1]!.y + Bs[j]!.y + Bs[j + 1]!.y) / 4;
      const col = colorAt(ym, (tops[i]! + tops[i + 1]!) / 2);
      for (const sd of [1, -1]) {
        const a: [number, number, number] = [sd * A[j]!.x, A[j]!.y, za], b: [number, number, number] = [sd * Bs[j]!.x, Bs[j]!.y, zb];
        const c: [number, number, number] = [sd * Bs[j + 1]!.x, Bs[j + 1]!.y, zb], d: [number, number, number] = [sd * A[j + 1]!.x, A[j + 1]!.y, za];
        if (sd > 0) g.quad(a, b, c, d, col);
        else g.quad(a, d, c, b, col);
      }
    }
  }
  // ayna kıç (boya bantları kıçta da devam eder)
  g.mat = 'hullt';
  const S0 = secs[0]!, zt = z(0);
  for (let j = 0; j < S0.length - 1; j++) {
    const a = S0[j]!, b = S0[j + 1]!;
    g.quad([-a.x, a.y, zt], [a.x, a.y, zt], [b.x, b.y, zt], [-b.x, b.y, zt], colorAt((a.y + b.y) / 2, tops[0]!));
  }
  // güverte, kokpitler, iç borda, küpeşte kapağı
  const soleY = o.cockpits.map((c) => Math.min(top(c.u0), top(c.u1)) - c.depth);
  const inCp = (u: number) => o.cockpits.findIndex((c) => u >= c.u0 && u < c.u1);
  const M = 40;
  for (let i = 0; i < M; i++) {
    const u0 = i / M, u1 = (i + 1) / M, um = (u0 + u1) / 2;
    if (u1 > 0.995) break;
    const w0 = hb(u0) * 0.975, w1 = hb(u1) * 0.975, t0 = top(u0), t1 = top(u1), z0 = z(u0), z1 = z(u1);
    const ci = inCp(um);
    if (ci < 0) {
      g.mat = 'nonskid';
      const S = 4;
      for (let s = 0; s < S; s++) {
        const a0 = -1 + (2 * s) / S, a1 = -1 + (2 * (s + 1)) / S;
        const cam = (a: number, w: number) => 0.045 * (1 - a * a) * Math.min(1, w / 1.2);
        g.quad([a0 * w0, t0 + cam(a0, w0), z0], [a1 * w0, t0 + cam(a1, w0), z0], [a1 * w1, t1 + cam(a1, w1), z1], [a0 * w1, t1 + cam(a0, w1), z1], C.nonskid);
      }
      continue;
    }
    const cp = o.cockpits[ci]!, sy = soleY[ci]!;
    // taban, V karinanın o yükseklikteki iç genişliğini aşmasın (başa doğru karina yükselir)
    const inner = (u: number) => { const sc = section(u); return Math.min(hb(u) * 0.86, sc.pt(kForY(sc.pt, sy))[0] * 0.96); };
    const iw0 = inner(u0), iw1 = inner(u1);
    // taban
    g.mat = cp.sole ?? 'deck';
    g.quad([-iw0, sy, z0], [iw0, sy, z0], [iw1, sy, z1], [-iw1, sy, z1], cp.soleCol ?? (cp.sole === 'nonskid' ? C.nonskid : C.teak));
    // iç borda kaplaması + küpeşte kapağı
    g.mat = 'liner';
    // kaplama tabandan küpeşteye doğru açılır (başa doğru V'nin içini örter)
    const lw0 = hb(u0) * 0.86, lw1 = hb(u1) * 0.86;
    for (const sd of [1, -1]) {
      const q: [number, number, number][] = [[sd * iw0, sy, z0], [sd * iw1, sy, z1], [sd * lw1, t1 - 0.02, z1], [sd * lw0, t0 - 0.02, z0]];
      if (sd > 0) g.quad(q[0]!, q[3]!, q[2]!, q[1]!, C.liner);
      else g.quad(q[0]!, q[1]!, q[2]!, q[3]!, C.liner);
      g.quad([sd * lw0, t0 - 0.02, z0], [sd * w0, t0, z0], [sd * w1, t1, z1], [sd * lw1, t1 - 0.02, z1], C.off);
    }
  }
  // kokpit uç perdeleri (kıç içi ve ön perde)
  g.mat = 'liner';
  o.cockpits.forEach((cp, ci) => {
    const sy = soleY[ci]!;
    for (const [u, sgn] of [[cp.u0, 1], [cp.u1, -1]] as const) {
      const sc = section(u), w = Math.min(hb(u) * 0.86, sc.pt(kForY(sc.pt, sy))[0] * 0.96), wt = hb(u) * 0.86, t = top(u), zz = z(u);
      g.quad([-w * sgn, sy, zz], [w * sgn, sy, zz], [wt * sgn, t - 0.02, zz], [-wt * sgn, t - 0.02, zz], C.liner);
    }
  });
  // usturmaça / sürtünme bandı
  if (o.rub) {
    const rub = o.rub;
    g.mat = rub === 'steel' ? 'steel' : 'rubber';
    const r = rub === 'fender' ? Math.max(0.12, B * 0.035) : 0.035;
    for (let i = 0; i < M; i++) {
      const u0 = i / M, u1 = Math.min(0.985, (i + 1) / M);
      if (u0 >= 0.985) break;
      for (const sd of [1, -1]) g.cyl([sd * hb(u0) * 1.005, top(u0) - (rub === 'fender' ? 0.12 : 0.03), z(u0)], [sd * hb(u1) * 1.005, top(u1) - (rub === 'fender' ? 0.12 : 0.03), z(u1)], r, r, rub === 'fender' ? 8 : 5, rub === 'steel' ? C.steel : C.black);
    }
  }
  // baş korkuluğu (paslanmaz)
  if (o.bowRail) {
    g.mat = 'steel';
    const pts: [number, number, number][][] = [[], []];
    for (let u = 0.6; u <= 0.97; u += 0.0925) {
      for (const [k, sd] of [[0, 1], [1, -1]] as const) {
        const x = sd * hb(u) * 0.93, y = top(u);
        g.cyl([x, y, z(u)], [x, y + 0.55, z(u)], 0.018, 0.018, 6, C.steel);
        pts[k]!.push([x, y + 0.55, z(u)]);
      }
    }
    for (const line of pts) for (let i = 0; i < line.length - 1; i++) g.cyl(line[i]!, line[i + 1]!, 0.022, 0.022, 6, C.steel);
    const a = pts[0]!.at(-1)!, b = pts[1]!.at(-1)!;
    g.cyl(a, [0, a[1], a[2] - 0.25], 0.022, 0.022, 6, C.steel);
    g.cyl(b, [0, b[1], b[2] - 0.25], 0.022, 0.022, 6, C.steel);
  }
  // paslanmaz baş fenerliği ve demir makarası
  g.mat = 'steel';
  g.box(0, top(0.985) + 0.04, z(0.975), 0.12, 0.06, 0.4, C.steel);
  return { L, B, hb, top, z, soleY };
}

/** Kokpit konsolu (dümen yeri): gövde, eğimli pano, saatler, harita ekranı, pusula, gaz kolu ve ayrı dönen dümen. */
function console3d(root: THREE.Group, g: Geo, x: number, y: number, z: number, o: { w?: number; body?: RGB; standing?: boolean; eyeH?: number; wind?: boolean; cabin?: number; back?: number } = {}): void {
  const w = o.w ?? 0.9, body = o.body ?? C.white;
  g.mat = 'super';
  g.cush(x, y + 0.42, z, w, 0.84, 0.6, body, 0.06);
  // eğimli pano
  const tilt = 0.42;
  g.push(new THREE.Matrix4().makeTranslation(x, y + 0.86, z - 0.02).multiply(new THREE.Matrix4().makeRotationX(tilt)));
  g.mat = 'rubber';
  g.box(0, 0, 0, w * 0.94, 0.05, 0.52, C.dark);
  g.mat = 'emit';
  g.box(0, 0.03, -0.06, w * 0.5, 0.012, 0.3, GLOW('#0a0d10')); // harita ekranının çerçevesi
  for (const sx of [-1, 1]) {
    g.mat = 'steel';
    g.torus([sx * w * 0.36, 0.03, 0.08], 0.06, 0.009, C.steel, 16, 4);
    g.mat = 'emit';
    g.cyl([sx * w * 0.36, 0.026, 0.08], [sx * w * 0.36, 0.034, 0.08], 0.055, 0.055, 18, GLOW('#1b2a33'), true);
    for (let k = 0; k <= 6; k++) { const an = Math.PI * (0.8 - k * 0.27) + Math.PI * 0.01; g.box(sx * w * 0.36 + Math.cos(an) * 0.043, 0.036, 0.08 - Math.sin(an) * 0.043, 0.008, 0.002, 0.008, GLOW('#dfe9e6')); }
    g.box(sx * w * 0.36 - 0.012, 0.037, 0.068, 0.006, 0.002, 0.045, GLOW('#ff8a4a'));
  }
  g.pop();
  // canlı harita ekranı (D-97): oyuncunun teknesinde sahne üzerine çizer, trafikte düz mavi kalır
  const mfd = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.47, 0.275).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#1f6f9c', toneMapped: false }));
  mfd.applyMatrix4(new THREE.Matrix4().makeTranslation(x, y + 0.86, z - 0.02).multiply(new THREE.Matrix4().makeRotationX(tilt)).multiply(new THREE.Matrix4().makeTranslation(0, 0.038, -0.06)));
  mfd.userData.noShadow = true;
  root.add(mfd);
  root.userData.mfd = mfd;
  // pusula
  g.mat = 'rubber';
  g.cyl([x, y + 0.88, z - 0.24], [x, y + 0.98, z - 0.24], 0.07, 0.06, 12, C.black, true);
  g.mat = 'clear';
  g.sphere([x, y + 1.0, z - 0.24], 0.07, [1, 1, 1], 5, 10, 0.7);
  // gaz kumandası (D-27): siyah taban plakası + krom gövde; ikiz kollar ayrı nesne (komuta göre öne/arkaya yatar)
  const tx = x + w * 0.36, ty = y + 0.9, tz = z + 0.14;
  g.mat = 'rubber';
  g.cush(tx, ty + 0.012, tz, 0.2, 0.024, 0.24, C.black, 0.01);
  g.mat = 'steel';
  g.cush(tx, ty + 0.06, tz, 0.15, 0.08, 0.16, C.steel, 0.03);
  const lg = new Geo();
  lg.mat = 'steel';
  for (const sx of [-0.025, 0.025]) {
    lg.cyl([sx, 0, 0], [sx, 0.12, -0.015], 0.009, 0.008, 8, C.steel);
    // yatay krom tutamak, dışa doğru
    lg.cyl([sx, 0.125, -0.018], [sx + 0.045 * Math.sign(sx), 0.125, -0.018], 0.014, 0.014, 12, C.steel, true);
  }
  const levers = lg.build();
  const lpiv = new THREE.Group();
  lpiv.add(levers);
  lpiv.position.set(tx, ty + 0.09, tz);
  root.add(lpiv);
  root.userData.throttle = lpiv;
  // küçük rüzgârlık
  if (o.wind) {
    g.mat = 'clear';
    g.push(new THREE.Matrix4().makeTranslation(x, y + 1.02, z - 0.3).multiply(new THREE.Matrix4().makeRotationX(-0.5)));
    g.box(0, 0.16, 0, w * 0.96, 0.32, 0.015, [1, 1, 1]);
    g.pop();
    g.mat = 'steel';
    g.box(x, y + 1.29, z - 0.44, w * 0.98, 0.025, 0.03, C.steel);
  }
  // yat dümeni (D-27): maun çember, üç paslanmaz kol (çembere geçen bağlantılarla), krom göbek; dümen açısıyla döner
  const wg = new Geo();
  wg.mat = 'wood';
  wg.torus([0, 0, 0], 0.19, 0.022, hex3('#6E2E14'), 32, 10, 'z');
  wg.mat = 'steel';
  for (const a of [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6]) {
    const c = Math.cos(a), s = Math.sin(a), px = -s, py = c;
    // kökü dar, uca doğru genişleyen iki kollu (ortası oyuk) kol
    for (const off of [-1, 1]) {
      wg.cyl([c * 0.04 + px * off * 0.008, s * 0.04 + py * off * 0.008, 0], [c * 0.175 + px * off * 0.03, s * 0.175 + py * off * 0.03, 0], 0.007, 0.006, 6, C.steel);
    }
    wg.cush(c * 0.19, s * 0.19, 0, 0.05, 0.05, 0.05, C.steel, 0.012); // çember bağlantısı
  }
  wg.cyl([0, 0, -0.035], [0, 0, 0.025], 0.045, 0.04, 16, C.steel, true);
  wg.mat = 'super';
  wg.cyl([0, 0, -0.037], [0, 0, -0.036], 0.03, 0.03, 16, hex3('#E9EEF2'), true);
  const wheel = wg.build();
  const mount = new THREE.Group();
  mount.add(wheel);
  mount.position.set(x - 0.05, y + 1.02, z + 0.32);
  mount.rotation.x = -0.55;
  mount.rotation.y = Math.PI; // amblemli göbek kaptana dönük
  root.add(mount);
  root.userData.wheel = wheel;
  // kokpit kamerası göz noktası, kabuğu ve dümendeki kaptan (D-19..D-23)
  // D-37: göz (ve kokpit kabuğu) teknenin orta hattında; dümen konsolu yanda olabilir
  // büyük teknede (dümen evi) göz daha geride ve yüksekte: geniş konsol, ön cam ve dikmeler görünür (D-43)
  const big = (o.cabin ?? 0) > 2.4;
  // D-47: göz biraz geride ve yukarıda ("geri çekilmiş" kokpit): dümen simidi ve konsol ekranın alt kısmında görünür.
  // Yandaki konsolda göz orta hattan dümene doğru biraz kayar; ne kadar yandaysa o kadar geri çekilir.
  const back = o.back ?? (big ? 2.45 : 2.25 + Math.abs(x) * 0.9);
  const eye = { x: x * (big ? 0.6 : 0.35), y: y + (o.eyeH ?? (o.standing === false ? 1.75 : 1.85)) + (big ? 0 : 0.3), z: z + back };
  root.userData.helm = eye;
  root.userData.shell = cockpitShell(eye, { w: o.cabin, depth: back + 0.35 });
  root.add(root.userData.shell as THREE.Group);
  const cap = captainFigure();
  cap.position.set(x - 0.05, y, z + 0.62);
  root.add(cap);
  // gerçek kaptan modeli (D-40) yüklenince basit çizimin yerini alır; eller simidin çemberinde
  upgradeCaptain(cap, { center: new THREE.Vector3(0, 1.02, -0.3), radius: 0.19, tilt: 0.55 });
  root.userData.captain = cap;
}

/** Dıştan takma motor(lar): kaporta, şerit, ayak, kavitasyon plakası, pervane. */
function outboards(g: Geo, h: HullInfo, n: number, cowl: RGB, accent: RGB): void {
  const zt = h.z(0), yTop = h.top(0);
  for (let i = 0; i < n; i++) {
    const ox = n === 1 ? 0 : (i - (n - 1) / 2) * Math.min(0.72, h.B * 0.26);
    g.mat = 'super';
    g.cush(ox, yTop + 0.18, zt + 0.42, 0.48, 0.62, 0.66, cowl, 0.1);
    g.box(ox, yTop + 0.06, zt + 0.42, 0.5, 0.06, 0.68, accent);
    g.mat = 'metal';
    g.box(ox, yTop - 0.5, zt + 0.46, 0.18, 0.9, 0.32, C.dark);
    g.box(ox, -0.12, zt + 0.5, 0.36, 0.03, 0.46, C.dark);
    g.cyl([ox, -0.3, zt + 0.3], [ox, -0.3, zt + 0.7], 0.06, 0.05, 8, C.dark, true);
    for (let b = 0; b < 3; b++) {
      const a = (b / 3) * Math.PI * 2;
      g.box(ox + Math.cos(a) * 0.1, -0.3 + Math.sin(a) * 0.1, zt + 0.72, 0.05, 0.16, 0.02, C.grey);
    }
  }
}

/** Kıç yüzme platformu (tik) ve merdiven. */
function swimPlatform(g: Geo, h: HullInfo, len = 0.7): void {
  const zt = h.z(0), w = h.hb(0) * 1.85;
  g.mat = 'super';
  g.box(0, 0.24, zt + len / 2, w, 0.12, len, C.white);
  g.mat = 'deck';
  g.box(0, 0.305, zt + len / 2, w - 0.06, 0.012, len - 0.06, C.teak);
  g.mat = 'steel';
  for (const dx of [-0.18, 0.18]) g.cyl([w * 0.3 + dx, 0.3, zt + len - 0.05], [w * 0.3 + dx, -0.4, zt + len + 0.05], 0.015, 0.015, 5, C.steel);
  for (let k = 0; k < 3; k++) g.cyl([w * 0.3 - 0.18, 0.1 - k * 0.22, zt + len], [w * 0.3 + 0.18, 0.1 - k * 0.22, zt + len], 0.015, 0.015, 5, C.steel);
}

/** Yan profil + koyu cam bandı (camlı üst yapı). */
function house(g: Geo, w: number, shape: [number, number][], glass: [number, number][], col: RGB = C.white): void {
  g.mat = 'super';
  g.prism(w, shape, col);
  g.mat = 'glass';
  g.prism(w + 0.04, glass, C.black);
}

function seat(g: Geo, x: number, y: number, z: number, w: number, col: RGB = C.cream, back = true): void {
  g.mat = 'leather';
  g.cush(x, y + 0.12, z, w, 0.16, 0.5, col, 0.05);
  if (back) g.cush(x, y + 0.42, z + 0.24, w, 0.5, 0.14, col, 0.05);
  g.mat = 'super';
  g.box(x, y - 0.02, z, w, 0.14, 0.5, C.white);
}

// ------------------------------------------------------------------ 10 tekne

export function bowrider(L: number, B: number): THREE.Group {
  const root = new THREE.Group(), g = new Geo();
  const h = hull(g, { L, B, free: 0.78, bowRise: 0.22, draft: 0.38, dead: 19, paint: { bottom: C.navy, boot: C.navy, top: C.white, stripe: hex3('#1D4F91') }, stripeAt: [0.32, 0.2], cockpits: [{ u0: 0.04, u1: 0.62, depth: 0.55 }, { u0: 0.66, u1: 0.9, depth: 0.42 }], rub: 'steel', bowRail: true });
  const zw = h.z(0.63);
  // ikiye bölünmüş, yanlara kıvrılan ön cam
  g.mat = 'clear';
  for (const sd of [1, -1]) {
    g.push(new THREE.Matrix4().makeTranslation(sd * B * 0.24, h.top(0.63), zw).multiply(new THREE.Matrix4().makeRotationY(sd * 0.18)).multiply(new THREE.Matrix4().makeRotationX(-0.75)));
    g.box(0, 0.22, 0, B * 0.36, 0.44, 0.015, [1, 1, 1]);
    g.pop();
  }
  g.mat = 'steel';
  for (const sd of [1, -1]) g.cyl([sd * B * 0.06, h.top(0.63) + 0.32, zw + 0.2], [sd * B * 0.44, h.top(0.63) + 0.3, zw + 0.24], 0.016, 0.016, 6, C.steel);
  // baş U minderleri
  g.mat = 'leather';
  const sb = h.soleY[1]!;
  for (const sd of [1, -1]) g.cush(sd * B * 0.3, sb + 0.22, h.z(0.78), 0.42, 0.3, L * 0.2, C.cream, 0.05);
  // sancakta konsol, iskelede yolcu konsolu
  const sy = h.soleY[0]!;
  console3d(root, g, B * 0.22, sy, h.z(0.56), { w: 0.72, standing: false });
  g.mat = 'super';
  g.cush(-B * 0.22, sy + 0.4, h.z(0.56), 0.72, 0.8, 0.58, C.white, 0.06);
  seat(g, B * 0.22, sy + 0.2, h.z(0.44), 0.6);
  seat(g, -B * 0.22, sy + 0.2, h.z(0.44), 0.6);
  // kıç sedir
  g.mat = 'leather';
  g.cush(0, sy + 0.26, h.z(0.1), B * 0.76, 0.34, 0.55, C.cream, 0.05);
  g.cush(0, sy + 0.62, h.z(0.06), B * 0.76, 0.42, 0.16, C.cream, 0.05);
  outboards(g, h, 1, C.white, hex3('#1D4F91'));
  // kıç fener direği (her yönden görünen beyaz fener)
  g.mat = 'steel';
  g.cyl([B * 0.36, h.top(0.05), h.z(0.05)], [B * 0.36, h.top(0.05) + 1.35, h.z(0.05)], 0.018, 0.015, 6, C.steel);
  root.add(g.build());
  navLights(root, B * 0.44, h.top(0.75) + 0.1, h.z(0.75), { x: B * 0.36, y: h.top(0.05) + 1.4, z: h.z(0.05) });
  return root;
}

export function rib(L: number, B: number): THREE.Group {
  const root = new THREE.Group(), g = new Geo();
  const h = hull(g, { L, B: B * 0.84, free: 0.5, bowRise: 0.18, draft: 0.34, dead: 22, paint: { bottom: hex3('#2A3036'), boot: hex3('#2A3036'), top: hex3('#3A4249') }, cockpits: [{ u0: 0.03, u1: 0.86, depth: 0.22, sole: 'nonskid', soleCol: hex3('#5B646B') }] });
  // şişme borular (kumaş, gri) + turuncu şerit
  g.mat = 'fabric';
  const tube = LIVERY?.top ?? hex3('#4A5057'), R = B * 0.12;
  const at = (u: number, sd: number): [number, number, number] => [sd * (h.hb(u) * 0.84 / 0.84 * 1.0 + R * 0.15), h.top(u) + R * 0.35, h.z(u) + (u < 0.02 ? 0.25 : 0)];
  for (const sd of [1, -1]) for (let i = 0; i < 24; i++) {
    const u0 = i / 24 * 0.98, u1 = (i + 1) / 24 * 0.98;
    g.cyl(at(u0, sd), at(u1, sd), R, R, 10, tube);
  }
  g.cyl(at(0.98, 1), at(0.98, -1), R, R, 10, tube);
  for (const sd of [1, -1]) g.sphere(at(0, sd), R, tube, 6, 10);
  g.mat = 'rubber';
  for (const sd of [1, -1]) for (let i = 2; i < 20; i++) {
    const u0 = i / 24, u1 = (i + 1) / 24, p0 = at(u0, sd), p1 = at(u1, sd);
    g.cyl([p0[0] + sd * R * 0.98, p0[1], p0[2]], [p1[0] + sd * R * 0.98, p1[1], p1[2]], 0.025, 0.025, 5, LIVERY?.stripe ?? hex3('#E8702A'));
  }
  const sy = h.soleY[0]!;
  console3d(root, g, 0, sy, h.z(0.5), { w: 0.62, body: hex3('#2F363C'), wind: true });
  // jokey koltuk
  g.mat = 'leather';
  g.cush(0, sy + 0.55, h.z(0.36), 0.5, 0.5, 0.62, hex3('#22272C'), 0.08);
  g.mat = 'steel';
  g.cyl([-0.3, sy + 0.8, h.z(0.3)], [0.3, sy + 0.8, h.z(0.3)], 0.02, 0.02, 6, C.steel);
  // kıç çerçevesi (anten/ışık direği)
  for (const sd of [1, -1]) g.cyl([sd * B * 0.3, h.top(0.08), h.z(0.08)], [sd * B * 0.18, h.top(0.08) + 1.3, h.z(0.04)], 0.025, 0.025, 6, C.steel);
  g.cyl([B * 0.18, h.top(0.08) + 1.3, h.z(0.04)], [-B * 0.18, h.top(0.08) + 1.3, h.z(0.04)], 0.025, 0.025, 6, C.steel);
  outboards(g, h, 1, C.black, hex3('#E8702A'));
  root.add(g.build());
  navLights(root, B * 0.42, h.top(0.8) + 0.3, h.z(0.8), { y: h.top(0) + 1.45, z: h.z(0.04) }, { y: h.top(0) + 1.45, z: h.z(0.04) });
  return root;
}

export function centerConsole(L: number, B: number): THREE.Group {
  const root = new THREE.Group(), g = new Geo();
  const h = hull(g, { L, B, free: 0.92, bowRise: 0.3, draft: 0.45, dead: 22, paint: { bottom: hex3('#1E3A52'), boot: hex3('#1E3A52'), top: hex3('#8CC3E3'), band: C.white }, cockpits: [{ u0: 0.03, u1: 0.84, depth: 0.62, sole: 'nonskid' }], rub: 'steel', bowRail: true });
  const sy = h.soleY[0]!, zc = h.z(0.5);
  console3d(root, g, 0, sy, zc, { w: 0.95, wind: true });
  // T-top: dört paslanmaz boru, tente, olta tutucular
  g.mat = 'steel';
  for (const sx of [-1, 1]) for (const dz of [-0.55, 0.95]) g.cyl([sx * 0.55, sy, zc + dz], [sx * 0.55, sy + 2.35, zc + dz * 0.9], 0.035, 0.035, 8, C.steel);
  g.mat = 'super';
  g.cush(0, sy + 2.4, zc + 0.2, 1.6, 0.09, 2.0, C.white, 0.03);
  g.mat = 'steel';
  for (let k = 0; k < 5; k++) g.cyl([-0.6 + k * 0.3, sy + 2.45, zc + 1.1], [-0.6 + k * 0.3, sy + 2.9, zc + 1.3], 0.02, 0.02, 6, C.steel);
  // dayanma koltuğu (leaning post) ve baş minderleri
  seat(g, 0, sy + 0.35, zc + 1.0, 0.9, C.cream);
  g.mat = 'leather';
  g.cush(0, sy + 0.28, h.z(0.72), 1.0, 0.4, 0.8, C.cream, 0.06);
  outboards(g, h, 2, C.white, hex3('#1E3A52'));
  root.add(g.build());
  navLights(root, B * 0.45, h.top(0.78) + 0.1, h.z(0.78), { y: sy + 2.5, z: zc + 0.2 }, { y: sy + 2.5, z: zc + 0.2 });
  return root;
}

export function cabinCruiser(L: number, B: number): THREE.Group {
  const root = new THREE.Group(), g = new Geo();
  const red = hex3('#B5202B');
  const h = hull(g, { L, B, free: 1.0, bowRise: 0.32, draft: 0.55, dead: 20, paint: { bottom: red, boot: red, top: C.white, stripe: red }, stripeAt: [0.36, 0.24], cockpits: [{ u0: 0.04, u1: 0.5, depth: 0.6 }], rub: 'steel', bowRail: true });
  const t = h.top(0.55);
  // alçak baş kamarası (eğimli), yan pencereler ve tavan lumbozu
  house(g, B * 0.72, [[h.z(0.92), t + 0.02], [h.z(0.72), t + 0.55], [h.z(0.53), t + 0.62], [h.z(0.5), t - 0.1], [h.z(0.92), t - 0.1]],
    [[h.z(0.82), t + 0.24], [h.z(0.7), t + 0.45], [h.z(0.58), t + 0.48], [h.z(0.58), t + 0.3]]);
  g.mat = 'glass';
  g.box(0, t + 0.63, h.z(0.6), 0.5, 0.02, 0.5, C.black);
  // saran ön cam
  g.mat = 'clear';
  g.push(new THREE.Matrix4().makeTranslation(0, t + 0.6, h.z(0.51)).multiply(new THREE.Matrix4().makeRotationX(-0.55)));
  g.box(0, 0.25, 0, B * 0.8, 0.5, 0.015, [1, 1, 1]);
  g.pop();
  g.mat = 'steel';
  g.box(0, t + 1.05, h.z(0.51) + 0.26, B * 0.82, 0.03, 0.04, C.steel);
  const sy = h.soleY[0]!;
  console3d(root, g, B * 0.22, sy, h.z(0.44), { w: 0.75, standing: false });
  seat(g, B * 0.22, sy + 0.2, h.z(0.34), 0.62);
  g.mat = 'leather';
  g.cush(-B * 0.2, sy + 0.25, h.z(0.3), 0.6, 0.32, L * 0.16, C.cream, 0.05);
  g.cush(0, sy + 0.25, h.z(0.09), B * 0.76, 0.32, 0.55, C.cream, 0.05);
  swimPlatform(g, h, 0.6);
  root.add(g.build());
  navLights(root, B * 0.45, t + 0.1, h.z(0.7), { y: t + 1.6, z: h.z(0.48) }, { y: h.top(0) + 0.5, z: h.z(0.01) });
  return root;
}

export function pilotBoat(L: number, B: number): THREE.Group {
  const root = new THREE.Group(), g = new Geo();
  const orange = hex3('#EE7623');
  const h = hull(g, { L, B, free: 1.25, bowRise: 0.4, draft: 0.8, dead: 24, paint: { bottom: C.black, boot: C.black, top: orange, band: C.black }, cockpits: [{ u0: 0.03, u1: 0.9, depth: 0.55, sole: 'nonskid', soleCol: hex3('#6B7378') }], rub: 'fender' });
  const sy = h.soleY[0]!;
  // dümen evi: dik pencereli, kıça doğru açık
  const zf = h.z(0.66), za = h.z(0.4);
  house(g, B * 0.72, [[zf, sy], [zf + 0.35, sy + 2.25], [za, sy + 2.3], [za, sy]], [[zf + 0.05, sy + 1.25], [zf + 0.33, sy + 2.05], [za + 0.05, sy + 2.08], [za + 0.05, sy + 1.25]]);
  g.mat = 'super';
  g.cush(0, sy + 2.36, (zf + za) / 2, B * 0.78, 0.12, za - zf + 0.4, C.white, 0.04);
  console3d(root, g, 0, sy, zf + 0.45, { w: 1.6, body: hex3('#5C6368'), eyeH: 1.6, cabin: B * 0.78 });
  seat(g, 0, sy + 0.3, zf + 1.3, 0.6, hex3('#2B2F34'));
  // direk, radar, projektör
  g.mat = 'steel';
  g.cyl([0, sy + 2.4, za - 0.6], [0, sy + 4.0, za - 0.6], 0.06, 0.05, 8, C.steel);
  g.mat = 'rubber';
  g.box(0, sy + 3.6, za - 0.6, 1.3, 0.09, 0.22, C.dark);
  g.mat = 'metal';
  g.cyl([0.35, sy + 2.45, zf + 0.6], [0.35, sy + 2.65, zf + 0.6], 0.09, 0.09, 10, C.grey, true);
  // kıç çekme babası
  g.cyl([0, sy, h.z(0.12)], [0, sy + 0.7, h.z(0.12)], 0.12, 0.12, 10, C.dark, true);
  root.add(g.build());
  navLights(root, B * 0.47, sy + 1.6, zf + 0.2, { y: sy + 4.05, z: za - 0.6 }, { y: h.top(0) + 0.5, z: h.z(0.01) });
  return root;
}

export function sportCruiser(L: number, B: number): THREE.Group {
  const root = new THREE.Group(), g = new Geo();
  const h = hull(g, { L, B, free: 1.05, bowRise: 0.38, draft: 0.65, dead: 19, paint: { bottom: hex3('#2E3338'), boot: hex3('#2E3338'), top: C.white, stripe: hex3('#2E3338') }, stripeAt: [0.5, 0.3], cockpits: [{ u0: 0.04, u1: 0.46, depth: 0.62 }], rub: 'steel', bowRail: true });
  const t = h.top(0.5), sy = h.soleY[0]!;
  // gövde yan pencere bantları (koyu)
  g.mat = 'glass';
  for (const sd of [1, -1]) g.box(sd * h.hb(0.62) * 1.0, t - 0.42, h.z(0.62), 0.03, 0.14, L * 0.2, C.black);
  // uzun, eğik üst yapı + sert tavan (hardtop)
  house(g, B * 0.8, [[h.z(0.8), t + 0.05], [h.z(0.58), t + 1.25], [h.z(0.28), t + 1.32], [h.z(0.26), t + 1.15], [h.z(0.48), t + 0.05]],
    [[h.z(0.74), t + 0.32], [h.z(0.58), t + 1.12], [h.z(0.3), t + 1.17], [h.z(0.32), t + 0.95], [h.z(0.48), t + 0.42]]);
  g.mat = 'glass';
  g.box(0, t + 1.34, h.z(0.42), B * 0.4, 0.02, L * 0.12, C.black); // tavan camı
  // baş güneşlenme minderleri
  g.mat = 'leather';
  g.cush(0, h.top(0.86) + 0.12, h.z(0.86), B * 0.5, 0.16, L * 0.12, C.cream, 0.05);
  console3d(root, g, B * 0.2, sy, h.z(0.46), { w: 1.1, standing: false, eyeH: 1.75, cabin: B * 0.72, back: 1.55 });
  seat(g, B * 0.2, sy + 0.2, h.z(0.37), 0.62);
  g.mat = 'leather';
  g.cush(-B * 0.18, sy + 0.25, h.z(0.3), 0.7, 0.32, L * 0.14, C.cream, 0.05);
  g.cush(0, sy + 0.25, h.z(0.08), B * 0.74, 0.32, 0.6, C.cream, 0.05);
  swimPlatform(g, h, 0.9);
  root.add(g.build());
  navLights(root, B * 0.46, t + 0.15, h.z(0.74), { y: t + 1.5, z: h.z(0.3) }, { y: h.top(0) + 0.4, z: h.z(0.01) });
  return root;
}

export function patrolBoat(L: number, B: number): THREE.Group {
  const root = new THREE.Group(), g = new Geo();
  const grey = hex3('#7C8A94'), orange = hex3('#E8702A');
  const h = hull(g, { L, B, free: 1.25, bowRise: 0.42, draft: 0.75, dead: 22, paint: { bottom: hex3('#262C31'), boot: hex3('#262C31'), top: grey, stripe: orange }, stripeAt: [0.75, 0.5], cockpits: [{ u0: 0.03, u1: 0.9, depth: 0.5, sole: 'nonskid', soleCol: hex3('#5E676D') }], rub: 'fender' });
  const sy = h.soleY[0]!;
  const zf = h.z(0.68), za = h.z(0.42);
  house(g, B * 0.74, [[zf, sy], [zf + 0.45, sy + 2.3], [za, sy + 2.35], [za, sy]], [[zf + 0.08, sy + 1.3], [zf + 0.42, sy + 2.12], [za + 0.05, sy + 2.15], [za + 0.05, sy + 1.3]], hex3('#CDD3D7'));
  console3d(root, g, 0, sy, zf + 0.5, { w: 1.7, body: hex3('#4E575E'), eyeH: 1.6, cabin: B * 0.78 });
  seat(g, 0, sy + 0.3, zf + 1.35, 0.6, hex3('#2B2F34'));
  // direk, ışık çubuğu, mavi tepe lambası
  g.mat = 'super';
  g.prism(0.25, [[za - 0.2, sy + 2.3], [za - 0.4, sy + 3.9], [za - 0.9, sy + 3.9], [za - 1.1, sy + 2.3]], hex3('#CDD3D7'));
  g.mat = 'rubber';
  g.box(0, sy + 3.98, za - 0.65, 1.5, 0.12, 0.28, C.dark);
  g.mat = 'emit';
  g.sphere([0, sy + 4.2, za - 0.65], 0.13, GLOW('#3A7BFF'), 6, 10);
  // kıç güverte: çekme babası, can simidi
  g.mat = 'metal';
  g.cyl([0, sy, h.z(0.12)], [0, sy + 0.7, h.z(0.12)], 0.12, 0.12, 10, C.dark, true);
  g.mat = 'super';
  g.torus([B * 0.36, sy + 0.9, za + 0.3], 0.26, 0.06, orange, 16, 6, 'x');
  root.add(g.build());
  navLights(root, B * 0.47, sy + 1.7, zf + 0.2, { y: sy + 4.0, z: za - 0.3 }, { y: h.top(0) + 0.5, z: h.z(0.01) });
  return root;
}

export function flybridge(L: number, B: number): THREE.Group {
  const root = new THREE.Group(), g = new Geo();
  const navy = hex3('#0F2A4A');
  const h = hull(g, { L, B, free: 1.4, bowRise: 0.45, draft: 0.9, dead: 17, paint: { bottom: navy, boot: navy, top: C.white, band: navy }, cockpits: [{ u0: 0.04, u1: 0.24, depth: 0.7 }], rub: 'steel', bowRail: true });
  const t = h.top(0.4);
  // salon: büyük camlı ana kat
  const sf = h.z(0.74), sa = h.z(0.24);
  house(g, B * 0.86, [[sf, t], [sf + 1.1, t + 1.95], [sa, t + 2.0], [sa, t]], [[sf + 0.25, t + 0.7], [sf + 1.05, t + 1.65], [sa + 0.1, t + 1.68], [sa + 0.1, t + 0.75]]);
  // flybridge güvertesi, üst dümen, bimini
  const fb = t + 2.0;
  g.mat = 'super';
  g.prism(B * 0.84, [[sf + 1.4, fb], [sf + 1.5, fb + 0.4], [sa + 0.6, fb + 0.4], [sa + 0.6, fb]], C.white);
  g.mat = 'nonskid';
  g.box(0, fb + 0.41, (sf + 1.5 + sa + 0.6) / 2, B * 0.8, 0.01, sa - sf - 0.1, C.nonskid);
  console3d(root, g, B * 0.1, fb + 0.4, sf + 1.9, { w: 1.4, standing: false, cabin: B * 0.7 });
  seat(g, B * 0.1, fb + 0.62, sf + 2.8, 1.1);
  g.mat = 'leather';
  g.cush(-B * 0.26, fb + 0.65, sf + 3.2, 0.6, 0.32, 1.6, C.cream, 0.05);
  g.mat = 'steel';
  for (const sx of [-1, 1]) for (const dz of [2.2, 4.2]) g.cyl([sx * B * 0.38, fb + 0.4, sf + dz], [sx * B * 0.36, fb + 2.7, sf + dz], 0.03, 0.03, 6, C.steel);
  g.mat = 'fabric';
  g.cush(0, fb + 2.75, sf + 3.2, B * 0.8, 0.06, 2.6, navy, 0.02);
  // flybridge korkuluğu
  g.mat = 'steel';
  for (const sd of [1, -1]) g.cyl([sd * B * 0.42, fb + 1.2, sf + 1.6], [sd * B * 0.42, fb + 1.2, sa + 0.6], 0.02, 0.02, 6, C.steel);
  swimPlatform(g, h, 1.0);
  root.add(g.build());
  navLights(root, B * 0.46, t + 0.9, sf + 0.4, { y: fb + 3.0, z: sf + 3.6 }, { y: h.top(0) + 0.6, z: h.z(0.01) });
  return root;
}

export function trawlerYacht(L: number, B: number): THREE.Group {
  const root = new THREE.Group(), g = new Geo();
  const green = hex3('#21493B'), cream = hex3('#F4F1E8');
  const h = hull(g, { L, B, free: 1.55, bowRise: 0.6, draft: 1.4, dead: 26, full: 0.8, transom: 0.86, paint: { bottom: hex3('#7A2421'), boot: cream, top: green, band: cream }, cockpits: [{ u0: 0.04, u1: 0.2, depth: 0.75, sole: 'deck' }], rub: 'steel', bowRail: true });
  const t = h.top(0.45);
  // teak güverte şeridi: ahşap küpeşte
  g.mat = 'wood';
  for (let i = 0; i < 30; i++) {
    const u0 = i / 30 * 0.96, u1 = (i + 1) / 30 * 0.96;
    for (const sd of [1, -1]) g.box(sd * h.hb((u0 + u1) / 2) * 0.96, h.top((u0 + u1) / 2) + 0.55, (h.z(u0) + h.z(u1)) / 2, 0.08, 0.06, Math.abs(h.z(u1) - h.z(u0)) + 0.02, C.teak);
  }
  // salon ve dik camlı dümen evi
  const sf = h.z(0.7), sa = h.z(0.2);
  house(g, B * 0.82, [[sf, t], [sf, t + 2.0], [sa, t + 2.0], [sa, t]], [[sf + 0.1, t + 1.0], [sf + 0.1, t + 1.7], [sa + 0.15, t + 1.7], [sa + 0.15, t + 1.0]], cream);
  const ph = t + 2.0, pf = sf + 0.4, pa = sf + 3.6;
  house(g, B * 0.66, [[pf, ph], [pf + 0.15, ph + 1.95], [pa, ph + 1.95], [pa, ph]], [[pf + 0.03, ph + 0.85], [pf + 0.15, ph + 1.82], [pa - 0.1, ph + 1.82], [pa - 0.1, ph + 0.85]], cream);
  console3d(root, g, 0, ph - 0.2, pf + 0.55, { w: 1.6, body: hex3('#7A5638'), eyeH: 1.85, cabin: B * 0.62 });
  // direk ve bumba
  g.mat = 'steel';
  g.cyl([0, ph + 1.95, pa + 0.5], [0, ph + 5.2, pa + 0.5], 0.08, 0.06, 8, C.steel);
  g.cyl([0, ph + 2.3, pa + 0.5], [0, ph + 1.5, pa + 4.2], 0.05, 0.05, 6, C.steel);
  g.mat = 'rubber';
  g.box(0, ph + 4.4, pa + 0.5, 1.1, 0.08, 0.2, C.dark);
  root.add(g.build());
  navLights(root, B * 0.47, ph + 0.4, pf + 0.2, { y: ph + 5.25, z: pa + 0.5 }, { y: h.top(0) + 0.8, z: h.z(0.01) });
  return root;
}

export function superyacht(L: number, B: number): THREE.Group {
  const root = new THREE.Group(), g = new Geo();
  const h = hull(g, { L, B, free: 1.9, bowRise: 0.7, draft: 1.5, dead: 16, full: 0.25, paint: { bottom: hex3('#1A2733'), boot: hex3('#1A2733'), top: C.white, stripe: hex3('#1A2733') }, stripeAt: [0.95, 0.55], cockpits: [{ u0: 0.04, u1: 0.16, depth: 0.8, sole: 'deck' }], rub: 'steel', bowRail: true });
  const t = h.top(0.45);
  // gövde yan cam bantları
  g.mat = 'glass';
  for (const sd of [1, -1]) g.box(sd * h.hb(0.5) * 1.0, t - 0.75, h.z(0.5), 0.03, 0.4, L * 0.45, C.black);
  // üç kat, kıça doğru kademeli; her katta koyu cam bandı
  const decks = [
    { f: 0.78, a: 0.16, hh: 2.2, w: 0.9 },
    { f: 0.66, a: 0.26, hh: 2.0, w: 0.82 },
    { f: 0.56, a: 0.36, hh: 1.6, w: 0.66 },
  ];
  let y = t;
  for (const d of decks) {
    const zf = h.z(d.f), za = h.z(d.a);
    house(g, B * d.w, [[zf, y], [zf + 1.3, y + d.hh], [za, y + d.hh], [za + 0.2, y]], [[zf + 0.3, y + d.hh * 0.35], [zf + 1.25, y + d.hh * 0.85], [za + 0.15, y + d.hh * 0.85], [za + 0.2, y + d.hh * 0.35]]);
    y += d.hh;
  }
  // açık köprü (en üstte) ve radar kemeri
  const zb = h.z(0.53);
  console3d(root, g, 0, y, zb, { w: 1.9, body: C.dark, wind: true, cabin: B * 0.62 });
  seat(g, 0, y + 0.2, zb + 0.95, 1.0, C.cream);
  g.mat = 'super';
  g.torus([0, y, h.z(0.4)], B * 0.26, 0.14, C.white, 18, 8, 'z');
  g.mat = 'rubber';
  g.box(0, y + B * 0.28, h.z(0.4), 1.8, 0.1, 0.3, C.dark);
  // baş güverte minderleri
  g.mat = 'leather';
  g.cush(0, h.top(0.86) + 0.12, h.z(0.86), B * 0.42, 0.16, L * 0.08, C.cream, 0.05);
  swimPlatform(g, h, 1.6);
  root.add(g.build());
  navLights(root, B * 0.48, t + 1.2, h.z(0.74), { y: y + B * 0.42, z: h.z(0.4) }, { y: h.top(0) + 0.9, z: h.z(0.01) });
  return root;
}

