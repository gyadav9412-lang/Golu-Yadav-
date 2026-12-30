import { MusicPresetId, SfxTypeId } from '../types/studio';

/**
 * Procedural royalty-free creator music & SFX engine using Web Audio API.
 * Works instantaneously offline with zero buffering and supports real-time
 * auto-ducking plus direct routing into MediaStreamDestination for 4K exports.
 */
export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private masterDest: MediaStreamAudioDestinationNode | null = null;
  private stepTimer: number | null = null;
  private isPlaying = false;
  private activePreset: MusicPresetId = 'none';
  private baseVolume = 0.25;
  private duckMultiplier = 1;
  private stepIndex = 0;
  private customAudioEl: HTMLAudioElement | null = null;
  private customSourceNode: MediaElementAudioSourceNode | null = null;
  private currentCustomUrl: string | undefined;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.gain.value = this.baseVolume;
      this.sfxGain.gain.value = 0.7;
      this.musicGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public getExportAudioStream(): MediaStream {
    const ctx = this.ensureContext();
    if (!this.masterDest) {
      this.masterDest = ctx.createMediaStreamDestination();
      this.musicGain?.connect(this.masterDest);
      this.sfxGain?.connect(this.masterDest);
    }
    return this.masterDest.stream;
  }

  public disconnectExportStream(): void {
    if (this.masterDest) {
      try {
        this.musicGain?.disconnect(this.masterDest);
        this.sfxGain?.disconnect(this.masterDest);
      } catch {
        // Ignore already disconnected nodes
      }
      this.masterDest = null;
    }
  }

  public connectMediaElement(el: HTMLMediaElement): MediaElementAudioSourceNode | null {
    const ctx = this.ensureContext();
    try {
      const src = ctx.createMediaElementSource(el);
      src.connect(ctx.destination);
      if (this.masterDest) {
        src.connect(this.masterDest);
      }
      return src;
    } catch {
      return null;
    }
  }

  /** Connects a video element strictly to the export destination stream (with its own GainNode). */
  public connectVideoForExport(el: HTMLVideoElement, volume: number): {
    gain: GainNode;
    cleanup: () => void;
  } | null {
    const ctx = this.ensureContext();
    const dest = this.getExportAudioStream();
    void dest;
    if (!this.masterDest) return null;
    try {
      const src = ctx.createMediaElementSource(el);
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1.5, volume));
      src.connect(gain);
      gain.connect(this.masterDest);
      return {
        gain,
        cleanup: () => {
          try {
            src.disconnect();
            gain.disconnect();
          } catch {
            // Already disconnected
          }
        },
      };
    } catch {
      return null;
    }
  }

  public resetCustomMusicTime(): void {
    if (this.customAudioEl) {
      try {
        this.customAudioEl.currentTime = 0;
      } catch {
        // Ignore seek before metadata ready
      }
    }
  }

  public setMusicConfig(preset: MusicPresetId, volume: number, customUrl?: string): void {
    const prevCustomUrl = this.currentCustomUrl;
    const presetChanged = this.activePreset !== preset || prevCustomUrl !== customUrl;
    this.activePreset = preset;
    this.baseVolume = Math.max(0, Math.min(1, volume));
    this.currentCustomUrl = customUrl;
    this.applyGain();

    if (customUrl) {
      this.stopSynthLoop();
      if (!this.customAudioEl || prevCustomUrl !== customUrl) {
        if (this.customAudioEl) {
          this.customAudioEl.pause();
          this.customSourceNode?.disconnect();
          this.customSourceNode = null;
        }
        const el = new Audio();
        el.loop = true;
        if (
          !customUrl.startsWith('blob:') &&
          !customUrl.startsWith('data:') &&
          !customUrl.startsWith('/')
        ) {
          try {
            if (new URL(customUrl, window.location.href).origin !== window.location.origin) {
              el.crossOrigin = 'anonymous';
            }
          } catch {
            // Leave unset
          }
        }
        el.src = customUrl;
        this.customAudioEl = el;
        try {
          const ctx = this.ensureContext();
          this.customSourceNode = ctx.createMediaElementSource(el);
          if (this.musicGain) {
            this.customSourceNode.connect(this.musicGain);
          }
        } catch {
          // Element source already created
        }
      }
      if (this.isPlaying) {
        void this.customAudioEl.play().catch(() => {});
      }
      return;
    }

    if (this.customAudioEl) {
      this.customAudioEl.pause();
    }

    if (presetChanged && this.isPlaying) {
      this.stopSynthLoop();
      this.startSynthLoop();
    }
  }

  public setDucking(isSpeaking: boolean, duckOnSpeech: boolean, duckAmount = 0.28): void {
    this.duckMultiplier = duckOnSpeech && isSpeaking ? duckAmount : 1;
    this.applyGain();
  }

  private applyGain(): void {
    if (!this.ctx || !this.musicGain) return;
    const target = this.baseVolume * this.duckMultiplier;
    const now = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(target, now, 0.08);
  }

  public startMusic(preset: MusicPresetId, volume: number, customUrl?: string): void {
    this.ensureContext();
    this.isPlaying = true;
    this.activePreset = preset;
    this.baseVolume = Math.max(0, Math.min(1, volume));
    this.currentCustomUrl = customUrl;
    this.applyGain();

    if (customUrl) {
      this.setMusicConfig(preset, volume, customUrl);
      if (this.customAudioEl) {
        void this.customAudioEl.play().catch(() => {});
      }
      return;
    }

    this.stopSynthLoop();
    if (preset !== 'none') {
      this.startSynthLoop();
    }
  }

  public stopMusic(): void {
    this.isPlaying = false;
    this.stopSynthLoop();
    if (this.customAudioEl) {
      this.customAudioEl.pause();
    }
  }

  private stopSynthLoop(): void {
    if (this.stepTimer !== null) {
      window.clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
  }

  private startSynthLoop(): void {
    if (this.activePreset === 'none' || !this.ctx || !this.musicGain) return;
    const bpmMap: Record<MusicPresetId, number> = {
      none: 90,
      'lofi-chill': 84,
      'upbeat-vlog': 118,
      'cinematic-ambient': 72,
      'tech-pulse': 110,
      'dramatic-tension': 92,
    };
    const bpm = bpmMap[this.activePreset] || 96;
    const eighthMs = (60 / bpm / 2) * 1000;

    this.playSynthStep(this.stepIndex++);
    this.stepTimer = window.setInterval(() => {
      if (!this.isPlaying) return;
      this.playSynthStep(this.stepIndex++);
    }, eighthMs);
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    filterFreq = 2200,
    delay = 0
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  private playKick(gainPeak = 0.45): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    g.gain.setValueAtTime(gainPeak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  private playHat(gainPeak = 0.08): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.045);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainPeak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    noise.connect(hp);
    hp.connect(g);
    g.connect(this.musicGain);
    noise.start(now);
  }

  private playSynthStep(step: number): void {
    const bar = Math.floor(step / 8) % 4;
    const beat = step % 8;

    if (this.activePreset === 'lofi-chill') {
      const chords = [
        [220, 261.6, 329.6, 392], // Am7
        [174.6, 220, 261.6, 329.6], // Fmaj7
        [196, 246.9, 293.7, 392], // G
        [164.8, 196, 246.9, 329.6], // Em7
      ];
      if (beat === 0) {
        this.playKick(0.35);
        chords[bar].forEach((f, idx) => this.playTone(f, 1.5, 'sine', 0.09, 1100, idx * 0.015));
      }
      if (beat === 3 || beat === 6) this.playHat(0.05);
      if (beat === 4) this.playKick(0.22);
      if (beat === 5) this.playTone(chords[bar][2] * 2, 0.35, 'triangle', 0.05, 1300);
      return;
    }

    if (this.activePreset === 'upbeat-vlog') {
      const roots = [261.6, 196, 220, 174.6];
      const root = roots[bar];
      if (beat % 2 === 0) this.playKick(0.38);
      if (beat % 2 === 1) this.playHat(0.07);
      const melody = [1, 1.25, 1.5, 1.25, 1.5, 2, 1.5, 1.25];
      this.playTone(root * melody[beat], 0.22, 'triangle', 0.09, 2600);
      if (beat === 0) this.playTone(root / 2, 0.65, 'sawtooth', 0.06, 600);
      return;
    }

    if (this.activePreset === 'cinematic-ambient') {
      const pads = [
        [130.8, 196, 261.6, 311.1], // Cm
        [103.8, 155.6, 207.7, 261.6], // Ab
        [116.5, 174.6, 233.1, 293.7], // Bb
        [98, 146.8, 196, 246.9], // G
      ];
      if (beat === 0) {
        pads[bar].forEach((f) => this.playTone(f, 2.8, 'sine', 0.11, 750));
      }
      if (beat === 4) {
        this.playTone(pads[bar][2] * 2, 1.4, 'triangle', 0.04, 1400);
      }
      return;
    }

    if (this.activePreset === 'tech-pulse') {
      const roots = [110, 110, 130.8, 98];
      const r = roots[bar];
      if (beat === 0 || beat === 4) this.playKick(0.36);
      this.playHat(beat % 2 === 0 ? 0.04 : 0.08);
      const arp = [1, 1.5, 2, 1.5, 1, 2, 1.5, 1.25];
      this.playTone(r * arp[beat] * 2, 0.16, 'sawtooth', 0.06, 1500);
      return;
    }

    if (this.activePreset === 'dramatic-tension') {
      const roots = [82.4, 87.3, 82.4, 73.4];
      const r = roots[bar];
      if (beat === 0) {
        this.playKick(0.45);
        this.playTone(r, 1.4, 'sawtooth', 0.12, 420);
      }
      if (beat === 2 || beat === 6) {
        this.playTone(r * 3, 0.35, 'triangle', 0.05, 900);
      }
      if (beat === 4) this.playKick(0.28);
    }
  }

  public playSfx(type: SfxTypeId, volume = 0.7): void {
    const ctx = this.ensureContext();
    if (!this.sfxGain) return;
    const now = ctx.currentTime;
    const out = this.sfxGain;
    const vol = Math.max(0.05, Math.min(1, volume));

    if (type === 'whoosh') {
      const bufSize = Math.floor(ctx.sampleRate * 0.38);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.6;
      bp.frequency.setValueAtTime(220, now);
      bp.frequency.exponentialRampToValueAtTime(2800, now + 0.18);
      bp.frequency.exponentialRampToValueAtTime(300, now + 0.38);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.32 * vol, now + 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      src.connect(bp);
      bp.connect(g);
      g.connect(out);
      src.start(now);
      return;
    }

    if (type === 'pop') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.08);
      g.gain.setValueAtTime(0.35 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.1);
      return;
    }

    if (type === 'ding') {
      [1046.5, 1567.98].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + i * 0.05);
        g.gain.setValueAtTime(0.22 * vol, now + i * 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.55 + i * 0.1);
        osc.connect(g);
        g.connect(out);
        osc.start(now + i * 0.05);
        osc.stop(now + 0.7);
      });
      return;
    }

    if (type === 'chime') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + i * 0.065);
        g.gain.setValueAtTime(0.18 * vol, now + i * 0.065);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.7 + i * 0.08);
        osc.connect(g);
        g.connect(out);
        osc.start(now + i * 0.065);
        osc.stop(now + 0.9);
      });
      return;
    }

    if (type === 'riser') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(300, now);
      lp.frequency.exponentialRampToValueAtTime(3200, now + 0.85);
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(440, now + 0.85);
      g.gain.setValueAtTime(0.01, now);
      g.gain.linearRampToValueAtTime(0.24 * vol, now + 0.75);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
      osc.connect(lp);
      lp.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.95);
      return;
    }

    // bass-drop
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.55);
    g.gain.setValueAtTime(0.55 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.68);
  }
}

export const audioEngine = new StudioAudioEngine();
