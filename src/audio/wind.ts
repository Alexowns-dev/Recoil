import type { AudioEngine } from './engine';

/** s between two volume/filter updates (automation, not every frame). */
const UPDATE_EVERY = 0.1;

/**
 * Wind ambience for the Sky Isles (M12): a looped noise through a low-pass, silent up to
 * running speed (v2 M26: it hissed all the time), rushing louder and brighter beyond. Starts once audio is unlocked.
 */
export class WindAmbience {
  private gain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private clock = 0;

  update(engine: AudioEngine, speed: number, dt: number): void {
    if (!this.gain) {
      const out = engine.output;
      if (!out) return;
      const { ctx } = out;
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      this.filter = ctx.createBiquadFilter();
      // A soft low-pass rush, not a band of hiss (v2 M26 playtest).
      this.filter.type = 'lowpass';
      this.filter.Q.value = 0.5;
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      src.connect(this.filter);
      this.filter.connect(this.gain);
      this.gain.connect(out.destination);
      src.start();
    }
    this.clock -= dt;
    if (this.clock > 0 || !this.filter) return;
    this.clock = UPDATE_EVERY;
    // Silent at running speed; only real speed (recoil jumps, falls) brings the wind.
    const k = Math.max(0, Math.min(1, (speed - 9) / 16));
    const t = this.gain.context.currentTime;
    this.gain.gain.setTargetAtTime(0.12 * k * k, t, 0.25);
    this.filter.frequency.setTargetAtTime(400 + 1100 * k, t, 0.25);
  }
}
