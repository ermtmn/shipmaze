/**
 * Menü müziği (D-49): sakin, özgün bir deniz teması — yavaş (66 vuruş/dk), Re majör çevresinde
 * Dmaj7 → Bm7 → Gmaj7 → Asus4/A akorları. Yumuşak yaylı zemin (pad), arp gibi çekilen tel sesi ve seyrek bir ezgi;
 * hafif yankı için geri beslemeli gecikme. Tümü WebAudio ile anlık üretilir, kayıt/örnek dosyası yok (Azaleasan'a ait).
 */
const BEAT = 60 / 66;
const BAR = 4 * BEAT;

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/** Her akor iki ölçü sürer. Notalar MIDI numarası. */
const CHORDS: { pad: number[]; arp: number[]; bass: number }[] = [
  { pad: [62, 66, 69, 73], arp: [62, 69, 73, 76, 78, 76, 73, 69], bass: 38 }, // Dmaj7
  { pad: [59, 62, 66, 69], arp: [59, 66, 69, 74, 73, 69, 66, 62], bass: 35 }, // Bm7
  { pad: [55, 59, 62, 66], arp: [55, 62, 66, 71, 69, 66, 62, 59], bass: 31 }, // Gmaj7
  { pad: [57, 62, 64, 69], arp: [57, 64, 69, 74, 73, 69, 64, 61], bass: 33 }, // Asus4 → A
];

/** Ezgi: [vuruş (akor döngüsü içinde, 0..32), MIDI, uzunluk (vuruş)]. İki döngüde bir çalınır, arada sadece eşlik. */
const MELODY: [number, number, number][] = [
  [0, 78, 3], [3, 76, 1], [4, 73, 4],
  [8, 74, 2], [10, 73, 1], [11, 71, 1], [12, 69, 4],
  [16, 71, 3], [19, 73, 1], [20, 74, 2], [22, 76, 2],
  [24, 73, 3], [27, 71, 1], [28, 69, 4],
];

export class MenuMusic {
  private timer = 0;
  private next = 0;
  /** Şimdiye kadar planlanan vuruş (döngü içinde değil, toplam). */
  private beat = 0;
  private out: GainNode | null = null;
  private wet: GainNode | null = null;

  constructor(private ctx: AudioContext, private dest: AudioNode) {}

  start(): void {
    if (this.timer) return;
    const c = this.ctx, now = c.currentTime;
    // her başlatmada yeni çıkış (önceki sönümleme yeni çalmayı susturamasın)
    const out = c.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(0.55, now + 2.5);
    out.connect(this.dest);
    // yankı: gecikme + geri besleme + yumuşatma
    const delay = c.createDelay(2);
    delay.delayTime.value = BEAT * 0.75;
    const fb = c.createGain();
    fb.gain.value = 0.32;
    const damp = c.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2400;
    const wet = c.createGain();
    wet.gain.value = 0.28;
    wet.connect(delay).connect(damp).connect(fb).connect(delay);
    damp.connect(out);
    this.out = out;
    this.wet = wet;
    this.next = now + 0.3;
    this.beat = 0;
    this.timer = window.setInterval(() => this.schedule(), 250);
    this.schedule();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = 0;
    const out = this.out;
    this.out = this.wet = null;
    if (out) {
      const now = this.ctx.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(out.gain.value, now);
      out.gain.linearRampToValueAtTime(0, now + 1.2);
      setTimeout(() => out.disconnect(), 4000);
    }
  }

  get playing(): boolean {
    return this.timer !== 0;
  }

  private schedule(): void {
    if (!this.out) return;
    const now = this.ctx.currentTime;
    if (this.next < now - 0.1) this.next = now + 0.05;
    const ahead = now + 1.5;
    while (this.next < ahead) {
      const b = this.beat, t = this.next;
      const cyc = b % 32, chordIdx = Math.floor(cyc / 8), ch = CHORDS[chordIdx]!;
      const round = Math.floor(b / 32);
      // akor başında: yaylı zemin ve bas (iki ölçü)
      if (cyc % 8 === 0) {
        for (const m of ch.pad) this.pad(hz(m), t, 2 * BAR);
        this.bass(hz(ch.bass), t, 2 * BAR);
      }
      // A akoruna geçiş: sus4'ten büyük üçlüye
      if (chordIdx === 3 && cyc % 8 === 4) this.pad(hz(61), t, BAR);
      // tel: her vuruşta iki nota (sekizlik), yumuşak
      const a = (cyc % 8) * 2;
      this.pluck(hz(ch.arp[a % 8]!), t, 0.07);
      this.pluck(hz(ch.arp[(a + 1) % 8]!), t + BEAT / 2, 0.05);
      // ezgi: tek döngülerde (ilk döngü yalnız eşlik), ikinci yarıda bir oktav pes
      if (round % 2 === 1) {
        for (const [at, m, len] of MELODY) if (at === cyc) this.lead(hz(m - (round % 4 === 3 ? 12 : 0)), t, len * BEAT);
      }
      this.beat++;
      this.next += BEAT;
    }
  }

  private pad(f: number, t: number, d: number): void {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.03, t + 1.6);
    g.gain.setValueAtTime(0.03, t + d - 0.8);
    g.gain.linearRampToValueAtTime(0, t + d + 1.2);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.connect(g).connect(this.out!);
    for (const det of [-5, 6]) {
      const o = c.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + d + 1.3);
    }
  }

  private bass(f: number, t: number, d: number): void {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.03, t + d * 0.6);
    g.gain.linearRampToValueAtTime(0, t + d);
    o.connect(g).connect(this.out!);
    o.start(t);
    o.stop(t + d + 0.05);
  }

  private pluck(f: number, t: number, v: number): void {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 1.6);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(700, t + 0.9);
    lp.connect(g);
    g.connect(this.out!);
    g.connect(this.wet!);
    for (const [type, mul, lv] of [['triangle', 1, 1], ['sine', 2, 0.3]] as const) {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = f * mul;
      const og = c.createGain();
      og.gain.value = lv;
      o.connect(og).connect(lp);
      o.start(t);
      o.stop(t + 1.7);
    }
  }

  private lead(f: number, t: number, d: number): void {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    // hafif titreşim (vibrato), notanın ortasından sonra
    const vib = c.createOscillator();
    vib.frequency.value = 4.8;
    const vg = c.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(f * 0.004, t + Math.min(0.8, d * 0.5));
    vib.connect(vg).connect(o.frequency);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.06, t + 0.18);
    g.gain.setValueAtTime(0.06, t + d * 0.7);
    g.gain.linearRampToValueAtTime(0, t + d + 0.4);
    o.connect(g);
    g.connect(this.out!);
    g.connect(this.wet!);
    o.start(t);
    vib.start(t);
    o.stop(t + d + 0.5);
    vib.stop(t + d + 0.5);
  }
}
