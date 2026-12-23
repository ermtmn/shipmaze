import * as THREE from 'three';

/**
 * Tek WebGL çizici (D-75): her bölüm/yeniden denemede yeni WebGLRenderer açmak gölgelendiricileri baştan derletip
 * ~1 sn donduruyordu. Tek çizici + tek tuval: derlenmiş programlar önbellekte kalır, yeniden deneme anında başlar.
 */
let shared: { canvas: HTMLCanvasElement; renderer: THREE.WebGLRenderer } | null = null;

export function sharedRenderer(): { canvas: HTMLCanvasElement; renderer: THREE.WebGLRenderer } {
  if (shared) return shared;
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false; // sahne kendisi ister (D-94)
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  shared = { canvas, renderer };
  return shared;
}
