import type { Prng } from '../sim/prng';

/**
 * A one-way network link with latency and jitter (seeded, so runs repeat exactly).
 * Messages keep their order like on a TCP connection and go through JSON like on the wire.
 */
export class LatencyLink<T> {
  private readonly queue: { at: number; data: string }[] = [];
  private lastAt = 0;

  constructor(
    private readonly rng: Prng,
    private readonly baseMs: number,
    private readonly jitterMs: number,
  ) {}

  send(msg: T, nowMs: number): void {
    const delay = this.baseMs + (this.rng.next() * 2 - 1) * this.jitterMs;
    this.lastAt = Math.max(this.lastAt, nowMs + delay);
    this.queue.push({ at: this.lastAt, data: JSON.stringify(msg) });
  }

  deliver(nowMs: number, handler: (msg: T) => void): void {
    while (this.queue.length > 0 && (this.queue[0] as { at: number }).at <= nowMs) {
      handler(JSON.parse((this.queue.shift() as { data: string }).data) as T);
    }
  }
}
