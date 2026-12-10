import { FighterId } from '../types';
import type { FighterConfig } from '../types';

/**
 * Senior Procedural Web Audio DSP Sound Engine for Anime Arena Fighters.
 * Features:
 * - Master DynamicsCompressorNode + Master Gain bus (punchy anime broadcast glue, zero clipping)
 * - Cached White & Pink Noise AudioBuffers (zero per-hit garbage collection spikes)
 * - Soft-clip WaveShaperNode distortion curve for heavy DBZ / One Piece sub-bass gut punches
 * - Pitch/timbre micro-jitter (+/- 6%) so multi-hit combos never sound robotic
 * - Distinct signatures for Light/Heavy M1, Metallic Bisento Slashes, Parry Bell, Guard Break Shatter,
 *   Wall Splat, Kokusen (Black Flash), Gura-Gura Glass Crack, Awakening, and per-fighter Ultimates.
 */
export type ImpactMaterial = 'blunt' | 'slash' | 'drill' | 'elemental' | 'spin';
export type BgmMode = 'off' | 'menu' | 'battle' | 'awakening';
export type AnnouncerCue = 'round1' | 'round2' | 'final_round' | 'fight' | 'parry' | 'guard_break' | 'awakening' | 'ko';

const AUDIO_STORAGE_KEY = 'pelea_audio_v1';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private whiteNoiseBuf: AudioBuffer | null = null;
  private pinkNoiseBuf: AudioBuffer | null = null;
  private driveCurve: Float32Array<ArrayBuffer> | null = null;
  private sampleCache = new Map<string, AudioBuffer>();
  private activeSources = new Set<AudioScheduledSourceNode>();
  private bgmMode: BgmMode = 'off';
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private matchPaused = false;
  private lastAnnounceAt = 0;

  public muted = false;
  public musicVolume = 0.36;
  public sfxVolume = 0.85;
  public voiceVolume = 0.82;

  constructor() {
    this.loadVolumes();
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) {
          if (this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
        } else if (!this.matchPaused && !this.muted && this.bgmMode !== 'off' && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      });
    }
  }

  private loadVolumes() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIO_STORAGE_KEY) : null;
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<{ music: number; sfx: number; voice: number; muted: boolean }>;
      if (typeof parsed.music === 'number') this.musicVolume = Math.max(0, Math.min(1, parsed.music));
      if (typeof parsed.sfx === 'number') this.sfxVolume = Math.max(0, Math.min(1, parsed.sfx));
      if (typeof parsed.voice === 'number') this.voiceVolume = Math.max(0, Math.min(1, parsed.voice));
      if (typeof parsed.muted === 'boolean') this.muted = parsed.muted;
    } catch {
      // Ignore storage errors in sandboxed/headless environments
    }
  }

  private saveVolumes() {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify({
        music: this.musicVolume,
        sfx: this.sfxVolume,
        voice: this.voiceVolume,
        muted: this.muted,
      }));
    } catch {
      // Ignore storage errors
    }
  }

  public setVolumes(opts: { music?: number; sfx?: number; voice?: number; muted?: boolean }) {
    if (opts.music !== undefined) this.musicVolume = Math.max(0, Math.min(1, opts.music));
    if (opts.sfx !== undefined) this.sfxVolume = Math.max(0, Math.min(1, opts.sfx));
    if (opts.voice !== undefined) this.voiceVolume = Math.max(0, Math.min(1, opts.voice));
    if (opts.muted !== undefined) this.muted = opts.muted;
    if (this.musicGain) this.musicGain.gain.value = this.muted ? 0 : this.musicVolume;
    if (this.sfxGain) this.sfxGain.gain.value = this.muted ? 0 : this.sfxVolume;
    if (this.voiceGain) this.voiceGain.gain.value = this.muted ? 0 : this.voiceVolume;
    this.saveVolumes();
  }

  public async loadSample(key: string, url: string): Promise<boolean> {
    const ctx = this.ensure();
    if (!ctx || typeof fetch === 'undefined') return false;
    try {
      const res = await fetch(url);
      if (!res.ok) return false;
      const arr = await res.arrayBuffer();
      const buf = await ctx.decodeAudioData(arr);
      this.sampleCache.set(key, buf);
      return true;
    } catch {
      return false;
    }
  }

  private trackSource(source: AudioScheduledSourceNode, disconnect: () => void) {
    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      disconnect();
    };
  }

  public playSample(key: string, channel: 'music' | 'sfx' | 'voice' = 'sfx', volume = 0.85, rate = 1): boolean {
    const ctx = this.ensure();
    const buf = this.sampleCache.get(key);
    const dest = this.out(channel);
    if (!ctx || !buf || !dest) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(dest);
    this.trackSource(src, () => {
      src.disconnect();
      gain.disconnect();
    });
    src.start();
    return true;
  }

  private ensure(): AudioContext | null {
    if (this.matchPaused || this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master Broadcast Compressor + Limiter
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.16;

      const master = ctx.createGain();
      master.gain.value = 0.85;
      master.connect(comp);
      comp.connect(ctx.destination);
      this.masterGain = master;

      const music = ctx.createGain();
      music.gain.value = this.musicVolume;
      music.connect(master);
      this.musicGain = music;

      const sfx = ctx.createGain();
      sfx.gain.value = this.sfxVolume;
      sfx.connect(master);
      this.sfxGain = sfx;

      const voice = ctx.createGain();
      voice.gain.value = this.voiceVolume;
      voice.connect(master);
      this.voiceGain = voice;

      // Pre-allocate 1.5s White & Pink Noise buffers ONCE (zero runtime GC!)
      const len = Math.floor(ctx.sampleRate * 1.5);
      const wBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const pBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const wData = wBuf.getChannelData(0);
      const pData = pBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        wData[i] = white;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
      this.whiteNoiseBuf = wBuf;
      this.pinkNoiseBuf = pBuf;

      // Soft-clip saturation curve for anime sub-bass crunch
      const samples = 256;
      const curve = new Float32Array(new ArrayBuffer(samples * 4));
      for (let i = 0; i < samples; i++) {
        const x = (i * 2) / samples - 1;
        curve[i] = ((Math.PI + 14) * x) / (Math.PI + 14 * Math.abs(x));
      }
      this.driveCurve = curve;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private out(channel: 'music' | 'sfx' | 'voice' = 'sfx'): AudioNode | null {
    const ctx = this.ensure();
    if (!ctx) return null;
    if (channel === 'music') return this.musicGain ?? this.masterGain ?? ctx.destination;
    if (channel === 'voice') return this.voiceGain ?? this.masterGain ?? ctx.destination;
    return this.sfxGain ?? this.masterGain ?? ctx.destination;
  }

  private jitter(base: number, pct = 0.06): number {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  private playTone(opts: {
    freqStart: number;
    freqEnd: number;
    duration: number;
    type: OscillatorType;
    volume?: number;
    delay?: number;
    drive?: boolean;
    attack?: number;
    channel?: 'music' | 'sfx' | 'voice';
  }) {
    const ctx = this.ensure();
    const dest = this.out(opts.channel ?? 'sfx');
    if (!ctx || !dest) return;

    const start = ctx.currentTime + (opts.delay ?? 0);
    const dur = opts.duration;
    const vol = opts.volume ?? 0.16;
    const att = opts.attack ?? 0.003;

    const osc = ctx.createOscillator();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(18, opts.freqStart), start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, opts.freqEnd), start + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + att);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + dur);

    let shaper: WaveShaperNode | null = null;
    if (opts.drive && this.driveCurve) {
      shaper = ctx.createWaveShaper();
      shaper.curve = this.driveCurve;
      osc.connect(shaper);
      shaper.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(dest);
    this.trackSource(osc, () => {
      osc.disconnect();
      shaper?.disconnect();
      gain.disconnect();
    });
    osc.start(start);
    osc.stop(start + dur + 0.01);
  }

  private playFilteredNoise(opts: {
    duration: number;
    volume?: number;
    filterType?: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
    pink?: boolean;
    delay?: number;
    attack?: number;
    channel?: 'music' | 'sfx' | 'voice';
  }) {
    const ctx = this.ensure();
    const dest = this.out(opts.channel ?? 'sfx');
    if (!ctx || !dest) return;
    const buf = opts.pink ? this.pinkNoiseBuf : this.whiteNoiseBuf;
    if (!buf) return;

    const start = ctx.currentTime + (opts.delay ?? 0);
    const dur = Math.min(1.45, opts.duration);
    const vol = opts.volume ?? 0.15;
    const att = opts.attack ?? 0.002;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    // Random offset into cached noise buffer so every burst has unique texture!
    const maxOffset = Math.max(0, 1.48 - dur);
    const offset = Math.random() * maxOffset;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType ?? 'lowpass';
    filter.Q.value = opts.q ?? 1.2;
    filter.frequency.setValueAtTime(opts.freqStart, start);
    if (opts.freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, opts.freqEnd), start + dur);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + att);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    this.trackSource(src, () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    });
    src.start(start, offset, dur);
    src.stop(start + dur + 0.01);
  }

  /** Fast melee air whoosh / metallic polearm cleave BEFORE or ON swing! */
  public swing(heavy = false, metallic = false) {
    this.playFilteredNoise({
      duration: heavy ? 0.18 : 0.11,
      volume: heavy ? 0.16 : 0.1,
      filterType: 'bandpass',
      freqStart: this.jitter(heavy ? 1100 : 1750),
      freqEnd: heavy ? 280 : 520,
      q: 1.8,
      attack: 0.012,
    });
    if (metallic) {
      // Crisp Murakumogiri steel ring!
      this.playTone({
        freqStart: this.jitter(2450, 0.04),
        freqEnd: 1180,
        duration: heavy ? 0.16 : 0.1,
        type: 'sine',
        volume: 0.065,
      });
    }
  }

  /** Impacto diferenciado por arma/material (lâmina, broca, elemental, esfera metálica ou contundente) */
  public impact(material: ImpactMaterial, heavy = false, comboStep = 0) {
    const stepPitch = 1 + Math.min(4, Math.max(0, comboStep - 1)) * 0.045;
    if (this.playSample(`impact_${material}${heavy ? '_heavy' : ''}`, 'sfx', heavy ? 0.9 : 0.72, this.jitter(stepPitch, 0.04))) {
      // Ainda adiciona sub-grave orgânico por baixo do sample .ogg
      this.playTone({ freqStart: (heavy ? 135 : 190) * stepPitch, freqEnd: 34, duration: heavy ? 0.2 : 0.1, type: 'triangle', volume: heavy ? 0.24 : 0.14, drive: true });
      return;
    }
    if (material === 'slash') {
      // Corte afiado de lâmina/espada (Kusanagi, Bisento, Desmantelar)
      this.playFilteredNoise({
        duration: heavy ? 0.16 : 0.095,
        volume: heavy ? 0.24 : 0.16,
        filterType: 'bandpass',
        freqStart: this.jitter((heavy ? 3800 : 4600) * stepPitch),
        freqEnd: 1100,
        q: 2.2,
      });
      this.playTone({ freqStart: this.jitter(2950 * stepPitch, 0.04), freqEnd: 1320, duration: heavy ? 0.15 : 0.09, type: 'sawtooth', volume: heavy ? 0.13 : 0.085 });
      this.playTone({ freqStart: this.jitter(175 * stepPitch), freqEnd: 38, duration: heavy ? 0.22 : 0.11, type: 'triangle', volume: heavy ? 0.28 : 0.17, drive: true });
      return;
    }
    if (material === 'drill') {
      // Perfuração espiral de broca (Simon)
      this.playTone({ freqStart: this.jitter(210), freqEnd: heavy ? 680 : 490, duration: heavy ? 0.22 : 0.12, type: 'sawtooth', volume: heavy ? 0.22 : 0.15, drive: true });
      this.playTone({ freqStart: this.jitter(820), freqEnd: 310, duration: heavy ? 0.18 : 0.1, type: 'square', volume: 0.09 });
      this.playFilteredNoise({ duration: heavy ? 0.2 : 0.11, volume: 0.18, filterType: 'bandpass', freqStart: 1900, freqEnd: 750, q: 1.8 });
      return;
    }
    if (material === 'elemental') {
      // Energia amaldiçoada / raio / fogo (Gojo, Chidori, Katon)
      this.playFilteredNoise({ duration: heavy ? 0.19 : 0.11, volume: heavy ? 0.24 : 0.15, filterType: 'highpass', freqStart: this.jitter(2600), freqEnd: 950 });
      this.playTone({ freqStart: this.jitter(920), freqEnd: 180, duration: heavy ? 0.2 : 0.12, type: 'sawtooth', volume: heavy ? 0.18 : 0.12 });
      this.playTone({ freqStart: this.jitter(165), freqEnd: 32, duration: heavy ? 0.25 : 0.13, type: 'triangle', volume: heavy ? 0.3 : 0.19, drive: true });
      return;
    }
    if (material === 'spin') {
      // Esfera metálica giratória (Gyro Steel Ball)
      this.playTone({ freqStart: this.jitter(1240, 0.04), freqEnd: 980, duration: heavy ? 0.24 : 0.14, type: 'sine', volume: heavy ? 0.18 : 0.12 });
      this.playTone({ freqStart: this.jitter(2480, 0.04), freqEnd: 1860, duration: heavy ? 0.16 : 0.09, type: 'triangle', volume: 0.09 });
      this.playTone({ freqStart: this.jitter(210), freqEnd: 46, duration: heavy ? 0.2 : 0.11, type: 'triangle', volume: heavy ? 0.26 : 0.17, drive: true });
      return;
    }
    this.punch(heavy);
  }

  /** Layered Anime Melee Impact: Transient Snap + Saturated Sub-Bass Thud + Air Crunch! */
  public punch(heavy = false) {
    if (heavy) {
      // Heavy / Finisher / Brawler Gut-Punch (DBZ / Storm 4 style!)
      this.playTone({
        freqStart: this.jitter(155),
        freqEnd: 30,
        duration: 0.26,
        type: 'triangle',
        volume: 0.36,
        drive: true,
      });
      this.playTone({
        freqStart: this.jitter(520),
        freqEnd: 85,
        duration: 0.11,
        type: 'sawtooth',
        volume: 0.18,
      });
      this.playFilteredNoise({
        duration: 0.19,
        volume: 0.24,
        filterType: 'lowpass',
        freqStart: 2400,
        freqEnd: 320,
        pink: true,
      });
    } else {
      // Snappy Martial Arts Light Hit
      this.playTone({
        freqStart: this.jitter(240, 0.08),
        freqEnd: 52,
        duration: 0.11,
        type: 'triangle',
        volume: 0.22,
        drive: true,
      });
      this.playTone({
        freqStart: this.jitter(1450, 0.08),
        freqEnd: 320,
        duration: 0.045,
        type: 'sine',
        volume: 0.12,
      });
      this.playFilteredNoise({
        duration: 0.075,
        volume: 0.14,
        filterType: 'bandpass',
        freqStart: this.jitter(2100),
        freqEnd: 700,
        q: 1.4,
      });
    }
  }

  public launch() {
    this.punch(true);
    this.playTone({
      freqStart: 190,
      freqEnd: 860,
      duration: 0.26,
      type: 'sawtooth',
      volume: 0.15,
      attack: 0.01,
    });
    this.playFilteredNoise({
      duration: 0.22,
      volume: 0.16,
      filterType: 'bandpass',
      freqStart: 600,
      freqEnd: 2600,
      q: 1.6,
    });
  }

  public downslam() {
    this.playTone({
      freqStart: 220,
      freqEnd: 26,
      duration: 0.42,
      type: 'sawtooth',
      volume: 0.36,
      drive: true,
    });
    this.playFilteredNoise({
      duration: 0.36,
      volume: 0.28,
      filterType: 'lowpass',
      freqStart: 1600,
      freqEnd: 180,
      pink: true,
    });
  }

  public vanish() {
    // High-speed anime teleport snap ("SHUN!")
    this.playTone({ freqStart: 1650, freqEnd: 220, duration: 0.11, type: 'sine', volume: 0.2 });
    this.playTone({ freqStart: 420, freqEnd: 1850, duration: 0.09, type: 'triangle', volume: 0.12, delay: 0.03 });
    this.playFilteredNoise({
      duration: 0.11,
      volume: 0.16,
      filterType: 'highpass',
      freqStart: 2400,
      freqEnd: 900,
    });
  }

  public block() {
    // Energy shield absorb thud + metallic ping
    this.playTone({ freqStart: this.jitter(640), freqEnd: 290, duration: 0.085, type: 'triangle', volume: 0.16 });
    this.playTone({ freqStart: this.jitter(1280), freqEnd: 880, duration: 0.06, type: 'sine', volume: 0.09 });
  }

  /** Sekiro / Storm 4 Golden Harmonic Deflect Bell + Sub-Impact! */
  public combatInsight() {
    this.playTone({ freqStart: 490, freqEnd: 840, duration: 0.13, type: 'triangle', volume: 0.12 });
    this.playTone({ freqStart: 980, freqEnd: 1240, duration: 0.09, type: 'sine', volume: 0.10, delay: 0.06 });
  }

  public parry() {
    // Crisp sub-impact
    this.playTone({ freqStart: 180, freqEnd: 42, duration: 0.18, type: 'triangle', volume: 0.28, drive: true });
    // Shimmering metallic harmonic chord (1320Hz + 1980Hz + 2780Hz)
    this.playTone({ freqStart: 1320, freqEnd: 1290, duration: 0.38, type: 'sine', volume: 0.22 });
    this.playTone({ freqStart: 1980, freqEnd: 2010, duration: 0.34, type: 'triangle', volume: 0.15 });
    this.playTone({ freqStart: 2790, freqEnd: 2720, duration: 0.26, type: 'sine', volume: 0.12 });
    this.playFilteredNoise({
      duration: 0.09,
      volume: 0.18,
      filterType: 'highpass',
      freqStart: 3200,
    });
  }

  /** Shattering Energy Barrier + Heavy Sub Drop on Guard Break! */
  public guardBreak() {
    this.playTone({ freqStart: 170, freqEnd: 26, duration: 0.48, type: 'sawtooth', volume: 0.36, drive: true });
    // Cascading crystal-shatter partials
    const shards = [3100, 4250, 2650, 5100, 3680];
    shards.forEach((f, idx) => {
      this.playTone({
        freqStart: f,
        freqEnd: f * 0.58,
        duration: 0.14,
        type: 'sine',
        volume: 0.13,
        delay: idx * 0.028,
      });
    });
    this.playFilteredNoise({
      duration: 0.32,
      volume: 0.26,
      filterType: 'bandpass',
      freqStart: 3800,
      freqEnd: 900,
      q: 1.5,
    });
  }

  /** Heavy Arena Boundary Wall Splat Impact! */
  public wallSplat() {
    this.playTone({ freqStart: 145, freqEnd: 28, duration: 0.38, type: 'sawtooth', volume: 0.34, drive: true });
    this.playTone({ freqStart: 880, freqEnd: 240, duration: 0.16, type: 'triangle', volume: 0.16 });
    this.playFilteredNoise({
      duration: 0.3,
      volume: 0.26,
      filterType: 'lowpass',
      freqStart: 2200,
      freqEnd: 260,
      pink: true,
    });
  }

  /** Gojo Kokusen (Black Flash): Vacuum Phase-Snap + Crimson Thunder Crack! */
  public blackFlash() {
    // Brief spatial implosion chirp -> violent thunderous crack
    this.playTone({ freqStart: 920, freqEnd: 48, duration: 0.06, type: 'sine', volume: 0.24 });
    this.playTone({
      freqStart: 130,
      freqEnd: 24,
      duration: 0.46,
      type: 'sawtooth',
      volume: 0.4,
      delay: 0.045,
      drive: true,
    });
    this.playFilteredNoise({
      duration: 0.32,
      volume: 0.3,
      filterType: 'bandpass',
      freqStart: 2800,
      freqEnd: 340,
      q: 1.1,
      delay: 0.045,
    });
  }

  public dash() {
    this.playFilteredNoise({
      duration: 0.15,
      volume: 0.15,
      filterType: 'bandpass',
      freqStart: 900,
      freqEnd: 2800,
      q: 1.5,
    });
    this.playTone({ freqStart: 420, freqEnd: 130, duration: 0.12, type: 'sine', volume: 0.11 });
  }

  public dashAir(arrival = false) {
    this.playFilteredNoise({
      duration: arrival ? 0.10 : 0.20,
      volume: arrival ? 0.12 : 0.17,
      filterType: 'bandpass',
      freqStart: arrival ? 3100 : 780,
      freqEnd: arrival ? 660 : 3600,
      q: arrival ? 2.2 : 1.4,
    });
    this.playTone({
      freqStart: arrival ? 340 : 210,
      freqEnd: arrival ? 105 : 610,
      duration: arrival ? 0.085 : 0.16,
      type: 'triangle',
      volume: arrival ? 0.075 : 0.10,
    });
  }

  public energyBeam() {
    this.playTone({ freqStart: 210, freqEnd: 740, duration: 0.42, type: 'sawtooth', volume: 0.16 });
    this.playTone({ freqStart: 420, freqEnd: 1120, duration: 0.38, type: 'sine', volume: 0.12 });
    this.playFilteredNoise({
      duration: 0.42,
      volume: 0.16,
      filterType: 'bandpass',
      freqStart: 1400,
      freqEnd: 2600,
      q: 2.0,
    });
  }

  /** Authentic One Piece Gura-Gura no Mi: Crisp Air-Glass Fracture Crack + Wobbling Sub-Tremor! */
  public quake() {
    // 1) Razor-sharp air-glass fracture ("KRAK!")
    this.playFilteredNoise({
      duration: 0.09,
      volume: 0.28,
      filterType: 'highpass',
      freqStart: 2900,
    });
    this.playTone({ freqStart: 2400, freqEnd: 480, duration: 0.08, type: 'sawtooth', volume: 0.18 });
    this.playTone({ freqStart: 3350, freqEnd: 920, duration: 0.07, type: 'sine', volume: 0.15, delay: 0.02 });

    // 2) Deep Marineford Wobbling Sub-Bass Tremor ("BWOOOOOM-om-om!")
    const ctx = this.ensure();
    const dest = this.out();
    if (ctx && dest) {
      const now = ctx.currentTime + 0.03;
      const dur = 0.58;
      const sub = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();

      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(92, now);
      sub.frequency.exponentialRampToValueAtTime(28, now + dur);

      lfo.type = 'sine';
      lfo.frequency.value = 22; // Signature Gura-Gura tremor vibration!
      lfoGain.gain.value = 18;
      lfo.connect(lfoGain);
      lfoGain.connect(sub.frequency);

      gain.gain.setValueAtTime(0.34, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      let shaper: WaveShaperNode | null = null;
      if (this.driveCurve) {
        shaper = ctx.createWaveShaper();
        shaper.curve = this.driveCurve;
        sub.connect(shaper);
        shaper.connect(gain);
      } else {
        sub.connect(gain);
      }
      gain.connect(dest);
      this.trackSource(sub, () => {
        sub.disconnect();
        lfo.disconnect();
        lfoGain.disconnect();
        shaper?.disconnect();
        gain.disconnect();
      });
      sub.start(now);
      lfo.start(now);
      sub.stop(now + dur);
      lfo.stop(now + dur);
    }

    this.playFilteredNoise({
      duration: 0.48,
      volume: 0.22,
      filterType: 'lowpass',
      freqStart: 620,
      freqEnd: 140,
      pink: true,
      delay: 0.04,
    });
  }

  /** Gurren Lagann High-RPM Spiral Turbine Whirr! */
  public finisher(tone: FighterConfig['finisherTone']) {
    this.playTone({ freqStart: tone.startHz, freqEnd: tone.endHz, duration: tone.seconds,
      type: tone.wave, volume: 0.17, attack: 0.008 });
  }

  public drill() {
    this.playTone({ freqStart: 240, freqEnd: 680, duration: 0.34, type: 'sawtooth', volume: 0.16 });
    this.playTone({ freqStart: 360, freqEnd: 1020, duration: 0.34, type: 'square', volume: 0.09 });
    this.playFilteredNoise({
      duration: 0.3,
      volume: 0.14,
      filterType: 'bandpass',
      freqStart: 1200,
      freqEnd: 3200,
      q: 2.5,
    });
  }

  public awaken() {
    // Rising anime power-chord burst + aura shockwave
    this.playTone({ freqStart: 110, freqEnd: 34, duration: 0.55, type: 'triangle', volume: 0.32, drive: true });
    this.playTone({ freqStart: 220, freqEnd: 880, duration: 0.65, type: 'sawtooth', volume: 0.17 });
    this.playTone({ freqStart: 330, freqEnd: 1320, duration: 0.72, type: 'sine', volume: 0.15 });
    this.playTone({ freqStart: 440, freqEnd: 1760, duration: 0.75, type: 'triangle', volume: 0.12 });
    this.playFilteredNoise({
      duration: 0.55,
      volume: 0.2,
      filterType: 'bandpass',
      freqStart: 500,
      freqEnd: 2800,
      q: 1.4,
      pink: true,
    });
  }

  /** Character-specific Ultimate Startup Cut-In Soundscape (Strategy Map)! */
  public ultimateStart(fighterId?: FighterId) {
    const strategies: Partial<Record<FighterId, () => void>> = {
      gojo: () => {
        this.playTone({ freqStart: 680, freqEnd: 36, duration: 0.45, type: 'sine', volume: 0.32, drive: true });
        this.playTone({ freqStart: 1760, freqEnd: 1740, duration: 0.95, type: 'sine', volume: 0.16, delay: 0.18 });
        this.playTone({ freqStart: 2640, freqEnd: 2660, duration: 0.85, type: 'triangle', volume: 0.11, delay: 0.24 });
        this.playFilteredNoise({
          duration: 0.7,
          volume: 0.15,
          filterType: 'bandpass',
          freqStart: 2400,
          freqEnd: 600,
          q: 3.0,
          delay: 0.12,
        });
      },
      whitebeard: () => {
        this.quake();
        this.playFilteredNoise({
          duration: 1.05,
          volume: 0.26,
          filterType: 'lowpass',
          freqStart: 320,
          freqEnd: 1450,
          pink: true,
          delay: 0.15,
          attack: 0.25,
        });
      },
      simon: () => {
        this.playTone({ freqStart: 140, freqEnd: 880, duration: 0.95, type: 'sawtooth', volume: 0.22 });
        this.playTone({ freqStart: 210, freqEnd: 1320, duration: 0.95, type: 'sawtooth', volume: 0.16 });
        this.playTone({ freqStart: 280, freqEnd: 1760, duration: 0.95, type: 'triangle', volume: 0.14 });
        this.playFilteredNoise({
          duration: 0.9,
          volume: 0.2,
          filterType: 'bandpass',
          freqStart: 800,
          freqEnd: 3800,
          q: 2.2,
        });
      },
      itadori: () => {
        // Sino amaldiçoado grave + faísca Kokusen / Santuário Malevolente
        this.playTone({ freqStart: 120, freqEnd: 32, duration: 0.72, type: 'sawtooth', volume: 0.34, drive: true });
        this.playTone({ freqStart: 392, freqEnd: 382, duration: 0.9, type: 'triangle', volume: 0.18, delay: 0.08 });
        this.playTone({ freqStart: 587, freqEnd: 575, duration: 0.85, type: 'sine', volume: 0.14, delay: 0.12 });
        this.playFilteredNoise({ duration: 0.55, volume: 0.22, filterType: 'bandpass', freqStart: 3200, freqEnd: 700, q: 2.0, delay: 0.15 });
      },
      gyro: () => {
        // Ressonância áurea metálica da Rotação Infinita / Lição 5
        this.playTone({ freqStart: 293, freqEnd: 587, duration: 0.78, type: 'triangle', volume: 0.2 });
        this.playTone({ freqStart: 440, freqEnd: 880, duration: 0.78, type: 'sine', volume: 0.16, delay: 0.06 });
        this.playTone({ freqStart: 1320, freqEnd: 1980, duration: 0.65, type: 'sine', volume: 0.12, delay: 0.12 });
        this.playFilteredNoise({ duration: 0.6, volume: 0.15, filterType: 'bandpass', freqStart: 1200, freqEnd: 3400, q: 2.5 });
      },
      sasuke: () => {
        // Trovão de Kirin / Chidori Eisō
        this.hebiUltimateCue('eiso');
        this.playTone({ freqStart: 180, freqEnd: 46, duration: 0.65, type: 'sawtooth', volume: 0.26, drive: true, delay: 0.12 });
      },
    };
    const fn = fighterId ? strategies[fighterId] : undefined;
    if (fn) fn();
    else this.ultimate();
  }

  /** Character-specific Ultimate Detonation Finale (Strategy Map)! */
  public ultimateImpact(fighterId?: FighterId) {
    const strategies: Partial<Record<FighterId, () => void>> = {
      gojo: () => {
        this.blackFlash();
        this.playTone({ freqStart: 1320, freqEnd: 110, duration: 0.65, type: 'sawtooth', volume: 0.22 });
      },
      whitebeard: () => {
        this.quake();
        this.downslam();
      },
      simon: () => {
        this.downslam();
        this.playTone({ freqStart: 880, freqEnd: 1760, duration: 0.45, type: 'sawtooth', volume: 0.18 });
        this.playFilteredNoise({
          duration: 0.6,
          volume: 0.28,
          filterType: 'lowpass',
          freqStart: 2800,
          freqEnd: 220,
          pink: true,
        });
      },
      itadori: () => {
        this.blackFlash();
        this.impact('slash', true);
        this.playTone({ freqStart: 140, freqEnd: 28, duration: 0.65, type: 'sawtooth', volume: 0.34, drive: true, delay: 0.08 });
      },
      gyro: () => {
        this.impact('spin', true);
        this.downslam();
        this.playTone({ freqStart: 880, freqEnd: 1760, duration: 0.55, type: 'sine', volume: 0.16 });
      },
      sasuke: () => {
        this.hebiUltimateCue('kirin');
      },
    };
    const fn = fighterId ? strategies[fighterId] : undefined;
    if (fn) fn();
    else this.ultimate();
  }

  public hebiUltimateCue(cue: 'manda' | 'eiso' | 'kirin') {
    if (cue === 'manda') {
      this.playFilteredNoise({ duration: 0.55, volume: 0.21, filterType: 'lowpass',
        freqStart: 480, freqEnd: 100, pink: true });
      this.playTone({ freqStart: 100, freqEnd: 37, duration: 0.45, type: 'sawtooth', volume: 0.19 });
    } else if (cue === 'eiso') {
      this.playTone({ freqStart: 970, freqEnd: 190, duration: 0.19, type: 'triangle', volume: 0.17 });
      this.playFilteredNoise({ duration: 0.17, volume: 0.20, filterType: 'bandpass', freqStart: 4700, freqEnd: 1100, q: 2 });
    } else {
      this.playFilteredNoise({ duration: 0.78, volume: 0.26, filterType: 'lowpass',
        freqStart: 2300, freqEnd: 140, pink: true });
      this.playTone({ freqStart: 240, freqEnd: 38, duration: 0.62, type: 'triangle', volume: 0.25 });
    }
  }

  public ultimate() {
    this.playTone({ freqStart: 135, freqEnd: 28, duration: 0.85, type: 'sawtooth', volume: 0.34, drive: true });
    this.playTone({ freqStart: 440, freqEnd: 880, duration: 0.6, type: 'triangle', volume: 0.18 });
    this.playFilteredNoise({
      duration: 0.68,
      volume: 0.24,
      filterType: 'lowpass',
      freqStart: 1600,
      freqEnd: 240,
      pink: true,
    });
  }

  public ko() {
    // Dramatic slow-mo KO Gong + Sub-Boom!
    this.playTone({ freqStart: 180, freqEnd: 24, duration: 0.95, type: 'sawtooth', volume: 0.38, drive: true });
    this.playTone({ freqStart: 587, freqEnd: 580, duration: 0.85, type: 'sine', volume: 0.16 });
    this.playTone({ freqStart: 880, freqEnd: 870, duration: 0.75, type: 'triangle', volume: 0.12 });
    this.playFilteredNoise({
      duration: 0.75,
      volume: 0.26,
      filterType: 'lowpass',
      freqStart: 1200,
      freqEnd: 160,
      pink: true,
    });
  }

  public select() {
    this.playTone({ freqStart: 560, freqEnd: 840, duration: 0.08, type: 'sine', volume: 0.11 });
  }

  public revealReward(rank: 'standard' | 'epic' | 'legendary') {
    const high = rank === 'legendary';
    const notes = high ? [440, 554, 659, 880] : rank === 'epic' ? [349, 466, 698] : [440, 660];
    notes.forEach((note, index) => this.playTone({
      freqStart: note, freqEnd: note, duration: 0.31, type: 'triangle',
      volume: 0.085, delay: index * 0.075,
    }));
  }

  /** BGM Shonen Dinâmica (Menu -> Combate -> Awakening/Final Round) no canal dedicado de Música */
  public setBgmMode(mode: BgmMode) {
    if (this.bgmMode === mode) return;
    this.bgmMode = mode;
    if (this.bgmTimer !== null && typeof window !== 'undefined' && typeof window.clearInterval === 'function') {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (mode === 'off' || typeof window === 'undefined' || typeof window.setInterval !== 'function') return;
    this.bgmStep = 0;
    const stepMs = mode === 'awakening' ? 115 : mode === 'battle' ? 132 : 170;
    const bassLine = mode === 'menu'
      ? [110, 0, 110, 130.8, 146.8, 0, 130.8, 98]
      : mode === 'awakening'
        ? [110, 110, 164.8, 110, 146.8, 130.8, 164.8, 196]
        : [110, 0, 110, 146.8, 130.8, 0, 98, 130.8];
    const leadLine = mode === 'menu'
      ? [440, 0, 523.2, 0, 587.3, 0, 659.2, 523.2]
      : mode === 'awakening'
        ? [659.2, 784, 880, 784, 659.2, 587.3, 659.2, 880]
        : [440, 523.2, 587.3, 0, 659.2, 587.3, 523.2, 440];

    this.bgmTimer = window.setInterval(() => {
      if (this.muted || this.musicVolume <= 0.01 || !this.ctx || this.ctx.state !== 'running') return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const i = this.bgmStep++ % 8;
      const bass = bassLine[i];
      if (bass > 0) {
        this.playTone({
          freqStart: bass, freqEnd: bass * 0.98, duration: stepMs / 1000 * 0.85,
          type: mode === 'awakening' ? 'sawtooth' : 'triangle',
          volume: mode === 'awakening' ? 0.11 : 0.055, channel: 'music',
        });
      }
      if (i % 2 === 0 && mode !== 'menu') {
        // Kick punch
        this.playTone({ freqStart: 130, freqEnd: 40, duration: 0.09, type: 'sine', volume: mode === 'awakening' ? 0.15 : 0.09, channel: 'music' });
      }
      if (i === 2 || i === 6) {
        // Crisp snare/hat accent
        this.playFilteredNoise({
          duration: 0.06, volume: mode === 'awakening' ? 0.075 : 0.035,
          filterType: 'highpass', freqStart: 3200, channel: 'music',
        });
      }
      const lead = leadLine[i];
      if (lead > 0 && (mode !== 'menu' || this.bgmStep % 16 < 8)) {
        this.playTone({
          freqStart: lead, freqEnd: lead, duration: stepMs / 1000 * 0.72,
          type: mode === 'awakening' ? 'square' : 'sine',
          volume: mode === 'awakening' ? 0.06 : 0.025, channel: 'music',
        });
      }
    }, stepMs);
  }

  public setMatchPaused(paused: boolean) {
    if (this.matchPaused === paused) return;
    this.matchPaused = paused;
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend().catch(() => {});
    else if (typeof document === 'undefined' || !document.hidden) void this.ctx.resume().catch(() => {});
  }

  /** Interrompe BGM/loops de partida imediatamente ao voltar ao lobby, KO ou troca de tela. */
  public stopMatchAudio(nextMode: BgmMode = 'off') {
    this.setBgmMode(nextMode);
    for (const source of this.activeSources) source.stop();
    this.activeSources.clear();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  /** Sting arcade curto de evento (sem locutor Web Speech) */
  public announce(cue: AnnouncerCue) {
    if (this.muted || this.voiceVolume <= 0.01 || typeof window === 'undefined') return;
    const now = performance.now();
    if (now - this.lastAnnounceAt < 260 && cue !== 'ko') return;
    this.lastAnnounceAt = now;

    // Arcade sting discreto no canal de voz/eventos
    const stingFreq = cue === 'ko' ? 520 : cue === 'parry' ? 880 : cue === 'guard_break' ? 320 : 660;
    this.playTone({ freqStart: stingFreq, freqEnd: stingFreq * 1.15, duration: 0.11, type: 'triangle', volume: 0.09, channel: 'voice' });
  }
}

export const sound = new SoundEngine();
