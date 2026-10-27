import type { InputCmd } from '../sim/types';

const FIELDS = 6;
const INITIAL_TICKS = 60 * 60 * 10; // 10 minutes

/**
 * Records every InputCmd of a session into a flat Int32Array (no object per tick).
 * Basis for replays, regression tests and later the netcode.
 */
export class InputRecorder {
  private data = new Int32Array(INITIAL_TICKS * FIELDS);
  private count = 0;

  get length(): number {
    return this.count;
  }

  push(cmd: Readonly<InputCmd>): void {
    if ((this.count + 1) * FIELDS > this.data.length) {
      const bigger = new Int32Array(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
    }
    const o = this.count * FIELDS;
    this.data[o] = cmd.tick;
    this.data[o + 1] = cmd.moveX;
    this.data[o + 2] = cmd.moveZ;
    this.data[o + 3] = cmd.yaw;
    this.data[o + 4] = cmd.pitch;
    this.data[o + 5] = cmd.buttons;
    this.count++;
  }

  read(index: number, out: InputCmd): InputCmd {
    const o = index * FIELDS;
    const d = this.data;
    out.tick = d[o] ?? 0;
    out.moveX = d[o + 1] ?? 0;
    out.moveZ = d[o + 2] ?? 0;
    out.yaw = d[o + 3] ?? 0;
    out.pitch = d[o + 4] ?? 0;
    out.buttons = d[o + 5] ?? 0;
    return out;
  }

  clear(): void {
    this.count = 0;
  }
}
