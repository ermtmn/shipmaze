import { angleDiff, bearing, dist, headingVec, wrap360 } from '../core/math';
import type { Vec2 } from '../data/types';

/**
 * COLREG (1972 Denizde Çatışmayı Önleme Kuralları) — eğitim amaçlı, sadeleştirilmiş kural motoru (şartname §11).
 * UYARI: Bu yorumlar oyun içindir; yayın öncesi uzman (kaptan/denizcilik eğitmeni) incelemesi gerekir.
 * Gerçek seyirde kullanılmaz.
 *
 * Kapsanan kurallar (iyi görüş, iki makineli gemi):
 *  - Kural 13 Yetişme: yetişen gemi yol verir (diğerinin kemerinin 22,5° gerisinden yaklaşan).
 *  - Kural 14 Baş başa: iki gemi de rotasını sancağa değiştirir.
 *  - Kural 15 Kesişme: diğerini sancağında gören yol verir (tercihen sancağa döner veya yavaşlar, önünden geçmez).
 *  - Kural 16 Yol veren gemi erken ve belirgin manevra yapar.
 *  - Kural 18 Sorumluluklar: makineli gemi yelkenliye yol verir (yetişme hâli hariç, Kural 13 önce gelir).
 *  - Kural 17 Rotasını koruyan gemi rota ve hızını korur; çatışma kaçınılmazsa kendisi de manevra yapar,
 *    ama mümkünse iskeleye dönmez.
 */

export interface Kin {
  pos: Vec2;
  headingDeg: number;
  /** ileri hız (m/s) */
  speed: number;
  length: number;
  /** Yelkenli (Kural 18). */
  sailing?: boolean;
}

export type Encounter = 'head_on' | 'crossing_give_way' | 'crossing_stand_on' | 'overtaking' | 'being_overtaken' | 'restricted_visibility' | 'sail_give_way' | 'sail_stand_on';

/** Kural 19: görüş bu mesafenin altındaysa ve gemiler birbirini göremiyorsa kısıtlı görüş kuralları geçerli. */
export const RESTRICTED_VIS_M = 800;

export const RULE_OF: Record<Encounter, number> = { head_on: 14, crossing_give_way: 15, crossing_stand_on: 17, overtaking: 13, being_overtaken: 17, restricted_visibility: 19, sail_give_way: 18, sail_stand_on: 18 };
/** Risk değerlendirme ufku (s). */
export const RISK_HORIZON = 150;

export function velocity(k: Kin): Vec2 {
  const f = headingVec(k.headingDeg);
  return { x: f.x * k.speed, y: f.y * k.speed };
}

/** En yakın geçiş zamanı (s) ve mesafesi (m). Geçmişte kalıyorsa tcpa < 0 ve dcpa = şimdiki mesafe. */
export function cpa(a: Kin, b: Kin): { tcpa: number; dcpa: number } {
  const rx = b.pos.x - a.pos.x, ry = b.pos.y - a.pos.y;
  const va = velocity(a), vb = velocity(b);
  const vx = vb.x - va.x, vy = vb.y - va.y;
  const v2 = vx * vx + vy * vy;
  if (v2 < 1e-6) return { tcpa: 0, dcpa: Math.hypot(rx, ry) };
  const tcpa = -(rx * vx + ry * vy) / v2;
  if (tcpa < 0) return { tcpa, dcpa: Math.hypot(rx, ry) };
  return { tcpa, dcpa: Math.hypot(rx + vx * tcpa, ry + vy * tcpa) };
}

/** Diğer geminin, kendi pruvama göre kerterizi (0 = tam pruva, 90 = sancak kemeri). */
export function relBearing(own: Kin, other: Kin): number {
  return wrap360(bearing(own.pos, other.pos) - own.headingDeg);
}

/** Güvenli geçiş mesafesi (m): gemi boyuyla ölçeklenir. */
export function safeDistance(a: Kin, b: Kin): number {
  return Math.max(a.length, b.length) * 1.5 + 40;
}

/** Kendi gemim açısından karşılaşma türü. */
export function classify(own: Kin, other: Kin): Encounter {
  const rbOther = relBearing(own, other);
  const rbOwn = relBearing(other, own);
  const reciprocal = Math.abs(angleDiff(own.headingDeg, wrap360(other.headingDeg + 180)));
  if (reciprocal <= 15 && (rbOther <= 12 || rbOther >= 348) && !own.sailing && !other.sailing) return 'head_on';
  if (rbOwn > 112.5 && rbOwn < 247.5 && own.speed > other.speed) return 'overtaking';
  if (rbOther > 112.5 && rbOther < 247.5 && other.speed > own.speed) return 'being_overtaken';
  // Kural 18: makineli gemi ile yelkenli arasında (yetişme dışında) makineli yol verir
  if (other.sailing && !own.sailing) return 'sail_give_way';
  if (own.sailing && !other.sailing) return 'sail_stand_on';
  if (rbOther > 0 && rbOther <= 112.5) return 'crossing_give_way';
  return 'crossing_stand_on';
}

