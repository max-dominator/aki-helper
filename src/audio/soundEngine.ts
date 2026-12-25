// Procedural Web Audio SFX synthesized locally with the Web Audio API.

class BriefSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private muted = false;
  private volume = 0.55;
  private lastHoverAt = 0;

  constructor() {
    try {
      const savedMute = localStorage.getItem('briefready_sfx_muted');
      if (savedMute === 'true') this.muted = true;
    } catch {
      // Ignore storage access errors
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtor();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }

    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem('briefready_sfx_muted', String(muted));
    } catch {
      // Ignore
    }
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, now, 0.03);
    }
    if (!muted) {
      this.unlock();
      this.buttonPress();
    }
  }

  private playTone(
    freq: number,
    duration: number,
    opts: {
      type?: OscillatorType;
      gain?: number;
      attack?: number;
      delay?: number;
      endFreq?: number;
      filterFreq?: number;
    } = {}
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;

    const now = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (opts.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + duration);
    }

    const peak = opts.gain ?? 0.14;
    const attack = opts.attack ?? 0.006;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    if (opts.filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(opts.filterFreq, now);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  private playNoise(
    duration: number,
    opts: {
      freq?: number;
      q?: number;
      gain?: number;
      delay?: number;
      type?: BiquadFilterType;
    } = {}
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;

    const now = ctx.currentTime + (opts.delay ?? 0);
    const frameCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      channel[i] = (Math.random() * 2 - 1) * Math.exp(-i / (frameCount * 0.45));
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.type ?? 'bandpass';
    filter.frequency.setValueAtTime(opts.freq ?? 1800, now);
    filter.Q.setValueAtTime(opts.q ?? 2.2, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(opts.gain ?? 0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  // Throttled hover tick
  public hoverTick(): void {
    if (this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastHoverAt < 55) return;
    this.lastHoverAt = nowMs;

    this.playTone(1480, 0.035, { type: 'sine', gain: 0.032, attack: 0.003, endFreq: 1120 });
  }

  // Haptic tap (skipped when muted)
  private vibrate(pattern: number | number[]): void {
    if (this.muted) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore on unsupported browsers
    }
  }

  public buttonPress(): void {
    this.vibrate(7);
    this.playNoise(0.038, { freq: 2400, q: 3.1, gain: 0.07 });
    this.playTone(420, 0.055, { type: 'triangle', gain: 0.07, attack: 0.002, endFreq: 190 });
  }

  public panelSwitch(): void {
    this.playNoise(0.11, { type: 'lowpass', freq: 920, q: 0.9, gain: 0.05 });
    this.playTone(330, 0.08, { type: 'sine', gain: 0.04, endFreq: 495 });
  }

  public scanStart(): void {
    this.playNoise(0.32, { type: 'bandpass', freq: 1400, q: 1.8, gain: 0.065 });
    this.playTone(196, 0.42, {
      type: 'sine',
      gain: 0.1,
      attack: 0.04,
      endFreq: 784,
      filterFreq: 2200,
    });
    this.playTone(293.66, 0.36, {
      type: 'triangle',
      gain: 0.05,
      attack: 0.05,
      delay: 0.08,
      endFreq: 1174.66,
      filterFreq: 1900,
    });
  }

  public scanPulse(step: number): void {
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 987.77, 1046.5];
    const freq = pentatonic[step % pentatonic.length];
    this.playTone(freq, 0.14, { type: 'sine', gain: 0.055, attack: 0.004 });
    this.playTone(freq * 2, 0.09, { type: 'sine', gain: 0.02, attack: 0.004 });
  }

  public scanComplete(clarityScore: number): void {
    const bright = clarityScore >= 60;
    const notes = bright
      ? [392.0, 493.88, 587.33, 739.99, 987.77] // Gmaj7
      : [329.63, 392.0, 493.88, 587.33]; // Em7
    notes.forEach((f, idx) => {
      this.playTone(f, 0.65, {
        type: idx === 0 ? 'triangle' : 'sine',
        gain: idx === 0 ? 0.075 : 0.06,
        attack: 0.015,
        delay: idx * 0.055,
      });
    });
  }

  public confirmLock(): void {
    this.vibrate([10, 26, 14]);
    this.playNoise(0.032, { freq: 3100, q: 4, gain: 0.045 });
    this.playTone(659.25, 0.15, { type: 'sine', gain: 0.095, attack: 0.005 });
    this.playTone(987.77, 0.28, { type: 'sine', gain: 0.085, attack: 0.008, delay: 0.06 });
  }

  public flagAlert(): void {
    this.vibrate(14);
    this.playTone(440, 0.11, { type: 'triangle', gain: 0.065, attack: 0.005 });
    this.playTone(392, 0.16, { type: 'sine', gain: 0.055, attack: 0.006, delay: 0.055 });
  }

  public copySuccess(): void {
    this.vibrate([8, 22, 10]);
    this.playTone(880, 0.11, { type: 'sine', gain: 0.08, attack: 0.004 });
    this.playTone(1318.51, 0.26, { type: 'sine', gain: 0.075, attack: 0.005, delay: 0.055 });
    this.playTone(1760, 0.2, { type: 'sine', gain: 0.035, attack: 0.005, delay: 0.095 });
  }

  public deleteItem(): void {
    this.vibrate(16);
    this.playTone(280, 0.13, { type: 'triangle', gain: 0.07, endFreq: 130 });
  }

  public errorTone(): void {
    this.vibrate([18, 24, 18]);
    this.playTone(185, 0.11, { type: 'triangle', gain: 0.09, endFreq: 130 });
    this.playTone(155, 0.16, { type: 'triangle', gain: 0.07, delay: 0.08, endFreq: 110 });
  }
}

export const soundEngine = new BriefSoundEngine();
