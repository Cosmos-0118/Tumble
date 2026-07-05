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
  private readonly activeVoices = new Set<{ osc: OscillatorNode; gain: GainNode; filter: BiquadFilterNode }>();
  private readonly pendingTones: PendingTone[] = [];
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
      try { osc.disconnect(); } catch {}
      try { filter.disconnect(); } catch {}
      try { gain.disconnect(); } catch {}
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
      try { voice.osc.stop(); } catch {}
      try { voice.osc.disconnect(); } catch {}
      try { voice.filter.disconnect(); } catch {}
      try { voice.gain.disconnect(); } catch {}
    }
    this.activeVoices.clear();

    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
    }
  }
}