export interface Risk {
  risk: boolean;
  tcpa: number;
  dcpa: number;
  safe: number;
}

export function assessRisk(own: Kin, other: Kin): Risk {
  const { tcpa, dcpa } = cpa(own, other);
  const safe = safeDistance(own, other);
  const d = dist(own.pos, other.pos);
  // ufku hızla ölçekle: yavaş gemide de zamanında uyarı
  const va = velocity(own), vb = velocity(other);
  const closing = Math.hypot(vb.x - va.x, vb.y - va.y);
  const risk = tcpa > 0 && tcpa < RISK_HORIZON && dcpa < safe && d < Math.max(safe * 8, closing * 75);
  return { risk, tcpa, dcpa, safe };
}

/** NPC'nin yol verme yükümlülüğü var mı? (kendisi açısından) */
export function mustGiveWay(e: Encounter): boolean {
  return e === 'head_on' || e === 'crossing_give_way' || e === 'overtaking' || e === 'sail_give_way';
}

// ------------------------------------------------------------------
// Oyuncunun davranışını değerlendiren hakem (açıklanabilir puan için)
// ------------------------------------------------------------------

export type Outcome = 'compliant' | 'partial' | 'violation';

export interface EncounterRecord {
  npcId: string;
  type: Encounter;
  rule: number;
  startT: number;
  h0: number;
  u0: number;
  minDist: number;
  safe: number;
  maxStbdTurn: number;
  maxPortTurn: number;
  minSpeedRatio: number;
  collided: boolean;
  closed: boolean;
  /** İlk belirgin manevranın (≥12° dönüş ya da ≤%60 hız) yapıldığı andaki mesafe (m); Kural 8/16/17 zamanlama değerlendirmesi. */
  firstActionDist?: number;
  /** İlk manevra yapıldığında serbestti (17(b) ya da kıyı zorunluluğu). */
  actedFreely?: boolean;
  outcome?: Outcome;
  /** Karşılaşma sırasında eski rota kıyıya/sığlığa çıkıyordu: dönmek zorunluydu (Kural 9, D-93). */
  forced: boolean;
  /** Sancakta manevra yeri yoktu (kıyı/sığlık): dönüş yerine yavaşlamak yeterlidir (Kural 8, D-93). */
  noStbdRoom: boolean;
  /** Şu an sancakta yer yok (kaptan önerisi buna göre değişir). */
  tight: boolean;
  tightAt: number;
  /** Yol vermesi gereken gemi vermiyor ve çatışma çok yakın: Kural 17(b) ile manevra serbest. */
  mayAct: boolean;
  /** i18n anahtarı: beklenen ve gerçekleşen davranış açıklaması */
  reasonKey?: string;
  lastRiskT: number;
}

export interface JudgeLog {
  (type: 'colreg_warning' | 'colreg_violation', details: Record<string, unknown>): void;
}

/** Verilen yönde (°) `range` metre içinde kıyı, sığlık ya da engel var mı? */
export type SeaRoom = (headingDeg: number, range: number) => boolean;

/** Kıyı yoklama aralığı (s) ve menzili: hızla ölçekli, en az 120 m. */
const ROOM_EVERY = 0.5;
const TIGHT_HOLD = 8;
const roomRange = (speed: number, sec: number) => Math.min(400, Math.max(120, speed * sec));

export const OUTCOME_SCORE: Record<Outcome, number> = { compliant: 1, partial: 0.6, violation: 0 };

export class ColregJudge {
  records: EncounterRecord[] = [];
  private active = new Map<string, EncounterRecord>();
  /** Kapanan karşılaşmadan sonra aynı gemiyle yeni karşılaşma için bekleme (s) — eşik çevresinde gidip gelmeyi önler. */
  private closedAt = new Map<string, number>();
  static readonly REOPEN_COOLDOWN = 25;
  private nextRoomAt = 0;

  /** Şu an risk altındaki karşılaşmalar (asistan uyarısı için). */
  get current(): EncounterRecord[] {
    return [...this.active.values()];
  }

  markCollision(npcId: string): void {
    const r = this.active.get(npcId) ?? this.records.find((x) => x.npcId === npcId && !x.closed);
    if (r) r.collided = true;
  }

