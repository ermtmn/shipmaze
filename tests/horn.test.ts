import { describe, expect, it } from 'vitest';
import { decodeBlasts, signalMatches } from '../src/ui/horn';

describe('Düdük işaretleri — COLREG Kural 34 (D-55)', () => {
  it('kısa düdük sayısı işarete çevrilir', () => {
    expect(decodeBlasts([0.6])).toBe('one');
    expect(decodeBlasts([0.5, 0.4])).toBe('two');
    expect(decodeBlasts([0.5, 0.4, 0.7])).toBe('three');
    expect(decodeBlasts([0.3, 0.3, 0.3, 0.3, 0.3])).toBe('danger');
    expect(decodeBlasts([2.2])).toBe('long');
    expect(decodeBlasts([0.4, 2.0])).toBe('unknown');
    expect(decodeBlasts([0.3, 0.3, 0.3, 0.3])).toBe('unknown');
  });
  it('manevra uyumu: 1 sancak, 2 iskele, 3 tornistan', () => {
    expect(signalMatches('one', 15, 'half')).toBe(true);
    expect(signalMatches('one', -15, 'half')).toBe(false);
    expect(signalMatches('two', -12, 'half')).toBe(true);
    expect(signalMatches('three', 0, 'astern_slow')).toBe(true);
    expect(signalMatches('three', 0, 'half')).toBe(false);
    expect(signalMatches('long', 0, 'half')).toBeNull();
  });
});
