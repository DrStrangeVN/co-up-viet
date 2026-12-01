class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(freq: number, durSec: number, type: OscillatorType, gainVal: number, slideTo?: number) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + durSec);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durSec + 0.02);
  }

  move(): void {
    this.playTone(230, 0.06, 'triangle', 0.18, 120);
  }

  capture(): void {
    this.playTone(320, 0.09, 'sawtooth', 0.2, 95);
    setTimeout(() => this.playTone(170, 0.06, 'triangle', 0.14, 80), 25);
  }

  flip(): void {
    this.playTone(440, 0.08, 'sine', 0.12, 660);
  }

  check(): void {
    this.playTone(620, 0.16, 'triangle', 0.2, 480);
  }

  win(): void {
    this.playTone(523.25, 0.14, 'triangle', 0.18);
    setTimeout(() => this.playTone(659.25, 0.14, 'triangle', 0.18), 110);
    setTimeout(() => this.playTone(783.99, 0.28, 'triangle', 0.22), 220);
  }
}

export const sfx = new SoundEngine();
