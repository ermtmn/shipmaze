import { describe, expect, it } from 'vitest';
import { loadContent } from '../src/data/content';
import { careerLevel } from '../src/data/career';
import { dailyMission } from '../src/data/daily';
import { scoreMission } from '../src/rules/scoring';
import { checkReplayShape, judgeReplay, ReplayRecorder, runReplay } from '../src/replay/replay';
import { autopilotRun } from './helpers/autopilot';

/** D-64: istemcinin kaydı sunucuda aynı kodla oynatılınca birebir aynı sonucu vermeli. */
describe('Oyun kaydı ve yeniden oynatma (skor doğrulama)', () => {
  const content = loadContent();
  const catalog = Object.fromEntries(content.ships.map((s) => [s.id, s]));

  for (const n of [1, 4, 12]) {
    it(`kariyer ${n}: kayıt yeniden oynatılınca aynı puan ve süre`, () => {
      const lm = careerLevel(n, content);
      const ship = catalog[lm.level.shipIds[0]!]!;
      const rec = new ReplayRecorder({ kind: 'career', order: n }, ship.id, 'test');
      const m = autopilotRun(lm.level, lm.map, ship, { maxSec: 1200, catalog, recorder: rec });
      expect(m.status).toBe('success');
      const log = rec.log();
      expect(checkReplayShape(JSON.parse(JSON.stringify(log)))).toBeNull();
      const r = runReplay(log, lm, ship, catalog);
      expect(r.status).toBe('success');
      expect(r.time).toBe(m.time);
      const v = judgeReplay(r, scoreMission(m).total);
      expect(v.ok).toBe(true);
      expect(v.score!.total).toBe(scoreMission(m).total);
    }, 60000);
  }

  it('günlük görev aynı tarih ve sürümde aynı bölümü üretir', () => {
    const a = dailyMission('2026-12-15', '0.22.0', content.ships);
    const b = dailyMission('2026-12-15', '0.22.9', content.ships);
    expect(JSON.stringify(a.level)).toBe(JSON.stringify(b.level));
  });

  it('kurcalanmış kayıt reddedilir: puan uyuşmazlığı ve bitirilmemiş seyir', () => {
    const lm = careerLevel(1, content);
    const ship = catalog[lm.level.shipIds[0]!]!;
    const rec = new ReplayRecorder({ kind: 'career', order: 1 }, ship.id, 'test');
    const m = autopilotRun(lm.level, lm.map, ship, { maxSec: 1200, catalog, recorder: rec });
    const log = rec.log();
    expect(judgeReplay(runReplay(log, lm, ship, catalog), scoreMission(m).total + 30).reason).toBe('score_mismatch');
    const cut = { ...log, steps: Math.floor(log.steps / 2), seg: log.seg.filter((s) => s[0] < Math.floor(log.steps / 2)) };
    expect(judgeReplay(runReplay(cut, lm, ship, catalog), scoreMission(m).total).ok).toBe(false);
  });

  it('bozuk biçimli kayıtlar ayıklanır', () => {
    expect(checkReplayShape(null)).toBe('not_object');
    expect(checkReplayShape({ v: 1, ref: { kind: 'career', order: 0 } })).toBe('ref_order');
    const ok = { v: 1, ref: { kind: 'career', order: 1 }, shipId: 'x', gameVersion: '1', steps: 10, seg: [[0, 4, 0]], revives: [] };
    expect(checkReplayShape(ok)).toBeNull();
    expect(checkReplayShape({ ...ok, seg: [[0, 4, 0], [0, 5, 0]] })).toBe('seg_order');
    expect(checkReplayShape({ ...ok, seg: [[0, 4, 5000]] })).toBe('seg_range');
    expect(checkReplayShape({ ...ok, steps: 10_000_000 })).toBe('steps');
    expect(checkReplayShape({ ...ok, revives: [1, 2] })).toBe('revives');
  });
});
