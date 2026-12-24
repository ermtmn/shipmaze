import { expect, it } from 'vitest';
import { cleanError } from '../src/services/backend';

it('bağlantı testi hatası adres ve kimlik göstermez, nedeni korur (D-109)', () => {
  const s = cleanError({ code: 'x', message: 'The server responded with an error: - URL: https://a.b/v1/projects/1/apps/2:exchange?key=AIzaSyABCDEFGHIJKLMNOPQRSTUVWX - HTTP status code: 403 "App attestation failed." token eyJhbGciOiJSUzI1NiIsImtpZCI6IjEyMzQ1' });
  expect(s).toContain('403');
  expect(s).toContain('App attestation failed');
  expect(s).not.toMatch(/AIza|https|eyJ/);
});
