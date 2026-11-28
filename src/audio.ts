class SoundEngine {
  private ctx: AudioContext | null = null;

  private ensure(): AudioContext | null {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume = 0.16
  ) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  private playNoise(duration: number, volume = 0.14, filterFreq = 900) {
    const ctx = this.ensure();
    if (!ctx) return;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  public punch(heavy = false) {
    this.playTone(heavy ? 140 : 220, 40, heavy ? 0.19 : 0.1, 'triangle', heavy ? 0.25 : 0.15);
    this.playNoise(heavy ? 0.15 : 0.07, heavy ? 0.2 : 0.1, heavy ? 1200 : 1900);
  }

  public launch() {
    this.playTone(180, 680, 0.22, 'sawtooth', 0.14);
    this.playNoise(0.14, 0.15, 1600);
  }

  public downslam() {
    this.playTone(240, 32, 0.34, 'sawtooth', 0.26);
    this.playNoise(0.28, 0.22, 650);
  }

  public vanish() {
    this.playTone(1100, 260, 0.13, 'sine', 0.18);
    this.playNoise(0.11, 0.16, 3200);
  }

  public block() {
    this.playTone(540, 280, 0.08, 'square', 0.1);
  }

  public parry() {
    this.playTone(980, 1780, 0.24, 'sine', 0.22);
    this.playTone(640, 1280, 0.26, 'triangle', 0.16);
  }

  public dash() {
    this.playNoise(0.13, 0.12, 2400);
    this.playTone(360, 120, 0.11, 'sine', 0.09);
  }

  public energyBeam() {
    this.playTone(180, 620, 0.45, 'sawtooth', 0.14);
    this.playNoise(0.45, 0.16, 1500);
  }

  public quake() {
    this.playTone(95, 28, 0.55, 'sawtooth', 0.28);
    this.playNoise(0.5, 0.25, 520);
  }

  public drill() {
    this.playTone(260, 540, 0.35, 'sawtooth', 0.15);
    this.playTone(130, 270, 0.35, 'square', 0.1);
  }

  public awaken() {
    this.playTone(220, 880, 0.65, 'sawtooth', 0.18);
    this.playTone(330, 1320, 0.75, 'sine', 0.15);
    this.playNoise(0.5, 0.18, 1800);
  }

  public ultimate() {
    this.playTone(120, 35, 0.85, 'sawtooth', 0.3);
    this.playTone(440, 880, 0.6, 'triangle', 0.18);
    this.playNoise(0.65, 0.22, 1200);
  }

  public ko() {
    this.playTone(160, 30, 0.9, 'sawtooth', 0.28);
    this.playNoise(0.7, 0.24, 700);
  }

  public select() {
    this.playTone(520, 780, 0.09, 'sine', 0.1);
  }
}

export const sound = new SoundEngine();
