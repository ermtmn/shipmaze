import { describe, expect, it } from 'vitest';
import { ASSIST_MIN_SEC, HINT_SEC, MessageQueue } from '../src/ui/msgQueue';

describe('Kaptan mesaj kutusu sırası (D-29)', () => {
  it('aynı anda tek mesaj: kaptan mesajı varken ipucu bekler, sonra sırayla gelir', () => {
    const q = new MessageQueue();
    expect(q.tick(0, 'kural17')).toEqual({ kind: 'assist', html: 'kural17' });
    q.push('hint.a');
    expect(q.tick(1, 'kural17')?.kind).toBe('assist');
    expect(q.tick(ASSIST_MIN_SEC, 'kural17')).toEqual({ kind: 'hint', key: 'hint.a' });
    expect(q.tick(ASSIST_MIN_SEC + HINT_SEC - 0.1, 'kural17')?.kind).toBe('hint');
    expect(q.tick(ASSIST_MIN_SEC + HINT_SEC, 'kural17')?.kind).toBe('assist');
  });
  it('kaptan sessizken ipuçları arka arkaya, her biri bir kez', () => {
    const q = new MessageQueue();
    q.push('a'); q.push('b'); q.push('a');
    expect(q.tick(0, null)).toEqual({ kind: 'hint', key: 'a' });
    expect(q.tick(HINT_SEC, null)).toEqual({ kind: 'hint', key: 'b' });
    expect(q.tick(HINT_SEC * 2, null)).toBeNull();
    expect(q.idle).toBe(true);
  });
  it('ipucu gösterilirken çıkan kaptan mesajı ipucu bitince gelir', () => {
    const q = new MessageQueue();
    q.push('a');
    expect(q.tick(0, null)?.kind).toBe('hint');
    expect(q.tick(2, 'x')?.kind).toBe('hint');
    expect(q.tick(HINT_SEC, 'x')).toEqual({ kind: 'assist', html: 'x' });
  });
});
