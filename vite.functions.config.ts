import { defineConfig } from 'vite';

/** Cloud Functions paketi: oyun kodu (src/) içeri gömülür; Firebase kütüphaneleri dışarıda kalır. */
export default defineConfig({
  publicDir: false,
  // her dağıtımda yeni sürüm: firebase-tools "değişiklik yok" deyip çağırma iznini (invoker) atlamasın
  define: { __FUNCTIONS_BUILD__: JSON.stringify(new Date().toISOString()) },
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
