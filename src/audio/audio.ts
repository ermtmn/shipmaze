import { MenuMusic } from './menuMusic';
/**
 * Ses (şartname §16): motor (gemiye göre perde), dalga ortamı, telgraf zili, çarpma, su alma alarmı,
 * sakin/tehlike/başarı dinamik müziği. Ayrı düzeyler: müzik, efekt, ortam, asistan.
 * Motor sesi CC0 kayıtlardan (public/audio, D-81); diğerleri WebAudio ile üretilir.
 * Ses kapalıyken kritik uyarıların görsel karşılığı HUD'dadır (T14).
 */

export interface Volumes {
  music: number;
  sfx: number;
  ambient: number;
  assistant: number;
}

type EngineKind = 'outboard' | 'diesel';
/** Döngü dosyalarında baştaki/sondaki kenar payı (çözücü gecikmesi için, scripts ile aynı). */
const LOOP_MARGIN = 0.15;
const ENGINE_LOOPS: Record<`${EngineKind}_${'idle' | 'run'}`, number> = { outboard_idle: 5, outboard_run: 6, diesel_idle: 5, diesel_run: 6 };

export class GameAudio {
  private shanty: MenuMusic | null = null;
  private menuWanted = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: Record<keyof Volumes, GainNode> | null = null;
  private engineOsc: OscillatorNode[] = [];
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineIdleGain: GainNode | null = null;
  private engineRunGain: GainNode | null = null;
  private engineSrc: AudioBufferSourceNode[] = [];
  private engineKind: EngineKind = 'outboard';
  private engineRate = 1;
  private engineBuf: Partial<Record<`${EngineKind}_${'idle' | 'run'}`, AudioBuffer>> = {};
  private engineLoading = false;
  /** D-88: bölüm bitince motor kapanır (sonuç ekranında rölanti sesi kalmasın). */
  private engineOff = false;
  private waves: GainNode | null = null;
  private rain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private dangerGain: GainNode | null = null;
  private alarmUntil = 0;
  private nextAlarm = 0;
  volumes: Volumes;

  constructor(volumes: Volumes) {
    this.volumes = { ...volumes };
  }

