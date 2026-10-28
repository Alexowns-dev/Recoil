import { TICK_RATE } from '../../sim/config';

/** How strongly a new measurement moves the estimate (smooths jitter). */
const BLEND = 0.1;

/**
 * Estimates the server's current tick from pings and snapshots: a measurement says
 * "the server was at tick T half a round trip ago". Smoothed, so jitter does not make
 * the client's own clock jump.
 */
export class ServerClock {
  rttMs = 100;
  /** Mean deviation of the round trip: how much the link jitters. */
  rttDevMs = 10;
  private baseTick = 0;
  private baseMs = 0;
  private synced = false;

  get isSynced(): boolean {
    return this.synced;
  }

  /** Round-trip sample from a ping. */
  addRtt(rttMs: number): void {
    this.rttDevMs = this.rttDevMs * 0.8 + Math.abs(rttMs - this.rttMs) * 0.2;
    this.rttMs = this.synced ? this.rttMs * 0.8 + rttMs * 0.2 : rttMs;
  }

  /** The server was at `serverTick` when it sent something we received at `nowMs`. */
  observe(serverTick: number, nowMs: number): void {
    const measured = serverTick + ((this.rttMs / 2) * TICK_RATE) / 1000;
    if (!this.synced) {
      this.baseTick = measured;
      this.baseMs = nowMs;
      this.synced = true;
      return;
    }
    const current = this.tickAt(nowMs);
    this.baseTick = current + (measured - current) * BLEND;
    this.baseMs = nowMs;
  }

  /** Estimated server tick (fractional) at `nowMs`. */
  tickAt(nowMs: number): number {
    return this.baseTick + ((nowMs - this.baseMs) * TICK_RATE) / 1000;
  }
}
