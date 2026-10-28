import { ENTITY_FIELDS, readEntity } from '../../sim/serialize';
import type { EntityState } from '../../sim/types';

const CAPACITY = 32;

interface Sample {
  tick: number;
  state: number[];
}

/**
 * Snapshots of the opponent, played back a little in the past (SPEC M8: ~100 ms) and
 * interpolated between the two snapshots around the render time.
 */
export class OpponentBuffer {
  private readonly samples: Sample[] = [];

  push(tick: number, all: readonly number[], index: number): void {
    const last = this.samples[this.samples.length - 1];
    if (last && tick <= last.tick) return;
    this.samples.push({
      tick,
      state: all.slice(index * ENTITY_FIELDS, (index + 1) * ENTITY_FIELDS),
    });
    if (this.samples.length > CAPACITY) this.samples.shift();
  }

  clear(): void {
    this.samples.length = 0;
  }

  /** Writes the opponent as of server tick `renderTick` (fractional) into `out`. */
  sample(renderTick: number, out: EntityState): boolean {
    const n = this.samples.length;
    if (n === 0) return false;
    let a = this.samples[0] as Sample;
    let b = a;
    for (let i = 0; i < n; i++) {
      const s = this.samples[i] as Sample;
      if (s.tick <= renderTick) a = s;
      if (s.tick >= renderTick) {
        b = s;
        break;
      }
      b = s;
    }
    readEntity(a.state, 0, out);
    if (b === a || b.tick === a.tick) return true;
    const t = Math.min(1, Math.max(0, (renderTick - a.tick) / (b.tick - a.tick)));
    const lerp = (i: number): number =>
      (a.state[i] as number) + ((b.state[i] as number) - (a.state[i] as number)) * t;
    // A respawn is a teleport: no sliding across the map.
    const jump = Math.hypot(
      (b.state[0] as number) - (a.state[0] as number),
      (b.state[2] as number) - (a.state[2] as number),
    );
    if (jump < 3) {
      out.pos.x = lerp(0);
      out.pos.y = lerp(1);
      out.pos.z = lerp(2);
      const dy = (b.state[6] as number) - (a.state[6] as number);
      out.yaw = (a.state[6] as number) + Math.atan2(Math.sin(dy), Math.cos(dy)) * t;
    }
    return true;
  }
}
