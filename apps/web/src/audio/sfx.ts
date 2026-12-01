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

  private playTone(
    freq: number,
    durSec: number,
    type: OscillatorType,
    gainVal: number,
    slideTo?: number,
    delaySec = 0,
  ) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const startAt = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), startAt + durSec);
    }
    gain.gain.setValueAtTime(0.001, startAt);
    gain.gain.linearRampToValueAtTime(gainVal, startAt + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + durSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + durSec + 0.02);
  }

  /** Vào trận — hai tiếng trống trận trầm vang */
  start(): void {
    this.playTone(130, 0.16, 'triangle', 0.24, 65, 0);
    this.playTone(155, 0.24, 'triangle', 0.28, 72, 0.14);
  }

  /** Đi quân — tiếng gõ gỗ chắc gọn */
  move(): void {
    this.playTone(230, 0.06, 'triangle', 0.18, 115);
  }

  /** Ăn quân — tiếng đập dứt khoát + trống trầm */
  capture(): void {
    this.playTone(310, 0.08, 'sawtooth', 0.19, 90);
    this.playTone(135, 0.13, 'triangle', 0.22, 60, 0.02);
  }

  /** Lật quân úp — âm bật gỗ sáng */
  flip(): void {
    this.playTone(430, 0.08, 'sine', 0.14, 650);
  }

  /** Chiếu tướng — hồi trống cảnh báo */
  check(): void {
    this.playTone(180, 0.11, 'triangle', 0.24, 85, 0);
    this.playTone(620, 0.18, 'triangle', 0.2, 490, 0.06);
  }

  /** Thắng trận — khải hoàn cổ phong */
  win(): void {
    this.playTone(145, 0.18, 'triangle', 0.22, 70, 0);
    this.playTone(523.25, 0.14, 'triangle', 0.18, undefined, 0.05);
    this.playTone(659.25, 0.14, 'triangle', 0.18, undefined, 0.17);
    this.playTone(783.99, 0.3, 'triangle', 0.22, undefined, 0.29);
  }

  /** Thua trận — tiếng trống trầm hạ */
  loss(): void {
    this.playTone(293.66, 0.16, 'triangle', 0.18, 220, 0);
    this.playTone(196, 0.28, 'triangle', 0.22, 110, 0.16);
  }

  /** Hòa cờ — âm chuông cân bằng */
  draw(): void {
    this.playTone(392, 0.15, 'sine', 0.15, undefined, 0);
    this.playTone(392, 0.22, 'sine', 0.15, undefined, 0.18);
  }
}

export const sfx = new SoundEngine();
