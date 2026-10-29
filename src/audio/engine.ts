/**
 * Owns the AudioContext and the volume chain (sfx -> master -> speakers). Browsers only
 * allow audio after a user gesture, so the context is created on `unlock()`.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterVolume = 0.8;
  private sfxVolume = 1;

  /** Call from a click or key handler. Safe to call repeatedly. */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return; // no audio support
      }
      this.master = this.ctx.createGain();
      this.sfx = this.ctx.createGain();
      // Hits are loud and layered on purpose: a compressor keeps them punchy without clipping.
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -14;
      this.limiter.knee.value = 10;
      this.limiter.ratio.value = 6;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.15;
      this.sfx.connect(this.limiter);
      this.limiter.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolumes(master: number, sfx: number): void {
    this.masterVolume = master;
    this.sfxVolume = sfx;
    this.applyVolumes();
  }

  /** Context and the node sounds connect to, or null while locked. */
  get output(): { ctx: AudioContext; destination: AudioNode } | null {
    if (!this.ctx || !this.sfx || this.ctx.state !== 'running') return null;
    return { ctx: this.ctx, destination: this.sfx };
  }

  private applyVolumes(): void {
    if (this.master) this.master.gain.value = this.masterVolume;
    if (this.sfx) this.sfx.gain.value = this.sfxVolume;
  }
}