  /**
   * @param visibility görüş mesafesi (m); RESTRICTED_VIS_M altında ve hedef görüş dışındaysa Kural 19.
   * @param blocked verilen yönün kıyıya/sığa çıkıp çıkmadığı; yoksa açık deniz varsayılır.
   */
  update(t: number, player: Kin, npcs: { id: string; kin: Kin }[], log: JudgeLog, visibility = Infinity, blocked?: SeaRoom): void {
    const probe = !!blocked && t >= this.nextRoomAt;
    if (probe) this.nextRoomAt = t + ROOM_EVERY;
    for (const n of npcs) {
      const risk = assessRisk(player, n.kin);
      let rec = this.active.get(n.id);
      if (!rec && risk.risk && t - (this.closedAt.get(n.id) ?? -Infinity) > ColregJudge.REOPEN_COOLDOWN) {
        // Kural 19: gemiler birbirini görmüyorsa (kısıtlı görüş) 13-17 değil 19 uygulanır; yetişilen gemi istisnası
        const unseen = visibility < RESTRICTED_VIS_M && dist(player.pos, n.kin.pos) > visibility;
        const seen = classify(player, n.kin);
        const type: Encounter = unseen && seen !== 'being_overtaken' ? 'restricted_visibility' : seen;
        rec = {
          npcId: n.id, type, rule: RULE_OF[type], startT: t, h0: player.headingDeg, u0: Math.max(0.3, player.speed),
          minDist: dist(player.pos, n.kin.pos), safe: risk.safe, maxStbdTurn: 0, maxPortTurn: 0, minSpeedRatio: 1, collided: false, closed: false, lastRiskT: t,
          forced: false, noStbdRoom: false, tight: false, tightAt: -Infinity, mayAct: false,
        };
        if (blocked) this.probeRoom(rec, player, blocked, t);
        this.active.set(n.id, rec);
        this.records.push(rec);
        log('colreg_warning', { npcId: n.id, encounter: type, rule: rec.rule, tcpa: +risk.tcpa.toFixed(1), dcpa: +risk.dcpa.toFixed(1) });
      }
      if (!rec) continue;
      if (risk.risk) rec.lastRiskT = t;
      if (probe) this.probeRoom(rec, player, blocked!, t);
      // karşı gemiye yol vermesi için birkaç saniye tanınır; hâlâ üstümüze geliyorsa kaçınmak serbest (17(a)(ii), 17(b))
      if (risk.risk && t - rec.startT > 4 && risk.dcpa < risk.safe * 0.45 && risk.tcpa < 20) rec.mayAct = true;
      const d = dist(player.pos, n.kin.pos);
      rec.minDist = Math.min(rec.minDist, d);
      const turn = angleDiff(rec.h0, player.headingDeg);
      rec.maxStbdTurn = Math.max(rec.maxStbdTurn, turn);
      rec.maxPortTurn = Math.min(rec.maxPortTurn, turn);
      rec.minSpeedRatio = Math.min(rec.minSpeedRatio, player.speed / rec.u0);
      if (rec.firstActionDist === undefined && (Math.abs(turn) >= 12 || rec.minSpeedRatio <= 0.6)) {
        rec.firstActionDist = d;
        rec.actedFreely = rec.mayAct || rec.forced;
      }
      // karşılaşma bitti mi: yaklaşma sona erdi ve risk 8 s'dir yok
      const { tcpa } = cpa(player, n.kin);
      if ((tcpa < 0 && t - rec.lastRiskT > 8) || t - rec.lastRiskT > 25) this.close(rec, log, t);
    }
  }

  private probeRoom(r: EncounterRecord, p: Kin, blocked: SeaRoom, t: number): void {
    // dönüş için gereken yol ~6 s'lik mesafe; karar en az TIGHT_HOLD s kalır ki kaptan iki öneri arasında gidip gelmesin
    if (blocked(wrap360(p.headingDeg + 30), Math.min(300, Math.max(60, p.speed * 6)))) {
      r.tight = r.noStbdRoom = true;
      r.tightAt = t;
    } else if (t - r.tightAt > TIGHT_HOLD) r.tight = false;
    if (!r.forced && blocked(r.h0, roomRange(p.speed, 12))) r.forced = true;
  }

  /** Bölüm bitince açık karşılaşmaları kapat. */
  finish(log: JudgeLog): void {
    for (const r of [...this.active.values()]) this.close(r, log, Infinity);
  }

