import { useEffect, useState } from "react";

const STORAGE_KEY = "sunset-gta:sound-enabled";

function readInitialEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === null ? true : saved === "true";
  } catch {
    return true;
  }
}

class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOscMain: OscillatorNode | null = null;
  private engineOscSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private enabled = readInitialEnabled();
  private listeners = new Set<(enabled: boolean) => void>();
  private initialized = false;

  isEnabled(): boolean {
    return this.enabled;
  }

  subscribe(listener: (enabled: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setEnabled(next: boolean): void {
    this.enabled = next;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors in restricted environments
      }
    }
    if (this.master && this.ctx) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(next ? 0.28 : 0, now, 0.05);
    }
    this.listeners.forEach((fn) => fn(next));
  }

  toggle(): boolean {
    this.setEnabled(!this.enabled);
    if (this.enabled) this.unlock();
    return this.enabled;
  }

  unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    if (!this.initialized) {
      this.setupGraph();
      this.initialized = true;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Warm pink-tinted noise
      lastOut = (lastOut + 0.08 * white) / 1.08;
      data[i] = lastOut * 2.2;
    }
    return buffer;
  }

  private setupGraph(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.28 : 0;
    this.master.connect(ctx.destination);

    this.noiseBuffer = this.createNoiseBuffer(ctx);

    // Engine synth (sawtooth + sub triangle -> warm lowpass -> gain)
    this.engineOscMain = ctx.createOscillator();
    this.engineOscMain.type = "sawtooth";
    this.engineOscMain.frequency.value = 54;

    this.engineOscSub = ctx.createOscillator();
    this.engineOscSub.type = "triangle";
    this.engineOscSub.frequency.value = 27;

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.frequency.value = 180;
    this.engineFilter.Q.value = 2.2;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOscMain.connect(this.engineFilter);
    this.engineOscSub.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOscMain.start();
    this.engineOscSub.start();

    // Tire squeal / skid loop
    const tireSrc = ctx.createBufferSource();
    tireSrc.buffer = this.noiseBuffer;
    tireSrc.loop = true;

    this.tireFilter = ctx.createBiquadFilter();
    this.tireFilter.type = "bandpass";
    this.tireFilter.frequency.value = 1350;
    this.tireFilter.Q.value = 4.2;

    this.tireGain = ctx.createGain();
    this.tireGain.gain.value = 0;

    tireSrc.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.master);
    tireSrc.start();

    // City breeze / rain ambience
    const ambSrc = ctx.createBufferSource();
    ambSrc.buffer = this.noiseBuffer;
    ambSrc.loop = true;

    this.ambientFilter = ctx.createBiquadFilter();
    this.ambientFilter.type = "lowpass";
    this.ambientFilter.frequency.value = 420;

    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0;

    ambSrc.connect(this.ambientFilter);
    this.ambientFilter.connect(this.ambientGain);
    this.ambientGain.connect(this.master);
    ambSrc.start();
  }

  updateFrame(params: {
    active: boolean;
    driving: boolean;
    speedAbs: number;
    throttle: number;
    braking: boolean;
    steeringAbs: number;
    raining: boolean;
  }): void {
    const ctx = this.ctx;
    if (!ctx || !this.initialized || !this.engineGain || !this.engineOscMain || !this.engineOscSub || !this.engineFilter || !this.tireGain || !this.ambientGain || !this.ambientFilter) {
      return;
    }
    const now = ctx.currentTime;
    if (!params.active || !this.enabled) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.tireGain.gain.setTargetAtTime(0, now, 0.06);
      this.ambientGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }

    // Subtle city, rain, and high-speed road wind wash
    const speedNorm = params.driving ? Math.min(1, params.speedAbs / 52) : 0;
    const windBoost = params.driving ? Math.max(0, speedNorm - 0.25) * 0.09 : 0;
    const ambLevel = (params.raining ? 0.14 : 0.045) + windBoost;
    const ambFreq = (params.raining ? 1150 : 380) + speedNorm * 680;
    this.ambientGain.gain.setTargetAtTime(ambLevel, now, 0.2);
    this.ambientFilter.frequency.setTargetAtTime(ambFreq, now, 0.2);

    if (params.driving) {
      // Simulated 5-gear RPM saw wave so cruising accelerates through gears cleanly
      const gearProgress = (speedNorm * 4.4) % 1;
      const baseHz = 44 + speedNorm * 68 + gearProgress * 34 + params.throttle * 18;
      this.engineOscMain.frequency.setTargetAtTime(baseHz, now, 0.06);
      this.engineOscSub.frequency.setTargetAtTime(baseHz * 0.5, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(160 + speedNorm * 460 + params.throttle * 240, now, 0.07);
      this.engineGain.gain.setTargetAtTime(0.08 + params.throttle * 0.09 + speedNorm * 0.06, now, 0.08);

      const skid =
        (params.braking && params.speedAbs > 7) ||
        (params.steeringAbs > 0.65 && params.speedAbs > 15)
          ? Math.min(0.14, (params.speedAbs / 45) * 0.14)
          : 0;
      this.tireGain.gain.setTargetAtTime(skid, now, 0.05);
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.12);
      this.tireGain.gain.setTargetAtTime(0, now, 0.05);
    }
  }

  playImpact(strength = 0.7): void {
    if (!this.enabled || !this.ctx || !this.master || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const amp = Math.max(0.1, Math.min(1, strength));

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.22);
    g.gain.setValueAtTime(0.45 * amp, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.25);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 650;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.32 * amp, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.master);
    src.start(now);
    src.stop(now + 0.19);
  }

  playCarDoor(): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (const [offset, freq] of [
      [0, 140],
      [0.085, 92],
    ] as const) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(38, now + offset + 0.07);
      g.gain.setValueAtTime(0.26, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.08);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + offset);
      osc.stop(now + offset + 0.09);
    }
  }

  /** The little bell over a shop door, as you step in. */
  playShopBell(): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    // Two struck partials a fifth apart: a brass bell, not a chime bar.
    for (const [freq, gain, offset] of [
      [1568, 0.075, 0],
      [2349, 0.045, 0.012],
      [3136, 0.022, 0.02],
    ] as const) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.995, now + offset + 0.55);
      g.gain.setValueAtTime(0.0001, now + offset);
      g.gain.exponentialRampToValueAtTime(gain, now + offset + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.62);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + offset);
      osc.stop(now + offset + 0.65);
    }
  }

  playFootstep(sprinting = false): void {
    if (!this.enabled || !this.ctx || !this.master || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = sprinting ? 950 : 720;
    filter.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.14 : 0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 0.07);
  }

  /** Classic dual-tone boulevard horn tap. */
  playHorn(): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1450;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.16, now + 0.018);
    g.gain.setValueAtTime(0.15, now + 0.16);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    filter.connect(g);
    g.connect(this.master);
    for (const freq of [392, 493.88]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, now);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.25);
    }
  }

  /** Pneumatic ratchet burst + clean two-tone service bay confirmation chime. */
  playRepair(): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (this.noiseBuffer) {
      for (const offset of [0, 0.09]) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 1650;
        bp.Q.value = 2.6;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.18, now + offset);
        ng.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.065);
        src.connect(bp);
        bp.connect(ng);
        ng.connect(this.master);
        src.start(now + offset);
        src.stop(now + offset + 0.07);
      }
    }
    for (const [freq, offset] of [
      [587.33, 0.18],
      [880.0, 0.27],
    ] as const) {
      const osc = ctx.createOscillator();
      const cg = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + offset);
      cg.gain.setValueAtTime(0.0001, now + offset);
      cg.gain.exponentialRampToValueAtTime(0.11, now + offset + 0.01);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.34);
      osc.connect(cg);
      cg.connect(this.master);
      osc.start(now + offset);
      osc.stop(now + offset + 0.36);
    }
  }
}

export const soundEngine = new ProceduralSoundEngine();

export function useSoundEnabled(): boolean {
  const [enabled, setEnabled] = useState(() => soundEngine.isEnabled());
  useEffect(() => soundEngine.subscribe(setEnabled), []);
  return enabled;
}
