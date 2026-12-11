import { describe, expect, it } from 'vitest';
import motorboat from '../src/data/ships/motorboat.json';
import level from '../src/data/levels/proto_001.json';
import { validateEvent, validateLevel, validateSave, validateShip } from '../src/data/validate';
import { createNewSave } from '../src/data/save/save';
import type { EventLogEntry } from '../src/data/types';

const clone = <T>(x: T): T => structuredClone(x);

describe('ShipConfig şeması', () => {
  it('örnek motorlu tekne geçerli', () => {
    const r = validateShip(motorboat);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it('eksik zorunlu alanı reddeder', () => {
    const bad = clone(motorboat) as Record<string, unknown>;
    delete bad.draft;
    expect(validateShip(bad).ok).toBe(false);
  });

  it('pay-to-win sınırı: yükseltme çarpanı 1.15 üstü reddedilir', () => {
    const bad = clone(motorboat);
    bad.upgrades[0]!.levels[0]!.multiplier = 1.5;
    expect(validateShip(bad).ok).toBe(false);
  });

  it('bilinmeyen alanı reddeder (yazım hatalarını yakalamak için)', () => {
    expect(validateShip({ ...clone(motorboat), maxSped: 5 }).ok).toBe(false);
  });

  it('full kademesi 1, stop kademesi 0 olmalı', () => {
    const bad = clone(motorboat);
    bad.movement.engineOrderRatios.full = 0.9;
    expect(validateShip(bad).ok).toBe(false);
  });
});

describe('LevelConfig şeması', () => {
  it('örnek seviye geçerli', () => {
    const r = validateLevel(level);
    expect(r.errors).toEqual([]);
  });

  it('bilinmeyen gemi türünü reddeder', () => {
    const bad = clone(level);
    bad.shipIds = ['submarine'];
    expect(validateLevel(bad).ok).toBe(false);
  });

  it('dock hedefi için yön toleransı zorunlu', () => {
    const bad = clone(level) as Record<string, unknown>;
    bad.goal = { type: 'dock', zone: { x: 0, y: 0, radius: 10 }, headingDeg: 90, maxSpeedOnArrival: 1 };
    expect(validateLevel(bad).ok).toBe(false);
  });

  it('heading 360 ve üstünü reddeder', () => {
    const bad = clone(level);
    bad.spawn.headingDeg = 360;
    expect(validateLevel(bad).ok).toBe(false);
  });
});

describe('SaveGame şeması', () => {
  it('yeni kayıt geçerli', () => {
    expect(validateSave(createNewSave('p1')).errors).toEqual([]);
  });

  it('negatif para reddedilir', () => {
    const s = createNewSave('p1');
    s.currencies.coins = -5;
    expect(validateSave(s).ok).toBe(false);
  });

  it('senkron olayının tarih formatı doğrulanır', () => {
    const s = createNewSave('p1');
    s.pendingSyncEvents.push({ eventId: 'evt-12345678', type: 'level_complete', createdAt: 'dün', gameVersion: '0.1.0', payload: {} });
    expect(validateSave(s).ok).toBe(false);
    s.pendingSyncEvents[0]!.createdAt = '2026-12-11T09:00:00Z';
    expect(validateSave(s).ok).toBe(true);
  });
});

describe('EventLog şeması', () => {
  const ev: EventLogEntry = {
    eventId: 'e1',
    sessionId: 's1',
    timestamp: 12.5,
    type: 'grounding',
    entityIds: ['player'],
    position: { x: 10, y: 20 },
    details: { depth: 0.4, draft: 0.7 },
  };

  it('geçerli olay', () => {
    expect(validateEvent(ev).errors).toEqual([]);
  });

  it('bilinmeyen olay türünü reddeder', () => {
    expect(validateEvent({ ...ev, type: 'explosion' }).ok).toBe(false);
  });
});
