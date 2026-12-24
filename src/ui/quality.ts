/**
 * Otomatik görüntü kalitesi (D-94). Telefon kare hızını tutturamıyorsa önce gölgeler, sonra çözünürlük kısılır.
 * Gölge haritası her karede yenilenir (D-105): seyrek yenilenince ilerleyen teknenin güvertesi yanıp sönüyordu.
 * Kısmak işe yaramıyorsa (ör. iOS Düşük Güç Modu kare hızını 30'da tutar) önceki kaliteye dönülür ve orada kalınır.
 * Oyun sonuçlarını etkilemez: fizik sabit adımla çalışır.
 */
export type GraphicsMode = 'auto' | 'high' | 'saver';

export interface QualityLevel {
  /** Ekran piksel oranı üst sınırı. */
  pixelRatio: number;
  shadowSize: number;
  /** Ağaç ve kayalar gölge düşürür mü (gölge geçişindeki üçgenlerin çoğu onlardır). */
  foliageShadow: boolean;
}

export const QUALITY: readonly QualityLevel[] = [
  { pixelRatio: 2, shadowSize: 2048, foliageShadow: true },
  { pixelRatio: 2, shadowSize: 1024, foliageShadow: false },
  { pixelRatio: 1.6, shadowSize: 1024, foliageShadow: false },
  { pixelRatio: 1.35, shadowSize: 1024, foliageShadow: false },
];
export const SAVER_LEVEL = 2;

/** Ölçüm penceresi (s), bölüm başındaki ısınma payı (s) ve kabul edilen en düşük kare hızı. */
const WINDOW = 2.5;
const WARMUP = 3;
export const MIN_FPS = 48;
/** Kısınca kare hızı en az bu oranda artmazsa kısmanın faydası yok demektir. */
const GAIN = 1.08;

export class QualityController {
  level = 0;
  private t = 0;
  private frames = 0;
  private warm = WARMUP;
  private bad = 0;
  private fpsBefore = 0;
  private locked = false;

  constructor(readonly mode: GraphicsMode = 'auto', startLevel = 0) {
    this.level = mode === 'saver' ? SAVER_LEVEL : mode === 'high' ? 0 : startLevel;
    this.locked = mode !== 'auto';
  }

  /** Bölüm başında ve duraklamadan dönünce: kurulum takılmaları ölçüme girmesin. */
  rest(sec = WARMUP): void {
    this.warm = sec;
    this.t = 0;
    this.frames = 0;
    this.bad = 0;
  }

  /** Her karede gerçek kare süresiyle (s). Seviye değiştiyse true. */
  frame(dt: number): boolean {
    if (this.locked) return false;
    if (this.warm > 0) { this.warm -= dt; return false; }
    if (dt > 0.5) { this.rest(1); return false; } // uygulama arka plandaydı
    this.t += dt;
    this.frames++;
    if (this.t < WINDOW) return false;
    const fps = this.frames / this.t;
    this.t = 0;
    this.frames = 0;
    if (this.fpsBefore > 0) {
      const gained = fps >= this.fpsBefore * GAIN;
      this.fpsBefore = 0;
      if (!gained) {
        this.level--;
        this.locked = true;
        return true;
      }
    }
    if (fps >= MIN_FPS) { this.bad = 0; return false; }
    if (++this.bad < 2 || this.level >= QUALITY.length - 1) return false;
    this.bad = 0;
    this.fpsBefore = fps;
    this.level++;
    this.warm = 0.6; // yeni boyut için tampon kurulumu
    return true;
  }
}

/** Oturum boyunca ulaşılan seviye: sonraki bölüm baştan takılmasın. */
let sessionLevel = 0;
export const rememberedLevel = (): number => sessionLevel;
export const rememberLevel = (n: number): void => { sessionLevel = n; };
