/* eslint-disable @typescript-eslint/no-explicit-any */

type VoiceKind = OscillatorType;

interface PendingTone {
  freq: number;
  vol: number;
  type: VoiceKind;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private readonly activeVoices = new Set<{
    osc: OscillatorNode;
    gain: GainNode;
    filter: BiquadFilterNode;
  }>();
  private readonly pendingTones: PendingTone[] = [];
  private readonly activeBlastVoices = new Set<{ nodes: AudioNode[]; stopAt: number }>();
  private lastFlushedAt = 0;
  private suspended = false;

  private getContext() {
    if (typeof window === "undefined") return null;
    if (this.ctx) return this.ctx;

    const AudioContextCtor = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextCtor) return null;

    this.ctx = new AudioContextCtor();
    this.compressor = this.ctx.createDynamicsCompressor();
    this.masterGain = this.ctx.createGain();

    this.compressor.threshold.value = -24;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.14;

    this.masterGain.gain.value = 0.22;
    this.masterGain.connect(this.compressor);
    this.compressor.connect(this.ctx.destination);

    return this.ctx;
  }

  public async resume() {
    const context = this.getContext();
    if (!context) return;
    if (context.state === "suspended") {
      try {
        await context.resume();
      } catch {
        this.suspended = true;
      }
    }
    this.suspended = false;
    this.flushPending();
  }

  public playTone(freq: number, vol = 0.06, type: VoiceKind = "sine") {
    const safeFreq = Number.isFinite(freq) ? Math.max(60, Math.min(freq, 2400)) : 440;
    const safeVol = Math.max(0.005, Math.min(vol, 0.18));

    const context = this.getContext();
    if (!context || !this.masterGain) return;

    if (context.state === "suspended") {
      this.pendingTones.push({ freq: safeFreq, vol: safeVol, type });
      if (!this.suspended) {
        this.suspended = true;
        void this.resume();
      }
      return;
    }

    const now = performance.now();
    if (now - this.lastFlushedAt < 8) {
      this.pendingTones.push({ freq: safeFreq, vol: safeVol, type });
      this.flushSoon();
      return;
    }

    this.lastFlushedAt = now;
    this.playImmediate(safeFreq, safeVol, type);
  }

  public playBlast(freq = 220, intensity = 0.6) {
    const context = this.getContext();
    if (!context || !this.masterGain) return;
    if (context.state === "suspended") {
      void this.resume();
      return;
    }

    const now = context.currentTime;
    const nodes: AudioNode[] = [];
    const clampedIntensity = Math.max(0.3, Math.min(intensity, 1));
    const baseVol = 0.12 * clampedIntensity;
    const duration = 0.35 + clampedIntensity * 0.25;

    // bass rumble
    for (let i = 0; i < 3; i++) {
      const osc = context.createOscillator();
      const gain = context.createGain();
      const filter = context.createBiquadFilter();
      osc.type = i === 0 ? "sine" : i === 1 ? "triangle" : "sawtooth";
      osc.frequency.setValueAtTime(freq * (0.5 + i * 0.35), now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.3, now + duration);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(300 + i * 200, now);
      filter.frequency.exponentialRampToValueAtTime(80, now + duration * 0.6);
      filter.Q.value = 2;
      gain.gain.setValueAtTime(baseVol * (1 - i * 0.25), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + duration);
      nodes.push(osc, gain, filter);
    }

    // bright sparkle
    for (let i = 0; i < 5; i++) {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = "sine";
      const f = freq * (3 + i * 1.7 + Math.random() * 2);
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 2.5, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(f * 0.4, now + duration * 0.4);
      gain.gain.setValueAtTime(baseVol * 0.5, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08 + Math.random() * 0.12);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + Math.random() * 0.02);
      osc.stop(now + duration * 0.5);
      nodes.push(osc, gain);
    }

    // noise texture via high-freq detuned oscillators
    for (let i = 0; i < 3; i++) {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(600 + i * 500 + Math.random() * 300, now);
      osc.frequency.linearRampToValueAtTime(100 + Math.random() * 200, now + duration);
      gain.gain.setValueAtTime(baseVol * 0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.18);
      nodes.push(osc, gain);
    }

    const stopAt = now + duration;
    const entry = { nodes, stopAt };
    this.activeBlastVoices.add(entry);

    // clean up blast voices periodically
    let cleanupTimer = 0;
    for (const v of this.activeBlastVoices) {
      if (context.currentTime > v.stopAt + 0.5) {
        for (const n of v.nodes) {
          try {
            (n as any).disconnect?.();
          } catch {}
        }
        this.activeBlastVoices.delete(v);
      }
    }
    if (cleanupTimer) clearTimeout(cleanupTimer);
    cleanupTimer = window.setTimeout(
      () => {
        for (const v of this.activeBlastVoices) {
          for (const n of v.nodes) {
            try {
              (n as any).disconnect?.();
            } catch {}
          }
          this.activeBlastVoices.delete(v);
        }
      },
      (duration + 1) * 1000,
    );
  }

  private flushSoon() {
    if (typeof window === "undefined") return;
    window.setTimeout(() => this.flushPending(), 8);
  }

  private flushPending() {
    const context = this.getContext();
    if (!context || !this.masterGain || context.state !== "running") return;
    if (!this.pendingTones.length) return;

    const batch = this.pendingTones.splice(0, 4);
    for (const tone of batch) {
      this.playImmediate(tone.freq, tone.vol, tone.type);
    }
  }

  private playImmediate(freq: number, vol: number, type: VoiceKind) {
    const context = this.getContext();
    if (!context || !this.masterGain) return;

    const now = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();
    const filter = context.createBiquadFilter();

    const voice = { osc, gain, filter };
    this.activeVoices.add(voice);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.max(350, freq * 2.2), now);
    filter.Q.value = 0.8;

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(55, freq * 0.97), now + 0.06);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.onended = () => {
      this.activeVoices.delete(voice);
      try {
        osc.disconnect();
      } catch {}
      try {
        filter.disconnect();
      } catch {}
      try {
        gain.disconnect();
      } catch {}
    };

    try {
      osc.start(now);
      osc.stop(now + 0.2);
    } catch {
      this.activeVoices.delete(voice);
    }
  }

  public destroy() {
    this.pendingTones.length = 0;
    for (const voice of this.activeVoices) {
      try {
        voice.osc.stop();
      } catch {}
      try {
        voice.osc.disconnect();
      } catch {}
      try {
        voice.filter.disconnect();
      } catch {}
      try {
        voice.gain.disconnect();
      } catch {}
    }
    this.activeVoices.clear();
    for (const v of this.activeBlastVoices) {
      for (const n of v.nodes) {
        try {
          (n as any).disconnect?.();
        } catch {}
      }
    }
    this.activeBlastVoices.clear();

    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
    }
  }
}
