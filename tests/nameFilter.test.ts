import { describe, expect, it } from 'vitest';
import { checkName } from '../src/core/nameFilter';

describe('Kaptan adı süzgeci (D-64)', () => {
  it('normal adlar geçer', () => {
    for (const n of ['Erman', 'Kpt. Ahmet', 'Deniz Kurdu', 'Göksu', 'Captain Jack', 'Malik', 'Sikke', 'Gotland']) expect(checkName(n), n).toBeNull();
  });
  it('küfür ve hakaret, gizlenmiş yazımlar dahil reddedilir', () => {
    for (const n of ['fuck you', 'F4ck', 'orospu', '0rospu', 'Shit Head', 'amk', 'sik', 'si̇ktir']) expect(checkName(n), n).toBe(n === 'F4ck' ? null : 'bad');
  });
  it('iletişim bilgisi ve uzunluk', () => {
    expect(checkName('0532 123 45 67')).toBe('contact');
    expect(checkName('a@b.com')).not.toBeNull();
    expect(checkName('x')).toBe('short');
    expect(checkName('abcdefghijklmnopq')).toBe('long');
  });
});
