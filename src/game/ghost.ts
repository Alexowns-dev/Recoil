import type { Vec3 } from '../sim/types';

/** Ghosts sample the player every 2 ticks (30 Hz, SPEC 6.2). */
export const GHOST_TICKS_PER_SAMPLE = 2;
const INITIAL_SAMPLES = 30 * 120;

/**
 * Positions of one run, 30 per second, starting at the start gate. Ghosts store
 * positions rather than inputs, so they replay identically in any browser.
 */
export class GhostTrack {
  private data: Float32Array;
  private count = 0;

  constructor(samples?: Float32Array) {
    this.data = samples ?? new Float32Array(INITIAL_SAMPLES * 3);
    this.count = samples ? Math.floor(samples.length / 3) : 0;
  }

  get length(): number {
    return this.count;
  }

  clear(): void {
    this.count = 0;
  }

  push(p: Readonly<Vec3>): void {
    if ((this.count + 1) * 3 > this.data.length) {
      const bigger = new Float32Array(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
    }
    const o = this.count * 3;
    this.data[o] = p.x;
    this.data[o + 1] = p.y;
    this.data[o + 2] = p.z;
    this.count++;
  }

  /** Copy of the recorded samples (for saving). */
  samples(): Float32Array {
    return this.data.slice(0, this.count * 3);
  }

  /**
   * Position `ticks` after the start, interpolated between samples; holds the last
   * sample once the run is over. Returns false if the track is empty.
   */
  sample(ticks: number, out: Vec3): boolean {
    if (this.count === 0) return false;
    const f = Math.max(0, ticks / GHOST_TICKS_PER_SAMPLE);
    const i = Math.min(Math.floor(f), this.count - 1);
    const j = Math.min(i + 1, this.count - 1);
    const t = i === j ? 0 : f - i;
    const d = this.data;
    out.x = (d[i * 3] as number) + ((d[j * 3] as number) - (d[i * 3] as number)) * t;
    out.y = (d[i * 3 + 1] as number) + ((d[j * 3 + 1] as number) - (d[i * 3 + 1] as number)) * t;
    out.z = (d[i * 3 + 2] as number) + ((d[j * 3 + 2] as number) - (d[i * 3 + 2] as number)) * t;
    return true;
  }
}
