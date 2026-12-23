/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// base './' → derlenen dosyalar GitHub Pages alt yolunda (/shipmaze/) da çalışır.
export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: false },
  test: {
    include: ['tests/**/*.test.ts'],
    // fizik tabanlı bitirme testleri CI'da yavaş makinede uzun sürebilir
    testTimeout: 120_000,
    environment: 'node',
  },
});
