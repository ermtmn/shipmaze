import type { CapacitorConfig } from '@capacitor/cli';

/** Faz 3 (D-05): mevcut Vite/Three.js oyunu Capacitor ile iOS ve Android uygulaması olarak paketlenir. */
const config: CapacitorConfig = {
  appId: 'com.azaleasan.shipmaze',
  appName: "ShipMaze",
  webDir: 'dist',
  backgroundColor: '#0b2a3a',
  ios: {
    contentInset: 'never',
    // oyunun kendi dokunma/çift dokunuş hareketleri: kaydırma ve yakınlaştırmayı kapat
    scrollEnabled: false,
  },
  android: {
    backgroundColor: '#0b2a3a',
  },
  plugins: {
    StatusBar: { overlaysWebView: true, style: 'DARK' },
  },
};

export default config;