  private close(r: EncounterRecord, log: JudgeLog, t: number): void {
    if (r.closed) return;
    r.closed = true;
    this.active.delete(r.npcId);
    this.closedAt.set(r.npcId, t);
    const nearMiss = r.minDist < r.safe * 0.4;
    const stbd = r.maxStbdTurn >= 12;
    const port = r.maxPortTurn <= -12;
    const slowed = r.minSpeedRatio <= 0.6;
    // Kural 8/16: yol veren gemi erken ve belirgin manevra yapar; çok yakına gelince yapılan manevra geç sayılır
    const late = r.firstActionDist !== undefined && r.firstActionDist < r.safe * 0.8;
    let outcome: Outcome = 'compliant';
    let reasonKey = `colreg.ok.${r.type}`;
    if (r.collided) {
      outcome = 'violation';
      reasonKey = 'colreg.bad.collision';
    } else if (r.type === 'head_on') {
      if (r.forced && !nearMiss && (port || stbd)) reasonKey = 'colreg.ok.channel'; // kanal dönemeci: kıyıyı izlemek zorunlu
      else if (r.noStbdRoom && !port && slowed && !nearMiss) reasonKey = 'colreg.ok.slowed_no_room';
      else if (port && !stbd) { outcome = 'violation'; reasonKey = 'colreg.bad.head_on_port'; }
      else if (!stbd) { outcome = nearMiss ? 'violation' : 'partial'; reasonKey = 'colreg.bad.head_on_no_action'; }
      else if (late) { outcome = 'partial'; reasonKey = 'colreg.bad.late_action'; }
    } else if (r.type === 'crossing_give_way') {
      if (!stbd && !slowed) { outcome = nearMiss ? 'violation' : 'partial'; reasonKey = 'colreg.bad.give_way_no_action'; }
      else if (port && !slowed && !r.forced) { outcome = 'partial'; reasonKey = 'colreg.bad.give_way_port'; }
      else if (late) { outcome = 'partial'; reasonKey = 'colreg.bad.late_action'; }
    } else if (r.type === 'sail_give_way') {
      // Kural 18 + 16: yelkenliye yol ver — erken ve belirgin dönüş (iki yöne de) ya da yavaşlama
      if (!stbd && !port && !slowed) { outcome = nearMiss ? 'violation' : 'partial'; reasonKey = 'colreg.bad.sail_no_action'; }
      else if (late) { outcome = 'partial'; reasonKey = 'colreg.bad.late_action'; }
    } else if (r.type === 'crossing_stand_on' || r.type === 'being_overtaken' || r.type === 'sail_stand_on') {
      // Kural 17(c): kesişmede iskeledeki gemi için iskeleye dönülmez. 17(a)(ii)/(b): yol hakkı olan gemi ancak
      // yakın durumda (yol veren harekete geçmeyince) manevra yapabilir → uzaktan erken manevra kısmi.
      const earlyAction = r.firstActionDist !== undefined && r.firstActionDist > r.safe * 1.3 && !r.actedFreely;
      if (r.forced && !nearMiss && (port || stbd)) reasonKey = 'colreg.ok.channel';
      else if (port && r.maxPortTurn <= -20 && r.type === 'crossing_stand_on') { outcome = 'violation'; reasonKey = 'colreg.bad.stand_on_port'; }
      else if ((stbd || slowed || port) && earlyAction && !nearMiss) { outcome = 'partial'; reasonKey = 'colreg.bad.stand_on_early'; }
    } else if (r.type === 'restricted_visibility') {
      // Kural 19(d)(e): baş tarafındaki gemi için iskeleye dönüşten kaçın; emniyetli hıza in, gerekirse dur
      if (port && r.maxPortTurn <= -15 && !r.forced) { outcome = 'violation'; reasonKey = 'colreg.bad.restricted_port'; }
      else if (!slowed) { outcome = nearMiss ? 'violation' : 'partial'; reasonKey = 'colreg.bad.restricted_speed'; }
    } else if (r.type === 'overtaking') {
      if (nearMiss) { outcome = 'violation'; reasonKey = 'colreg.bad.overtake_close'; }
    }
    r.outcome = outcome;
    r.reasonKey = reasonKey;
    if (outcome === 'violation') log('colreg_violation', { npcId: r.npcId, encounter: r.type, rule: r.rule, reason: reasonKey, minDist: +r.minDist.toFixed(1), stbdTurn: +r.maxStbdTurn.toFixed(0), portTurn: +r.maxPortTurn.toFixed(0) });
  }

  /** 0..1 COLREG uyum oranı (karşılaşma yoksa 1). */
  ratio(): number {
    const closed = this.records.filter((r) => r.outcome);
    if (!closed.length) return 1;
    return closed.reduce((a, r) => a + OUTCOME_SCORE[r.outcome!], 0) / closed.length;
  }
}
