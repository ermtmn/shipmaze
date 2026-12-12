import { describe, expect, it } from 'vitest';
import { mailtoUrl, requestStoreReview, SUPPORT_EMAIL } from '../src/services/native';

describe('Geri bildirim ve puanlama', () => {
  it('e-posta bağlantısı destek adresine, Türkçe karakter ve satır sonları kodlanmış gider', () => {
    const u = mailtoUrl('[ShipMaze] Hata bildir · v0.7.0', 'Mesajın:\n\nKpt. Çağrı & Şule');
    expect(SUPPORT_EMAIL).toBe('support@azaleasan.com');
    expect(u.startsWith('mailto:support@azaleasan.com?subject=')).toBe(true);
    expect(decodeURIComponent(u.split('subject=')[1]!.split('&body=')[0]!)).toBe('[ShipMaze] Hata bildir · v0.7.0');
    expect(decodeURIComponent(u.split('&body=')[1]!)).toBe('Mesajın:\n\nKpt. Çağrı & Şule');
    expect(u).not.toMatch(/[\s&](?!body=)[^=]*$/u);
  });
  it('tarayıcıda mağaza puanlama penceresi yok (false döner, hata atmaz)', async () => {
    await expect(requestStoreReview()).resolves.toBe(false);
  });
});
