/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// base './' → derlenen dosyalar GitHub Pages alt yolunda (/shipmaze/) da çalışır.
export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: true },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
