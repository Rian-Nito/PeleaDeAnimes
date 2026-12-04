import { FighterId } from './types';
import type { FighterConfig } from './types';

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
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private whiteNoiseBuf: AudioBuffer | null = null;
  private pinkNoiseBuf: AudioBuffer | null = null;
  private driveCurve: Float32Array<ArrayBuffer> | null = null;
  public muted = false;

  private ensure(): AudioContext | null {
    if (this.muted) return null;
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
      master.gain.value = 0.82;
      master.connect(comp);
      comp.connect(ctx.destination);
      this.masterGain = master;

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

  private out(): AudioNode | null {
    const ctx = this.ensure();
    return ctx ? this.masterGain ?? ctx.destination : null;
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
  }) {
    const ctx = this.ensure();
    const dest = this.out();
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

    if (opts.drive && this.driveCurve) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.driveCurve;
      osc.connect(shaper);
      shaper.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(dest);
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
  }) {
    const ctx = this.ensure();
    const dest = this.out();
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

      if (this.driveCurve) {
        const shaper = ctx.createWaveShaper();
        shaper.curve = this.driveCurve;
        sub.connect(shaper);
        shaper.connect(gain);
      } else {
        sub.connect(gain);
      }
      gain.connect(dest);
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
}

export const sound = new SoundEngine();