  /** Bir kullanıcı dokunuşu içinden çağrılmalı (tarayıcı otomatik oynatma kuralı). */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.connect(c.destination);
    const mk = () => { const g = c.createGain(); g.connect(this.master!); return g; };
    this.bus = { music: mk(), sfx: mk(), ambient: mk(), assistant: mk() };
    this.applyVolumes();
    // iOS: uygulama arka plandan dönünce ses bağlamı "interrupted" kalabilir
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
    });
    if (this.menuWanted) this.startMenuMusic();
    void this.loadEngineLoops();
  }

  /** Menüde denizci şarkısı. Ses bağlamı henüz açılmadıysa ilk dokunuşta başlar. */
  startMenuMusic(): void {
    this.menuWanted = true;
    const c = this.ctx;
    if (!c || !this.bus) return;
    this.shanty ??= new MenuMusic(c, this.bus.music);
    // bağlam henüz çalışmıyorsa (ilk dokunuş, iOS kesintisi) hazır olunca başla: ilk notalar kesilmesin
    if (c.state !== 'running') {
      void c.resume().then(() => { if (this.menuWanted) this.shanty?.start(); }, () => undefined);
      return;
    }
    this.shanty.start();
  }

  stopMenuMusic(): void {
    this.menuWanted = false;
    this.shanty?.stop();
  }

  setVolumes(v: Volumes): void {
    this.volumes = { ...v };
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.bus || !this.ctx) return;
    for (const k of Object.keys(this.bus) as (keyof Volumes)[]) this.bus[k].gain.setTargetAtTime(this.volumes[k], this.ctx.currentTime, 0.05);
  }

  private noiseBuffer(sec: number): AudioBuffer {
    const c = this.ctx!;
    const b = c.createBuffer(1, Math.round(c.sampleRate * sec), c.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // kahverengi gürültü
      d[i] = last * 3.5;
    }
    return b;
  }

  /** Motor döngülerini bir kez indirir ve çözer; bölüm zaten başladıysa hemen bağlar. */
  private async loadEngineLoops(): Promise<void> {
    const c = this.ctx;
    if (!c || this.engineLoading) return;
    this.engineLoading = true;
    const base = import.meta.env.BASE_URL;
    await Promise.all((Object.keys(ENGINE_LOOPS) as (keyof typeof ENGINE_LOOPS)[]).map(async (k) => {
      try {
        const r = await fetch(`${base}audio/${k}.mp3`);
        const ab = await r.arrayBuffer();
        this.engineBuf[k] = await new Promise<AudioBuffer>((ok, bad) => c.decodeAudioData(ab, ok, bad));
      } catch {
        /* ses dosyası yoksa motor sessiz kalır */
      }
    }));
    this.attachEngineLoops();
  }

  /** Bölümün motor döngülerini başlatır (dosyalar hazır ve henüz başlamamışsa). */
  private attachEngineLoops(): void {
    const c = this.ctx;
    if (!c || !this.engineIdleGain || !this.engineRunGain || this.engineSrc.length) return;
    const idle = this.engineBuf[`${this.engineKind}_idle`];
    const run = this.engineBuf[`${this.engineKind}_run`];
    if (!idle || !run) return;
    for (const [buf, len, out] of [[idle, ENGINE_LOOPS[`${this.engineKind}_idle`], this.engineIdleGain], [run, ENGINE_LOOPS[`${this.engineKind}_run`], this.engineRunGain]] as const) {
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = LOOP_MARGIN;
      src.loopEnd = LOOP_MARGIN + len;
      src.playbackRate.value = this.engineRate;
      src.connect(out);
      src.start(0, LOOP_MARGIN + Math.random() * len * 0.9);
      this.engineSrc.push(src);
    }
  }

  /** Bölüm başlarken: motor (gemi boyuna göre perde), dalga, yağmur ve müzik katmanları. */
  startLevel(shipLength: number): void {
    if (!this.ctx || !this.bus) return;
    this.stopLevel();
    this.engineOff = false;
    const c = this.ctx;
    // Motor (D-81): gerçek kayıtlardan (CC0, docs/varlik-lisanslari.md) kesintisiz döngüler. Rölanti ve seyir
    // döngüsü devire göre eşit güçle karışır; hız (playbackRate) devirle artar. Tekne boyuna göre:
    // < 17 m dıştan takma motor (küçük teknede daha tiz), ≥ 17 m dizel (büyük gemide daha kalın).
    const L = shipLength;
    this.engineKind = L < 17 ? 'outboard' : 'diesel';
    this.engineRate = L < 9 ? 1 : L < 17 ? 0.84 : L < 40 ? 1 : 0.86;
    this.engineFilter = c.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 1400;
    this.engineFilter.Q.value = 0.5;
    this.engineGain = c.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter.connect(this.engineGain).connect(this.bus.sfx);
    this.engineIdleGain = c.createGain();
    this.engineRunGain = c.createGain();
    this.engineRunGain.gain.value = 0;
    this.engineIdleGain.connect(this.engineFilter);
    this.engineRunGain.connect(this.engineFilter);
    this.attachEngineLoops();
    const loop = (gainNode: GainNode, freq: number, q: number) => {
      const src = c.createBufferSource();
      src.buffer = this.noiseBuffer(4);
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = q;
      src.connect(f).connect(gainNode);
      src.start();
    };
    this.waves = c.createGain();
    this.waves.gain.value = 0.35;
    this.waves.connect(this.bus.ambient);
    loop(this.waves, 500, 0.4);
    this.rain = c.createGain();
    this.rain.gain.value = 0;
    this.rain.connect(this.bus.ambient);
    loop(this.rain, 3500, 0.6);
    // Müzik: sakin pad (Re minör/Fa majör) + tehlike nabzı
    this.musicGain = c.createGain();
    this.musicGain.gain.value = 0.12;
    this.musicGain.connect(this.bus.music);
    for (const f of [146.8, 220, 261.6, 349.2]) {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const lfo = c.createOscillator();
      lfo.frequency.value = 0.05 + Math.random() * 0.05;
      const lg = c.createGain();
      lg.gain.value = 0.5;
      const g = c.createGain();
      g.gain.value = 0.5;
      lfo.connect(lg).connect(g.gain);
      o.connect(g).connect(this.musicGain);
      o.start();
      lfo.start();
      this.engineOsc.push(o, lfo);
    }
    this.dangerGain = c.createGain();
    this.dangerGain.gain.value = 0;
    this.dangerGain.connect(this.bus.music);
    const pulse = c.createOscillator();
    pulse.type = 'triangle';
    pulse.frequency.value = 73.4;
    const am = c.createOscillator();
    am.frequency.value = 2.2;
    const amg = c.createGain();
    amg.gain.value = 0.5;
    const pg = c.createGain();
    pg.gain.value = 0.5;
    am.connect(amg).connect(pg.gain);
    pulse.connect(pg).connect(this.dangerGain);
    pulse.start();
    am.start();
    this.engineOsc.push(pulse, am);
  }

  stopLevel(): void {
    for (const o of this.engineOsc) {
      try { o.stop(); } catch { /* zaten durmuş */ }
    }
    this.engineOsc = [];
    for (const n of this.engineSrc) {
      try { n.stop(); } catch { /* zaten durmuş */ }
    }
    this.engineSrc = [];
    this.engineIdleGain?.disconnect();
    this.engineRunGain?.disconnect();
    this.engineFilter?.disconnect();
    this.engineIdleGain = this.engineRunGain = this.engineFilter = null;
    for (const g of [this.engineGain, this.waves, this.rain, this.musicGain, this.dangerGain]) g?.disconnect();
    this.engineGain = this.waves = this.rain = this.musicGain = this.dangerGain = null;
  }

  /** Her karede: makine devri (0..1), hız oranı, risk (0..1), yağmur (0..1), dalga katsayısı, zaman. */
  /** Motoru yavaşça susturur (bölüm sonu); `on` ile yeniden çalışır (devam / ödüllü reklam). */
  setEngineOff(off: boolean): void {
    this.engineOff = off;
  }

  update(rpm: number, speedN: number, risk: number, rain: number, wave: number, t: number): void {
    if (!this.ctx || !this.engineGain || !this.engineFilter) return;
    const now = this.ctx.currentTime;
    // devir: rölantide tok, hafif gurultu; yol verdikçe seyir döngüsüne geçer, hızlanır ve açılır (D-81)
    const r = Math.max(0, Math.min(1, rpm));
    const th = (Math.PI / 2) * Math.min(1, r / 0.55);
    this.engineIdleGain?.gain.setTargetAtTime(Math.cos(th), now, 0.3);
    this.engineRunGain?.gain.setTargetAtTime(Math.sin(th), now, 0.3);
    const k = this.engineRate;
    if (this.engineSrc.length === 2) {
      this.engineSrc[0]!.playbackRate.setTargetAtTime(k * (0.9 + 0.45 * r), now, 0.4);
      this.engineSrc[1]!.playbackRate.setTargetAtTime(k * (0.74 + 0.42 * r), now, 0.4);
    }
    this.engineGain.gain.setTargetAtTime(this.engineOff ? 0 : 0.16 + 0.5 * r, now, this.engineOff ? 0.6 : 0.25);
    this.engineFilter.frequency.setTargetAtTime(1100 + 3200 * r + 400 * speedN, now, 0.25);
    this.waves?.gain.setTargetAtTime(0.25 + 0.25 * wave * 0.5 + 0.2 * speedN, now, 0.5);
    this.rain?.gain.setTargetAtTime(rain * 0.5, now, 0.8);
    this.musicGain?.gain.setTargetAtTime(0.12 * (1 - risk * 0.6), now, 1);
    this.dangerGain?.gain.setTargetAtTime(risk * 0.25, now, 0.6);
    if (t < this.alarmUntil && now >= this.nextAlarm) {
      this.nextAlarm = now + 0.9;
      this.beep(880, 0.18, 'assistant');
      setTimeout(() => this.beep(660, 0.18, 'assistant'), 220);
    }
  }

  /** Su alma alarmı t saniyesine kadar çalar. */
  alarm(untilT: number): void {
    this.alarmUntil = untilT;
  }

  private beep(freq: number, dur: number, bus: keyof Volumes): void {
    if (!this.ctx || !this.bus) return;
    const c = this.ctx, t0 = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'square';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.15, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.bus[bus]);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  private hornNodes: { stop: (t: number) => void } | null = null;

  /** Tekne düdüğü (D-55): basılı tutulduğu sürece çalar. İki ton (yaklaşık 220 ve 330 Hz), yumuşak giriş. */
  horn(on: boolean): void {
    if (!this.ctx || !this.bus) return;
    const c = this.ctx, t0 = c.currentTime;
    if (!on) { this.hornNodes?.stop(t0); this.hornNodes = null; return; }
    if (this.hornNodes) return;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.16, t0 + 0.06);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1500;
    lp.connect(g).connect(this.bus.sfx);
    const oscs = [220, 222.5, 330].map((f) => {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      const og = c.createGain();
      og.gain.value = f > 300 ? 0.5 : 0.45;
      o.connect(og).connect(lp);
      o.start(t0);
      return o;
    });
    this.hornNodes = {
      stop: (t) => {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.linearRampToValueAtTime(0, t + 0.12);
        for (const o of oscs) o.stop(t + 0.15);
      },
    };
  }

  /** Telgraf zili: iki vuruş (gerçek telgraf cevabı gibi). */
  bell(): void {
    if (!this.ctx || !this.bus) return;
    const c = this.ctx, t0 = c.currentTime;
    for (const delay of [0, 0.16]) {
      for (const [mult, gain] of [[1, 0.22], [2.76, 0.08], [5.4, 0.03]] as const) {
        const o = c.createOscillator(), g = c.createGain();
        o.frequency.value = 1480 * mult;
        g.gain.setValueAtTime(0, t0 + delay);
        g.gain.linearRampToValueAtTime(gain, t0 + delay + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + 0.9);
        o.connect(g).connect(this.bus.sfx);
        o.start(t0 + delay);
        o.stop(t0 + delay + 1);
      }
    }
  }

  /** Çarpma / karaya oturma gürültüsü; şiddet 0..1. */
  impact(strength: number): void {
    if (!this.ctx || !this.bus) return;
    const c = this.ctx, t0 = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer(0.8);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 300 + 600 * strength;
    const g = c.createGain();
    g.gain.setValueAtTime(0.9 * Math.min(1, 0.3 + strength), t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
    src.connect(f).connect(g).connect(this.bus.sfx);
    src.start(t0);
  }

  /** Başarı müziği: kısa yükselen arpej. */
  success(): void {
    if (!this.ctx || !this.bus) return;
    const c = this.ctx, t0 = c.currentTime;
    [293.7, 370, 440, 587.3].forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + i * 0.14);
      g.gain.exponentialRampToValueAtTime(0.2, t0 + i * 0.14 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.14 + 0.8);
      o.connect(g).connect(this.bus!.music);
      o.start(t0 + i * 0.14);
      o.stop(t0 + i * 0.14 + 0.9);
    });
  }
}
