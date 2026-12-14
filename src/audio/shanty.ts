/**
 * Menü müziği: geleneksel denizci şarkısı "Drunken Sailor" (anonim, 19. yy, kamu malı) ezgisinin
 * WebAudio ile üretilmiş akordeon + bas + ayak vuruşu düzenlemesi. Kayıt/örnek dosyası kullanılmaz.
 */
const N: Record<string, number> = { C3: 130.81, D3: 146.83, G2: 98.0, A2: 110.0, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88, C5: 523.25, D5: 587.33 };
type Ev = [string, number];
const A1: Ev[] = [['A4', 0.5], ['A4', 0.25], ['A4', 0.25], ['A4', 0.5], ['A4', 0.25], ['A4', 0.25], ['A4', 0.5], ['D4', 0.5], ['F4', 0.5], ['A4', 0.5]];
const G1: Ev[] = [['G4', 0.5], ['G4', 0.25], ['G4', 0.25], ['G4', 0.5], ['G4', 0.25], ['G4', 0.25], ['G4', 0.5], ['C4', 0.5], ['E4', 0.5], ['G4', 0.5]];
const END: Ev[] = [['A4', 0.5], ['B4', 0.5], ['C5', 0.5], ['A4', 0.5], ['G4', 0.5], ['E4', 0.5], ['D4', 1]];
const A2c: Ev[] = [['A4', 1], ['A4', 0.5], ['A4', 0.5], ['A4', 0.5], ['D4', 0.5], ['F4', 0.5], ['A4', 0.5]];
const G2c: Ev[] = [['G4', 1], ['G4', 0.5], ['G4', 0.5], ['G4', 0.5], ['C4', 0.5], ['E4', 0.5], ['G4', 0.5]];
/** Ezgi ve her 4 vuruşluk ölçünün akoru (Dm / C). */
const MELODY: Ev[] = [...A1, ...G1, ...A1, ...END, ...A2c, ...G2c, ...A2c, ...END];
const CHORDS: ('Dm' | 'C')[] = ['Dm', 'C', 'Dm', 'Dm', 'Dm', 'C', 'Dm', 'Dm'];
const BASS: Record<'Dm' | 'C', [string, string]> = { Dm: ['D3', 'A2'], C: ['C3', 'G2'] };
const BEAT = 0.3;

export class ShantyPlayer {
  private timer = 0;
  private next = 0;
  private idx = 0;
  private beat = 0;
  private out: GainNode | null = null;
  private noise: AudioBuffer;

  constructor(private ctx: AudioContext, private dest: AudioNode) {
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  }

  start(): void {
    if (this.timer) return;
    const now = this.ctx.currentTime;
    // her başlatmada yeni çıkış: önceki sönümleme (stop) zamanlaması yeni çalmayı susturamaz (Safari)
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(0.5, now + 0.8);
    out.connect(this.dest);
    this.out = out;
    this.next = now + 0.25;
    this.idx = 0;
    this.beat = 0;
    // uzun ileri planlama: ana iş parçacığı meşgulken (harita çizimi) notalar kesilmesin
    this.timer = window.setInterval(() => this.schedule(), 200);
    this.schedule();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = 0;
    const out = this.out;
    this.out = null;
    if (out) {
      const now = this.ctx.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(out.gain.value, now);
      out.gain.linearRampToValueAtTime(0, now + 0.6);
      setTimeout(() => out.disconnect(), 3000);
    }
  }

  get playing(): boolean {
    return this.timer !== 0;
  }

  private schedule(): void {
    if (!this.out) return;
    const now = this.ctx.currentTime;
    // bağlam bir süre durduysa (arka plan, kesinti) geride kalan notaları toplu çalma; buradan devam et
    if (this.next < now - 0.1) this.next = now + 0.05;
    const ahead = now + 1.2;
    while (this.next < ahead) {
      const [note, dur] = MELODY[this.idx]!;
      this.accordion(N[note]!, this.next, dur * BEAT);
      // vuruşlar ve bas, her tam vuruşta
      const startBeat = this.beat;
      const endBeat = this.beat + dur;
      for (let b = Math.ceil(startBeat - 1e-6); b < endBeat - 1e-6; b++) {
        const t = this.next + (b - startBeat) * BEAT;
        const chord = CHORDS[Math.floor(b / 4) % CHORDS.length]!;
        this.bass(N[BASS[chord][b % 2 === 0 ? 0 : 1]]!, t);
        if (b % 2 === 0) this.stomp(t);
        else this.clap(t);
      }
      this.beat = endBeat % 32;
      this.next += dur * BEAT;
      this.idx = (this.idx + 1) % MELODY.length;
    }
  }

  private accordion(f: number, t: number, d: number): void {
    const c = this.ctx;
    const g = c.createGain();
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.02);
    g.gain.setValueAtTime(0.09, t + d * 0.75);
    g.gain.linearRampToValueAtTime(0, t + d * 0.98);
    lp.connect(g).connect(this.out!);
    for (const det of [-6, 5, 1200]) {
      const o = c.createOscillator();
      o.type = det === 1200 ? 'square' : 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      const og = c.createGain();
      og.gain.value = det === 1200 ? 0.25 : 0.5;
      o.connect(og).connect(lp);
      o.start(t);
      o.stop(t + d);
    }
  }

  private bass(f: number, t: number): void {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = c.createGain();
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + BEAT * 0.9);
    o.connect(g).connect(this.out!);
    o.start(t);
    o.stop(t + BEAT);
  }

  private stomp(t: number): void {
    const c = this.ctx;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    const g = c.createGain();
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(g).connect(this.out!);
    o.start(t);
    o.stop(t + 0.16);
  }

  private clap(t: number): void {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    const g = c.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    s.connect(bp).connect(g).connect(this.out!);
    s.start(t);
    s.stop(t + 0.13);
  }
}
