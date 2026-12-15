import { defineConfig } from 'vite';

/** Cloud Functions paketi: oyun kodu (src/) içeri gömülür; Firebase kütüphaneleri dışarıda kalır. */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'functions/src/index.ts',
    outDir: 'functions/lib',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: {
      external: [/^firebase-functions/, /^firebase-admin/],
      output: { format: 'es', entryFileNames: 'index.js' },
    },
  },
  ssr: { noExternal: true, external: ['firebase-functions', 'firebase-admin'] },
});
