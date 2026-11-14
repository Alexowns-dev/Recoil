import { ANGLE_STEPS, MAX_PITCH_STEPS } from '../sim/input';
import { ONLINE_BUTTONS } from '../sim/types';
import type { WireCmd } from './protocol';

/** Max ticks an input may be ahead of the server (0.5 s). */
export const MAX_AHEAD_TICKS = 30;

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

/** Never trust the client: only well-formed commands within the value ranges pass. */
export function isValidCmd(c: unknown): c is WireCmd {
  if (!Array.isArray(c) || c.length !== 7 || !c.every(isInt)) return false;
  const [tick, moveX, moveZ, yaw, pitch, buttons, viewTick] = c as WireCmd;
  return (
    tick >= 0 &&
    moveX >= -1 &&
    moveX <= 1 &&
    moveZ >= -1 &&
    moveZ <= 1 &&
    yaw >= 0 &&
    yaw < ANGLE_STEPS &&
    Math.abs(pitch) <= MAX_PITCH_STEPS &&
    buttons >= 0 &&
    buttons <= ONLINE_BUTTONS &&
    viewTick >= -1
  );
}

/** Token bucket: `rate` inputs per second on average, bursts up to `burst`. */
export class RateLimiter {
  private tokens: number;
  private last = -1;

  constructor(
    private readonly rate = 60,
    private readonly burst = 120,
  ) {
    this.tokens = burst;
  }

  allow(nowMs: number, count = 1): boolean {
    if (this.last >= 0) {
      this.tokens = Math.min(this.burst, this.tokens + ((nowMs - this.last) / 1000) * this.rate);
    }
    this.last = nowMs;
    if (this.tokens < count) return false;
    this.tokens -= count;
    return true;
  }
}

export type TickVerdict = 'ok' | 'old' | 'duplicate' | 'future';

/** Input ticks must strictly increase and stay within MAX_AHEAD_TICKS of the server. */
export class TickOrder {
  private last = -1;

  check(tick: number, serverTick: number): TickVerdict {
    if (tick <= this.last) return 'duplicate';
    if (tick < serverTick) {
      this.last = tick;
      return 'old';
    }
    if (tick > serverTick + MAX_AHEAD_TICKS) return 'future';
    this.last = tick;
    return 'ok';
  }
}
